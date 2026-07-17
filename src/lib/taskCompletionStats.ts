import type { CommandTask } from '@/types/task';
import {
  addCalendarDays,
  calendarToday,
  sortByRecentlyCompleted,
  toLocalCalendarDateString,
} from '@/lib/taskDashboard';

/** ISO timestamp when the task last entered `done`, or null if unknown / not done. */
export function getCompletedAt(task: CommandTask): string | null {
  if (task.status !== 'done') return null;

  if (task.completedAt) return task.completedAt;

  const history = task.statusHistory || [];
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].status === 'done') {
      const at = history[i].at?.trim();
      if (at) return at;
    }
  }
  return null;
}

function completedOnCalendarDay(completedAt: string, day: string): boolean {
  const d = new Date(completedAt);
  if (Number.isNaN(d.getTime())) return false;
  return toLocalCalendarDateString(d) === day;
}

export function isCompletedToday(task: CommandTask, today: string = calendarToday()): boolean {
  const at = getCompletedAt(task);
  if (!at) return false;
  return completedOnCalendarDay(at, today);
}

export function getTasksCompletedToday(
  tasks: CommandTask[],
  today: string = calendarToday()
): CommandTask[] {
  return sortByRecentlyCompleted(tasks.filter((t) => isCompletedToday(t, today)));
}

export function formatCompletionTime(completedAt: string): string {
  const d = new Date(completedAt);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/** Count completions today per assignee email (lowercase). */
export function countCompletionsTodayByAssignee(
  tasks: CommandTask[],
  today: string = calendarToday()
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const task of getTasksCompletedToday(tasks, today)) {
    for (const email of task.assignees) {
      const key = email.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

export interface LeaderboardEntry {
  email: string;
  count: number;
}

export function getTodayLeaderboard(
  tasks: CommandTask[],
  today: string = calendarToday(),
  limit = 5
): LeaderboardEntry[] {
  const counts = countCompletionsTodayByAssignee(tasks, today);
  return [...counts.entries()]
    .map(([email, count]) => ({ email, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function getAssigneeRankToday(
  tasks: CommandTask[],
  assigneeEmail: string,
  today: string = calendarToday()
): { rank: number; count: number; totalCompleters: number } {
  const email = assigneeEmail.toLowerCase();
  const leaderboard = getTodayLeaderboard(tasks, today, 999);
  const idx = leaderboard.findIndex((e) => e.email === email);
  if (idx < 0) {
    return { rank: 0, count: 0, totalCompleters: leaderboard.length };
  }
  return {
    rank: idx + 1,
    count: leaderboard[idx].count,
    totalCompleters: leaderboard.length,
  };
}

function hasCompletionOnDay(
  tasks: CommandTask[],
  assigneeEmail: string,
  day: string
): boolean {
  const email = assigneeEmail.toLowerCase();
  return tasks.some(
    (t) =>
      t.status === 'done' &&
      t.assignees.some((a) => a.toLowerCase() === email) &&
      isCompletedToday(t, day)
  );
}

/** Consecutive calendar days ending today with at least one completion. */
export function getCompletionStreak(
  tasks: CommandTask[],
  assigneeEmail: string,
  today: string = calendarToday()
): number {
  if (!assigneeEmail) return 0;
  let streak = 0;
  let cursor = today;
  while (hasCompletionOnDay(tasks, assigneeEmail, cursor)) {
    streak += 1;
    cursor = addCalendarDays(cursor, -1);
  }
  return streak;
}
