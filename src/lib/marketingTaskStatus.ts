import {
  mapColumnToMarketingStatus,
  type MarketingDetailedTask,
  type MarketingParent,
} from './marketingTasks';
import { normalizeMomentumStatus } from './taskMomentumStats';

export interface MarketingStatusHistoryEntry {
  status: string;
  at: string;
}

export function buildMarketingStatusHistory(
  task: MarketingDetailedTask,
  parent?: MarketingParent
): MarketingStatusHistoryEntry[] {
  if (Array.isArray(task.statusHistory) && task.statusHistory.length > 0) {
    return task.statusHistory.map((entry) => ({
      status: normalizeMomentumStatus(entry.status),
      at: entry.at,
    }));
  }

  const current = normalizeMomentumStatus(task.status || '');
  const at =
    task.statusChangedAt?.trim() ||
    parent?.createdAt?.trim() ||
    new Date().toISOString();

  if (current === 'todo') {
    return [{ status: 'todo', at }];
  }

  const originAt = parent?.createdAt?.trim() || at;
  return [
    { status: 'todo', at: originAt },
    { status: current, at },
  ];
}

/** Apply a status change on a marketing detailed task (history + timestamps). */
export function applyMarketingTaskStatusUpdate(
  task: MarketingDetailedTask,
  nextStatus: string,
  parent?: MarketingParent
): MarketingDetailedTask {
  const nextColumn = normalizeMomentumStatus(nextStatus);
  const prevColumn = normalizeMomentumStatus(task.status || '');

  if (nextColumn === prevColumn) {
    return {
      ...task,
      status: mapColumnToMarketingStatus(nextColumn),
    };
  }

  const at = new Date().toISOString();
  const history = buildMarketingStatusHistory(task, parent);
  const last = history[history.length - 1];
  const nextHistory =
    last?.status === nextColumn
      ? history
      : [...history, { status: nextColumn, at }];

  return {
    ...task,
    status: mapColumnToMarketingStatus(nextColumn),
    statusChangedAt: at,
    statusHistory: nextHistory,
  };
}
