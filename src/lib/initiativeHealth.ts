import type { TaskPriority } from '@/types/task';
import type { HealthColor } from './candidateHealth';
import type { MarketingDetailedTask, MarketingParent } from './marketingTasks';
import { normalizeMarketingPriority } from './marketingTaskSync';
import { calendarToday, normalizeDueCalendarDate } from './taskDashboard';

const OVERDUE_DEDUCTION: Record<TaskPriority, number> = {
  urgent: 8,
  high: 5,
  medium: 2,
  low: 1,
};

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function isOpenMarketingTask(status?: string): boolean {
  const s = (status || '').toLowerCase().trim();
  return s !== 'done' && s !== 'skipped' && s !== 'completed';
}

/** Matches EventBoard: overdue only when the task's stage has an explicit deadline in the past. */
export function isMarketingTaskOverdue(
  task: MarketingDetailedTask,
  parent: MarketingParent,
  today: string = calendarToday()
): boolean {
  if (!isOpenMarketingTask(task.status)) return false;
  const stageId = task.stageId != null ? String(task.stageId) : undefined;
  if (!stageId) return false;
  const stageDeadline = parent.stageDeadlines?.[stageId]?.trim();
  if (!stageDeadline) return false;
  return normalizeDueCalendarDate(stageDeadline) < today;
}

export interface InitiativeHealth {
  score: number;
  color: HealthColor;
  totalTasks: number;
  doneCount: number;
  openCount: number;
  overdueCount: number;
  colorReason: string;
}

/** Initiative health from overdue open tasks — same scoring model as candidate health. */
export function computeInitiativeHealthFromTasks(
  tasks: MarketingDetailedTask[],
  parent: MarketingParent,
  today: string = calendarToday()
): InitiativeHealth {
  const totalTasks = tasks.length;
  const doneCount = tasks.filter((t) => !isOpenMarketingTask(t.status)).length;
  const openTasks = tasks.filter((t) => isOpenMarketingTask(t.status));
  const openCount = openTasks.length;
  const overdueTasks = openTasks.filter((t) =>
    isMarketingTaskOverdue(t, parent, today)
  );
  const overdueCount = overdueTasks.length;

  let deductionTotal = 0;
  for (const task of overdueTasks) {
    deductionTotal += OVERDUE_DEDUCTION[normalizeMarketingPriority(task.priority)];
  }

  const score =
    totalTasks === 0 ? 100 : clampScore(100 - deductionTotal);

  const hasUrgentHighOpen = openTasks.some((t) => {
    const p = normalizeMarketingPriority(t.priority);
    return p === 'urgent' || p === 'high';
  });

  let color: HealthColor = 'green';
  let colorReason = 'Green — no overdue tasks';
  if (overdueCount > 0) {
    color = 'red';
    const urgentOverdue = overdueTasks.filter(
      (t) => normalizeMarketingPriority(t.priority) === 'urgent'
    ).length;
    colorReason =
      urgentOverdue > 0
        ? `Red — ${overdueCount} overdue (${urgentOverdue} urgent)`
        : `Red — ${overdueCount} overdue task${overdueCount === 1 ? '' : 's'}`;
  } else if (hasUrgentHighOpen) {
    color = 'amber';
    colorReason = 'Amber — urgent or high priority work still open';
  } else if (openCount > 0) {
    colorReason = 'Green — open tasks, nothing overdue';
  } else if (totalTasks > 0) {
    colorReason = 'Green — all tasks complete';
  }

  return {
    score,
    color,
    totalTasks,
    doneCount,
    openCount,
    overdueCount,
    colorReason,
  };
}

/** Initiative health from overdue open tasks — same scoring model as candidate health. */
export function computeInitiativeHealth(
  parent: MarketingParent,
  today: string = calendarToday()
): InitiativeHealth {
  return computeInitiativeHealthFromTasks(parent.detailedTasks || [], parent, today);
}
