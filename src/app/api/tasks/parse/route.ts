import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

type TeamMemberInput = { name: string; email: string };

function resolveAssigneeEmails(
  raw: unknown,
  teamMembers: TeamMemberInput[]
): string[] {
  const emails: string[] = [];
  const items = Array.isArray(raw) ? raw : raw ? [raw] : [];

  for (const item of items) {
    const token = String(item).toLowerCase().trim();
    if (!token) continue;

    let member = teamMembers.find((m) => m.email.toLowerCase() === token);
    if (!member) {
      member = teamMembers.find(
        (m) =>
          m.name.toLowerCase() === token ||
          m.name.toLowerCase().split(/\s+/)[0] === token ||
          m.name.toLowerCase().includes(token)
      );
    }
    if (member) {
      const email = member.email.toLowerCase();
      if (!emails.includes(email)) emails.push(email);
    }
  }

  return emails;
}

function inferDepartment(raw: unknown): 'product' | 'sales' | 'marketing' | null {
  const dept = String(raw || '').toLowerCase().trim();
  if (dept === 'product' || dept === 'sales' || dept === 'marketing') return dept;
  return null;
}

export async function POST(req: Request) {
  try {
    const { text, teamMembers } = await req.json();
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured' },
        { status: 500 }
      );
    }

    if (!text?.trim()) {
      return NextResponse.json({ error: 'Text is required' }, { status: 400 });
    }

    const members: TeamMemberInput[] = Array.isArray(teamMembers) ? teamMembers : [];
    const today = new Date().toISOString().slice(0, 10);
    const year = new Date().getFullYear();

    const genAI = new GoogleGenerativeAI(apiKey);
    const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const model = genAI.getGenerativeModel({ model: modelName });

    const prompt = `You are a project manager parsing unstructured notes into task objects for a task board.

TODAY'S DATE: ${today}
CURRENT YEAR (use when year is omitted): ${year}

TEAM MEMBERS (match assignees by first name, full name, or email):
${JSON.stringify(members, null, 2)}

DEPARTMENTS (must be one of):
- marketing — campaigns, email, LinkedIn, content, social, events, growth storytelling, community outreach
- sales — leads, pipeline, outreach to prospects, deals, CRM follow-ups
- product — features, engineering, platform, bugs, releases, UX

STATUS OPTIONS: todo, progress, review, done, skipped
PRIORITY OPTIONS: urgent, high, medium, low

Return ONLY valid JSON — an array of task objects with this schema:
{
  "title": string (required, concise action-oriented headline),
  "description": string (summary of goal, audience, and context from the note),
  "priority": "urgent" | "high" | "medium" | "low",
  "status": string (default "todo"),
  "assignees": string[] (emails from team list; primary owner + key collaborators),
  "department": "product" | "sales" | "marketing" (required; infer from work type),
  "dueDate": "YYYY-MM-DD" (required; parse phrases like "before 20th june", "by end of june 20"),
  "tags": string[],
  "subtasks": { "id": string, "title": string, "done": false }[]
}

INPUT TEXT:
${text}

Rules:
1. A long natural-language paragraph is usually ONE parent task, not multiple tasks — unless it clearly lists separate unrelated deliverables.
2. Break work into subtasks when distinct responsibilities are mentioned (e.g. "data collection by one owner", "content by two collaborators", "planning and execution by the lead"). Each subtask title should describe the work and owner(s) when named in the input.
3. Map people names from the input to assignee emails using the team list. Include the primary owner in assignees; add collaborators when responsibility is clearly shared.
4. Infer department from the nature of work (campaign/email/LinkedIn/content → marketing).
5. Parse relative and informal dates into ISO YYYY-MM-DD using TODAY'S DATE and CURRENT YEAR.
6. Put the overall goal and context in description; keep title short.
7. For bullet lists or numbered lists, each item may become its own task.
8. Return ONLY the JSON array, no markdown fences or explanation.

Example — a campaign note with multiple owners, shared deliverables, and a deadline like "before 20th June" should yield ONE task with an inferred department, a parsed dueDate, assignees for all named owners and collaborators, and subtasks for each distinct work stream.`;

    const result = await model.generateContent(prompt);
    const raw = result.response.text().trim();

    let jsonStr = raw;
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) jsonStr = fenceMatch[1].trim();

    const parsed = JSON.parse(jsonStr);
    const tasks = Array.isArray(parsed) ? parsed : [parsed];

    const normalized = tasks.map((t: Record<string, unknown>, taskIndex: number) => ({
      title: String(t.title || '').trim(),
      description: String(t.description || ''),
      priority: ['urgent', 'high', 'medium', 'low'].includes(String(t.priority))
        ? t.priority
        : 'medium',
      status: String(t.status || 'todo'),
      assignees: resolveAssigneeEmails(t.assignees, members),
      department: inferDepartment(t.department),
      dueDate: t.dueDate ? String(t.dueDate).slice(0, 10) : null,
      tags: Array.isArray(t.tags) ? t.tags.map(String) : [],
      subtasks: Array.isArray(t.subtasks)
        ? t.subtasks.map((s: Record<string, unknown>, i: number) => ({
            id: String(s.id || `sub-${taskIndex}-${i}`),
            title: String(s.title || '').trim(),
            done: Boolean(s.done),
          })).filter((s: { title: string }) => s.title)
        : [],
    }));

    return NextResponse.json({ tasks: normalized });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Parse failed';
    console.error('Task parse error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
