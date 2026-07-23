import { GoogleGenerativeAI } from '@google/generative-ai';
import { db } from '@/lib/server/firebase-admin';
import type { ChatMention } from '@/lib/server/extractMentions';

export interface GeminiParsedIntent {
  intent: 'create' | 'read' | 'update' | 'delete';
  confidence: number;
  create?: {
    title: string;
    description?: string;
    priority?: string;
    assignees?: string[];
    department?: string;
    dueDate?: string;
    tags?: string[];
    subtasks?: string[];
  };
  read?: {
    assignee?: string;
    status?: string;
    department?: string;
    priority?: string;
    keyword?: string;
    timeframe?: string;
  };
  update?: {
    taskIdentifier: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    changes: Record<string, any>;
  };
  delete?: {
    taskIdentifier: string;
  };
  missingRequired?: string[];
  clarificationNeeded?: string;
}

interface TeamMemberForPrompt {
  displayName: string;
  email: string;
}

const USERS_COLLECTION = 'users';

async function loadActiveTeam(): Promise<TeamMemberForPrompt[]> {
  const snap = await db.collection(USERS_COLLECTION).get();
  return snap.docs
    .map((docSnap) => docSnap.data())
    .filter((data) => data.status !== 'former')
    .map((data) => ({
      displayName:
        (data.displayName as string) || (data.email as string)?.split('@')[0] || 'Unknown',
      email: ((data.email as string) || '').toLowerCase().trim(),
    }))
    .filter((member) => !!member.email);
}

function buildPrompt(
  messageText: string,
  mentionedUsers: ChatMention[],
  team: TeamMemberForPrompt[],
  today: string
): string {
  return `You are the intent parser for a Google Chat task bot backing a project-management tool.

TODAY'S DATE: ${today}

VERIFIED @MENTIONS IN THIS MESSAGE (the user explicitly @tagged these people in Google Chat — the most reliable source for assignees):
${mentionedUsers.length ? JSON.stringify(mentionedUsers.map((m) => ({ displayName: m.displayName, email: m.email })), null, 2) : '(none)'}

FULL TEAM (fallback — use only when a name is written as plain text instead of an @mention):
${JSON.stringify(team, null, 2)}

VALID DEPARTMENTS: product, sales, marketing
VALID STATUSES: todo, progress, review, done, skipped
VALID PRIORITIES: urgent, high, medium, low

Classify the message into exactly one intent — "create", "read", "update", or "delete" — then extract the fields relevant to that intent.

CRITICAL RULE — ASK, DON'T ASSUME:
For a "create" intent, title, assignees, dueDate, priority, and department are all required. If any of them cannot be confidently determined from the message, do NOT invent a default value for it. Instead, leave it out of "create" and add its name ("title" | "assignee" | "dueDate" | "priority" | "department") to "missingRequired". Only put fields in "create" that you are confident about.

DISTINGUISHING ASSIGNEES FROM CONTEXT:
Not every @mention or name in the message is an assignee — the assignee is whoever should DO the work; other names may just be context.
Example: "@samiksha review @rahul's PR" — Samiksha is doing the reviewing, so she is the assignee. Rahul is only mentioned because it's his PR; he is context, not an assignee, unless the message also asks him to do something.

MATCHING NAMES:
- If a name in the message matches a VERIFIED @MENTION's displayName (case-insensitive), prefer that person.
- Otherwise, try to match the name against the FULL TEAM list by displayName (case-insensitive; partial/first-name match allowed).
- Either way, put that person's displayName (never their email) in "assignees" — displayName is the only assignee format this system accepts, whether the match came from a mention or the team-list fallback.
- If a name could match more than one person and you can't tell which is meant, don't guess — lower confidence and set clarificationNeeded asking which person was meant.

OUTPUT FORMAT — return ONLY valid JSON matching this shape. No markdown fences, no explanation, no extra keys:
{
  "intent": "create" | "read" | "update" | "delete",
  "confidence": number (0 to 1),
  "create": {
    "title": string,
    "description": string,
    "priority": "urgent" | "high" | "medium" | "low",
    "assignees": string[] (display names, e.g. "Samiksha" — never emails),
    "department": "product" | "sales" | "marketing",
    "dueDate": "YYYY-MM-DD",
    "tags": string[],
    "subtasks": string[]
  },
  "read": {
    "assignee": string (email),
    "status": string,
    "department": string,
    "priority": string,
    "keyword": string,
    "timeframe": string (e.g. "today", "this week", "overdue")
  },
  "update": {
    "taskIdentifier": string (title keyword or ID the user referred to),
    "changes": { "<field>": "<new value>" }
  },
  "delete": {
    "taskIdentifier": string
  },
  "missingRequired": string[],
  "clarificationNeeded": string
}
Only include the "create"/"read"/"update"/"delete" key that matches "intent"; omit "missingRequired" and "clarificationNeeded" when they don't apply.

EXAMPLES:

1. Input: "@samiksha create a task to update the landing page copy by friday, high priority"
Output: {"intent":"create","confidence":0.85,"create":{"title":"Update landing page copy","priority":"high","assignees":["Samiksha"],"dueDate":"<next Friday computed from TODAY'S DATE>"},"missingRequired":["department"]}

2. Input: "add a task for the Q3 report"
Output: {"intent":"create","confidence":0.5,"create":{"title":"Q3 report"},"missingRequired":["assignee","dueDate","priority","department"]}

3. Input: "@samiksha review @rahul's PR by tomorrow, urgent"
Output: {"intent":"create","confidence":0.8,"create":{"title":"Review Rahul's PR","description":"Review Rahul's pull request","priority":"urgent","assignees":["Samiksha"],"dueDate":"<tomorrow computed from TODAY'S DATE>"},"missingRequired":["department"]}

4. Input: "show me all overdue marketing tasks"
Output: {"intent":"read","confidence":0.95,"read":{"department":"marketing","timeframe":"overdue"}}

5. Input: "mark the landing page task as done"
Output: {"intent":"update","confidence":0.85,"update":{"taskIdentifier":"landing page","changes":{"status":"done"}}}

6. Input: "delete the Q3 report task"
Output: {"intent":"delete","confidence":0.9,"delete":{"taskIdentifier":"Q3 report"}}

7. Input: "assign this to Sam" (team has both "Samiksha" and "Samuel"; neither was @mentioned)
Output: {"intent":"update","confidence":0.3,"update":{"taskIdentifier":"","changes":{}},"clarificationNeeded":"There are two people matching \\"Sam\\" on the team — did you mean Samiksha or Samuel?"}

8. Input: "hey can you help me with something"
Output: {"intent":"read","confidence":0.2,"read":{},"clarificationNeeded":"I'm not sure what you'd like me to do — create, view, update, or delete a task?"}

INPUT MESSAGE:
"${messageText}"

Return ONLY the JSON object described above.`;
}

