import type { CommandTask } from '@/types/task';
import type { MarketingParentType } from './marketingTasks';

export type InitiativeFilter = {
  type: MarketingParentType;
  parentId: string;
  label: string;
};

export function matchesInitiativeFilter(
  task: CommandTask,
  filter: InitiativeFilter | null
): boolean {
  if (!filter) return true;
  if (!task.source) return false;
  return (
    task.source.type === filter.type && task.source.parentId === filter.parentId
  );
}

export function isSameInitiativeFilter(
  filter: InitiativeFilter | null,
  type: MarketingParentType,
  parentId: string
): boolean {
  return Boolean(
    filter && filter.type === type && filter.parentId === parentId
  );
}
