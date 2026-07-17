import type { CommandTask, TaskPriority } from '@/types/task';

export const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const CLOSED_STATUSES = new Set(['done', 'skipped']);

export function toLocalCalendarDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function calendarToday(): string {
  return toLocalCalendarDateString(new Date());
}

/** Normalize any due-date string to local YYYY-MM-DD (avoids UTC shift on ISO timestamps). */
export function normalizeDueCalendarDate(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  return toLocalCalendarDateString(d);
}

export function addCalendarDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return toLocalCalendarDateString(date);
}

export function isOpenTask(task: CommandTask): boolean {
  return !CLOSED_STATUSES.has(task.status);
}

export function isOverdue(task: CommandTask, today: string): boolean {
  if (!isOpenTask(task)) return false;
  const due = normalizeDueCalendarDate(task.dueDate);
  if (!due) return false;
  return due < today;
}

export function isDueToday(task: CommandTask, today: string): boolean {
  if (!isOpenTask(task)) return false;
  const due = normalizeDueCalendarDate(task.dueDate);
  return due === today;
}

export function isUpcoming(task: CommandTask, today: string): boolean {
  if (!isOpenTask(task)) return false;
  const due = normalizeDueCalendarDate(task.dueDate);
  if (!due) return false;
  return due > today;
}

/** Open tasks due after today and within the next N calendar days (inclusive). */
export function isUpcomingWithinDays(
  task: CommandTask,
  today: string,
  days: number
): boolean {
  if (!isUpcoming(task, today)) return false;
  const due = normalizeDueCalendarDate(task.dueDate);
  const limit = addCalendarDays(today, days);
  return due <= limit;
}

export function sortByPriorityThenDue(tasks: CommandTask[]): CommandTask[] {
  return [...tasks].sort((a, b) => {
    const pa = PRIORITY_ORDER[a.priority] ?? 2;
    const pb = PRIORITY_ORDER[b.priority] ?? 2;
    if (pa !== pb) return pa - pb;
    const da = (a.dueDate || '').slice(0, 10);
    const db = (b.dueDate || '').slice(0, 10);
    return da.localeCompare(db);
  });
}

export function sortByDueAsc(tasks: CommandTask[]): CommandTask[] {
  return [...tasks].sort((a, b) =>
    (a.dueDate || '').slice(0, 10).localeCompare((b.dueDate || '').slice(0, 10))
  );
}

/** Latest due date first; tasks without a due date sink to the bottom. */
export function sortByDueDesc(tasks: CommandTask[]): CommandTask[] {
  return [...tasks].sort((a, b) => {
    const da = normalizeDueCalendarDate(a.dueDate);
    const db = normalizeDueCalendarDate(b.dueDate);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return db.localeCompare(da);
  });
}

/** Due today first, then latest due date; no due date at the bottom. */
export function sortByTodayThenDueDesc(
  tasks: CommandTask[],
  today: string = calendarToday()
): CommandTask[] {
  return [...tasks].sort((a, b) => {
    const da = normalizeDueCalendarDate(a.dueDate);
    const db = normalizeDueCalendarDate(b.dueDate);
    const aToday = da === today;
    const bToday = db === today;
    if (aToday && !bToday) return -1;
    if (!aToday && bToday) return 1;
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return db.localeCompare(da);
  });
}

/** When the task last entered its current status (newest first for completed columns). */
export function getStatusEnteredAt(task: CommandTask): number {
  const target = task.status;
  const history = task.statusHistory || [];
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].status === target) {
      const t = new Date(history[i].at).getTime();
      if (!Number.isNaN(t)) return t;
    }
  }
  const activities = task.activity || [];
  for (let i = activities.length - 1; i >= 0; i--) {
    const t = new Date(activities[i].at).getTime();
    if (!Number.isNaN(t)) return t;
  }
  const due = normalizeDueCalendarDate(task.dueDate);
  if (due) {
    const [y, m, d] = due.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 59).getTime();
  }
  const created = new Date(task.createdAt).getTime();
  return Number.isNaN(created) ? 0 : created;
}

export function sortByRecentlyCompleted(tasks: CommandTask[]): CommandTask[] {
  return [...tasks].sort((a, b) => getStatusEnteredAt(b) - getStatusEnteredAt(a));
}

export function sortTasksForKanbanColumn(
  tasks: CommandTask[],
  columnId: string
): CommandTask[] {
  if (columnId === 'done') {
    return sortByRecentlyCompleted(tasks);
  }
  return sortByTodayThenDueDesc(tasks);
}

export function matchesDueDateFilter(
  task: CommandTask,
  dueDateFilter: string,
  today: string
): boolean {
  if (dueDateFilter === 'all') return true;
  const due = normalizeDueCalendarDate(task.dueDate);
  if (dueDateFilter === 'today') return due === today;
  return due === dueDateFilter;
}

export function formatDashboardDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDueDateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(y, m - 1, d));
}
