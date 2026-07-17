import type { CommandTask } from '@/types/task';
import { sortByPriorityThenDue, sortByRecentlyCompleted } from './taskDashboard';

export interface TaskCategoryGroupSummary {
  id: string;
  parentName: string;
  href: string;
  sourceType: NonNullable<CommandTask['source']>['type'];
  categoryName: string;
  /** Pipeline step label when tasks are scoped to a stage. */
  stageName?: string;
  remainingCount: number;
  /** Incomplete task used for due-date / status column placement. */
  representativeTask: CommandTask;
  tasks: CommandTask[];
}

export type TaskListItem =
  | { kind: 'task'; task: CommandTask }
  | { kind: 'category-group'; group: TaskCategoryGroupSummary };

function isRemainingTask(task: CommandTask): boolean {
  return task.status !== 'done' && task.status !== 'skipped';
}

function representativeTaskForGroup(tasks: CommandTask[]): CommandTask {
  const remaining = tasks.filter(isRemainingTask);
  if (remaining.length > 0) {
    return sortByPriorityThenDue(remaining)[0];
  }
  const doneTasks = tasks.filter((t) => t.status === 'done');
  if (doneTasks.length > 0) {
    return sortByRecentlyCompleted(doneTasks)[0];
  }
  return sortByPriorityThenDue(tasks.filter((t) => t.status === 'skipped'))[0];
}

/** Marketing tasks collapse into event + category summary cards. */
function shouldCollapseMarketingTask(task: CommandTask): boolean {
  return Boolean(task.source);
}

function categoryGroupKey(task: CommandTask): string {
  const src = task.source!;
  const stageId = src.stageId != null ? String(src.stageId) : '';
  const categoryId = (task.taskCategoryId || '').trim() || 'legacy';
  const categoryName = (task.taskCategory || '').trim().toLowerCase();
  return `${src.type}:${src.parentId}:${stageId}:${categoryId}:${categoryName}`;
}

function categoryDisplayName(task: CommandTask): string {
  const name = (task.taskCategory || '').trim();
  if (name) return name;
  return 'General';
}

function buildGroup(
  key: string,
  tasks: CommandTask[]
): TaskCategoryGroupSummary | null {
  if (tasks.length === 0) return null;

  const remaining = tasks.filter(isRemainingTask);
  const rep = representativeTaskForGroup(tasks);
  const src = rep.source!;

  return {
    id: `group:${key}`,
    parentName: src.parentName,
    href: src.href,
    sourceType: src.type,
    categoryName: categoryDisplayName(rep),
    stageName: src.stageName?.trim() || undefined,
    remainingCount: remaining.length,
    representativeTask: rep,
    tasks,
  };
}

/** Collapse categorized marketing tasks into event + category summaries. */
export function collapseTasksForListView(tasks: CommandTask[]): TaskListItem[] {
  const individuals: CommandTask[] = [];
  const buckets = new Map<string, CommandTask[]>();

  for (const task of tasks) {
    if (shouldCollapseMarketingTask(task)) {
      const key = categoryGroupKey(task);
      const list = buckets.get(key) || [];
      list.push(task);
      buckets.set(key, list);
    } else {
      individuals.push(task);
    }
  }

  const items: TaskListItem[] = [];

  for (const [key, grouped] of buckets) {
    const summary = buildGroup(key, grouped);
    if (summary) {
      items.push({ kind: 'category-group', group: summary });
    }
  }

  for (const task of individuals) {
    items.push({ kind: 'task', task });
  }

  return sortListItems(items);
}

function sortListItems(items: TaskListItem[]): TaskListItem[] {
  return [...items].sort((a, b) => {
    const taskA = a.kind === 'task' ? a.task : a.group.representativeTask;
    const taskB = b.kind === 'task' ? b.task : b.group.representativeTask;
    const sorted = sortByPriorityThenDue([taskA, taskB]);
    return sorted[0].id === taskA.id ? -1 : 1;
  });
}

export function listItemDueTask(item: TaskListItem): CommandTask {
  return item.kind === 'task' ? item.task : item.group.representativeTask;
}

/** Tasks to show when a category group card is expanded. */
export function displayTasksInGroup(
  group: TaskCategoryGroupSummary
): CommandTask[] {
  const remaining = group.tasks.filter(isRemainingTask);
  if (remaining.length > 0) {
    return sortByPriorityThenDue(remaining);
  }
  if (group.representativeTask.status === 'done') {
    return sortByRecentlyCompleted(group.tasks.filter((t) => t.status === 'done'));
  }
  return sortByPriorityThenDue(group.tasks.filter((t) => t.status === 'skipped'));
}

/** Incomplete tasks in a collapsed category group, sorted for display. */
export function remainingTasksInGroup(
  group: TaskCategoryGroupSummary
): CommandTask[] {
  return displayTasksInGroup(group);
}

export function kanbanItemsForColumn(
  items: TaskListItem[],
  status: string
): TaskListItem[] {
  return items.filter((item) => listItemDueTask(item).status === status);
}
