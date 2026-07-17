import { normalizeDueCalendarDate, toLocalCalendarDateString } from '@/lib/taskDashboard';

/** Maximum number of times a task deadline can be changed after creation. */
export const MAX_DUE_DATE_CHANGES = 2;

export function isDueDateLocked(task: { dueDateChangeCount?: number }): boolean {
  return (task.dueDateChangeCount ?? 0) >= MAX_DUE_DATE_CHANGES;
}

export function getDueDateChangesRemaining(task: { dueDateChangeCount?: number }): number {
  return Math.max(0, MAX_DUE_DATE_CHANGES - (task.dueDateChangeCount ?? 0));
}

export function validateDueDateChange(
  task: { dueDate?: string; dueDateChangeCount?: number },
  newDueDate: string
): string | null {
  const oldDue = normalizeDueCalendarDate(task.dueDate || '');
  const newDue = normalizeDueCalendarDate(newDueDate);
  if (!newDue) return 'Due date is required';
  if (oldDue === newDue) return null;
  if (isDueDateLocked(task)) {
    return 'Deadline is locked — you have already changed it twice.';
  }
  return null;
}

/** Returns updated due date fields when the deadline actually changes. */
export function applyDueDateChange(
  task: { dueDate?: string; dueDateChangeCount?: number },
  newDueDate: string
): { dueDate: string; dueDateChangeCount: number } | null {
  const err = validateDueDateChange(task, newDueDate);
  if (err) throw new Error(err);

  const oldDue = normalizeDueCalendarDate(task.dueDate || '');
  const newDue = normalizeDueCalendarDate(newDueDate);
  if (oldDue === newDue) return null;

  return {
    dueDate: newDue,
    dueDateChangeCount: (task.dueDateChangeCount ?? 0) + 1,
  };
}

function calendarDaysBetween(earlier: string, later: string): number {
  const [ey, em, ed] = earlier.split('-').map(Number);
  const [ly, lm, ld] = later.split('-').map(Number);
  const earlierMs = new Date(ey, em - 1, ed).getTime();
  const laterMs = new Date(ly, lm - 1, ld).getTime();
  return Math.round((laterMs - earlierMs) / (24 * 60 * 60 * 1000));
}

/** Whole calendar days after the due date (0 = on time or early). */
export function getDaysPastDeadline(dueDate: string, atIso: string): number {
  const due = normalizeDueCalendarDate(dueDate);
  if (!due) return 0;
  const atDate = toLocalCalendarDateString(new Date(atIso));
  if (!atDate || atDate <= due) return 0;
  return calendarDaysBetween(due, atDate);
}

/**
 * Multiplier applied to momentum points when work happens after the deadline.
 * On time = 100%; 3 days late = 0; 4+ days late = negative marking.
 */
export function getDeadlinePointsMultiplier(dueDate: string, atIso: string): number {
  const daysPast = getDaysPastDeadline(dueDate, atIso);
  if (daysPast <= 0) return 1;
  if (daysPast === 1) return 0.75;
  if (daysPast === 2) return 0.5;
  if (daysPast === 3) return 0;
  if (daysPast === 4) return -0.25;
  if (daysPast === 5) return -0.5;
  return -1;
}
