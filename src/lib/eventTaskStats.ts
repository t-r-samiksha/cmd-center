import type { MarketingDetailedTask } from './marketingTasks';

/** Marketing task statuses that count as finished for event progress. */
export function isMarketingTaskFinished(status?: string): boolean {
  const s = (status || '').toLowerCase().trim();
  return s === 'done' || s === 'skipped' || s === 'completed';
}

/**
 * Count tasks on visible roadmap stages only (excludes the hidden "completed" bucket).
 * Orphan tasks with unknown stageIds are excluded from totals.
 */
export function countVisibleEventTasks(
  detailedTasks: MarketingDetailedTask[] | undefined,
  stages: { id: string | number }[]
): { total: number; finished: number; done: number; percent: number } {
  const visibleStageIds = new Set(
    stages
      .filter((s) => String(s.id) !== 'completed')
      .map((s) => String(s.id))
  );

  const tasks = (detailedTasks || []).filter(
    (t) => t.stageId != null && visibleStageIds.has(String(t.stageId))
  );

  const done = tasks.filter((t) => (t.status || '').toLowerCase().trim() === 'done').length;
  const finished = tasks.filter((t) => isMarketingTaskFinished(t.status)).length;
  const total = tasks.length;
  const percent = total > 0 ? Math.round((finished / total) * 100) : 0;

  return { total, finished, done, percent };
}
