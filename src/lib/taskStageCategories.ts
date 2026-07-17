import type { MarketingDetailedTask } from './marketingTasks';
import {
  groupTasksByCategoryId,
  resolveCategoryName,
  resolveTaskCategoryId,
  type TaskCategoryDefinition,
} from './taskCategories';

/** @deprecated Use resolveCategoryName with catalog */
export function taskCategoryLabel(task: { taskCategory?: string }): string {
  const value = (task.taskCategory || '').trim();
  return value || 'General';
}

export function groupByTaskCategory<T extends MarketingDetailedTask>(
  tasks: T[],
  categories: TaskCategoryDefinition[]
): Array<[string, T[]]> {
  return groupTasksByCategoryId(tasks, categories).map((g) => [
    g.name,
    g.tasks,
  ]);
}

export function groupByTaskCategoryDetailed<T extends MarketingDetailedTask>(
  tasks: T[],
  categories: TaskCategoryDefinition[]
) {
  return groupTasksByCategoryId(tasks, categories);
}

export function collectTaskCategorySuggestions(
  _tasks: Array<{ taskCategory?: string; stageId?: string | number }>,
  _stageId: string | number,
  categories: TaskCategoryDefinition[]
): TaskCategoryDefinition[] {
  return categories;
}

export function normalizeTaskCategoryFields(
  task: MarketingDetailedTask,
  categories: TaskCategoryDefinition[]
): MarketingDetailedTask {
  const taskCategoryId = resolveTaskCategoryId(task, categories);
  return {
    ...task,
    taskCategoryId,
    taskCategory: resolveCategoryName(taskCategoryId, categories),
  };
}
