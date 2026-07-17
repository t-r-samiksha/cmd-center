import type { CommandTask } from '@/types/task';
import {
  categoriesForStep,
  resolveCategoryName,
  resolveTaskCategoryId,
  type PipelineStageDefinition,
} from './taskCategories';
import type { MarketingParentType } from './marketingTasks';

export type StagesByMarketingKind = Record<
  MarketingParentType,
  PipelineStageDefinition[]
>;

/** Resolve task category id + label from the pipeline catalog for list grouping. */
export function enrichCommandTaskCategories(
  tasks: CommandTask[],
  stagesByKind: StagesByMarketingKind | null
): CommandTask[] {
  if (!stagesByKind) return tasks;

  return tasks.map((task) => {
    if (!task.source) return task;
    const stages = stagesByKind[task.source.type] || [];
    const stage = stages.find(
      (s) => String(s.id) === String(task.source!.stageId ?? '')
    );
    const categories = categoriesForStep(stage);
    const taskCategoryId = resolveTaskCategoryId(
      {
        taskCategoryId: task.taskCategoryId,
        taskCategory: task.taskCategory,
      },
      categories
    );
    return {
      ...task,
      taskCategoryId,
      taskCategory: resolveCategoryName(taskCategoryId, categories),
    };
  });
}
