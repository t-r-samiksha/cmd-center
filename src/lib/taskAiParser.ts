import type { Department, TaskPriority } from '@/types/task';
import type { TeamMember } from './useTeamRoster';

export interface AiTaskDraft {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: string;
  assignees: string[];
  department: Department | null;
  dueDate: string | null;
  tags: string[];
  subtasks: { id: string; title: string; done: boolean }[];
  approved: boolean;
  missingFields: string[];
}

function matchMemberEmail(token: string, teamMembers: TeamMember[]): string | null {
  const t = token.toLowerCase().trim();
  if (!t) return null;

  let member = teamMembers.find((m) => m.email.toLowerCase() === t);
  if (!member) {
    member = teamMembers.find(
      (m) =>
        m.name.toLowerCase() === t ||
        m.name.toLowerCase().split(/\s+/)[0] === t ||
        m.name.toLowerCase().includes(t)
    );
  }
  return member ? member.email.toLowerCase() : null;
}

function extractOwnerNamesFromSubtaskTitle(title: string): string[] {
  const match = title.match(/\(([^)]+)\)\s*$/);
  if (!match) return [];
  return match[1]
    .split(/[,;&/]+|\band\b/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function enrichAssigneesFromSubtasks(
  assignees: string[],
  subtasks: { title: string }[],
  teamMembers: TeamMember[]
): string[] {
  const emails = assignees.map((e) => e.toLowerCase());

  for (const subtask of subtasks) {
    for (const name of extractOwnerNamesFromSubtaskTitle(subtask.title)) {
      const email = matchMemberEmail(name, teamMembers);
      if (email && !emails.includes(email)) emails.push(email);
    }
  }

  return emails;
}

export async function parseTasksWithAi(
  text: string,
  teamMembers: TeamMember[]
): Promise<AiTaskDraft[]> {
  const res = await fetch('/api/tasks/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      teamMembers: teamMembers.map((m) => ({
        name: m.name,
        email: m.email,
      })),
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to parse tasks');
  }

  return (data.tasks as Omit<AiTaskDraft, 'id' | 'approved' | 'missingFields'>[]).map(
    (t) => {
      const subtasks = t.subtasks || [];
      const assignees = enrichAssigneesFromSubtasks(t.assignees || [], subtasks, teamMembers);
      const missing: string[] = [];
      if (!t.title?.trim()) missing.push('title');
      if (!assignees.length) missing.push('assignee');
      if (!t.department) missing.push('department');
      if (!t.dueDate) missing.push('dueDate');

      return {
        ...t,
        id: Math.random().toString(36).slice(2, 11),
        approved: missing.length === 0,
        missingFields: missing,
        assignees,
        tags: t.tags || [],
        subtasks,
        department: t.department ?? null,
        dueDate: t.dueDate ?? null,
        priority: t.priority || 'medium',
        status: t.status || 'todo',
        description: t.description || '',
      };
    }
  );
}