function tryParseJson(raw: string): GeminiParsedIntent | null {
  try {
    return JSON.parse(raw) as GeminiParsedIntent;
  } catch {
    return null;
  }
}

function stripMarkdownFences(raw: string): string {
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  return fenceMatch ? fenceMatch[1].trim() : raw.trim();
}

function lowConfidenceFallback(reason: string): GeminiParsedIntent {
  return {
    intent: 'read',
    confidence: 0,
    clarificationNeeded: reason,
  };
}

/**
 * Parses a Google Chat message into a structured task intent using Gemini.
 * Falls back to a low-confidence "ask for clarification" result if Gemini is
 * unreachable, misconfigured, or returns something that isn't valid JSON.
 */
export async function parseIntentWithGemini(
  messageText: string,
  mentionedUsers: ChatMention[]
): Promise<GeminiParsedIntent> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return lowConfidenceFallback('GEMINI_API_KEY is not configured.');
  }

  if (!messageText?.trim()) {
    return lowConfidenceFallback('Empty message.');
  }

  const today = new Date().toISOString().slice(0, 10);
  const team = await loadActiveTeam();
  const prompt = buildPrompt(messageText, mentionedUsers, team, today);

  const genAI = new GoogleGenerativeAI(apiKey);
  const modelName = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const model = genAI.getGenerativeModel({ model: modelName });

  let raw: string;
  try {
    const result = await model.generateContent(prompt);
    raw = result.response.text().trim();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gemini request failed';
    return lowConfidenceFallback(`Gemini request failed: ${message}`);
  }

  const direct = tryParseJson(raw);
  if (direct) return direct;

  const retried = tryParseJson(stripMarkdownFences(raw));
  if (retried) return retried;

  return lowConfidenceFallback("I couldn't understand that message — could you rephrase it?");
}
