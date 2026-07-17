import type { CommandTask } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberDisplayName } from '@/lib/useTeamRoster';

export function filterTasksBySearch(
  tasks: CommandTask[],
  query: string,
  teamMembers: TeamMember[],
  resolveAssigneeName?: (email: string) => string
): CommandTask[] {
  const q = query.trim().toLowerCase();
  if (!q) return tasks;

  return tasks.filter((task) =>
    taskMatchesSearch(task, q, teamMembers, resolveAssigneeName)
  );
}

function taskMatchesSearch(
  task: CommandTask,
  q: string,
  teamMembers: TeamMember[],
  resolveAssigneeName?: (email: string) => string
): boolean {
  const assigneeLabel = (email: string) =>
    resolveAssigneeName?.(email) ?? memberDisplayName(email, teamMembers);

  const haystack: string[] = [
    task.title,
    task.description || '',
    task.source?.parentName || '',
    task.source?.stageName || '',
    ...task.tags,
    ...task.subtasks.map((s) => s.title),
    ...task.assignees.map((email) => assigneeLabel(email)),
  ];

  return haystack.some((part) => part.toLowerCase().includes(q));
}
