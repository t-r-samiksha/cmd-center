import type { MarketingDetailedTask } from './marketingTasks';
import {
  countVisibleEventTasks,
  isMarketingTaskFinished,
} from './eventTaskStats';

export interface RoadmapStage {
  id: string | number;
  name?: string;
  icon?: unknown;
}

export interface InitiativeWithSkippedStages {
  skippedStages?: string[];
  phase?: string;
}

export function getRoadmapStages(stages: RoadmapStage[]): RoadmapStage[] {
  return stages.filter((s) => String(s.id) !== 'completed');
}

export function isStageExplicitlySkipped(
  initiative: InitiativeWithSkippedStages | undefined,
  stageId: string | number
): boolean {
  return (initiative?.skippedStages || []).some(
    (id) => String(id) === String(stageId)
  );
}

export function getStageTasks(
  tasks: MarketingDetailedTask[] | undefined,
  stageId: string | number
): MarketingDetailedTask[] {
  return (tasks || []).filter((t) => String(t.stageId) === String(stageId));
}

export function isStageFinishedByTasks(stageTasks: MarketingDetailedTask[]): boolean {
  return (
    stageTasks.length > 0 &&
    stageTasks.every((t) => isMarketingTaskFinished(t.status))
  );
}

export function isStageComplete(
  initiative: InitiativeWithSkippedStages | undefined,
  stageId: string | number,
  tasks: MarketingDetailedTask[] | undefined
): boolean {
  if (isStageExplicitlySkipped(initiative, stageId)) return true;
  return isStageFinishedByTasks(getStageTasks(tasks, stageId));
}

export function isStageVisuallySkipped(
  initiative: InitiativeWithSkippedStages | undefined,
  stageId: string | number,
  tasks: MarketingDetailedTask[] | undefined
): boolean {
  if (isStageExplicitlySkipped(initiative, stageId)) return true;
  const stageTasks = getStageTasks(tasks, stageId);
  if (stageTasks.length === 0) return false;
  const skippedCount = stageTasks.filter(
    (t) => (t.status || '').toLowerCase().trim() === 'skipped'
  ).length;
  return skippedCount > 0 && skippedCount === stageTasks.length;
}

export function getStageConnectorProgress(
  initiative: InitiativeWithSkippedStages | undefined,
  stageId: string | number,
  tasks: MarketingDetailedTask[] | undefined
): number {
  if (isStageComplete(initiative, stageId, tasks)) return 1;
  const stageTasks = getStageTasks(tasks, stageId);
  if (stageTasks.length === 0) return 0;
  const finished = stageTasks.filter((t) => isMarketingTaskFinished(t.status)).length;
  return finished / stageTasks.length;
}

export function resolvePhaseAfterUnskip(
  initiative: InitiativeWithSkippedStages | undefined,
  stages: RoadmapStage[],
  tasks: MarketingDetailedTask[] | undefined,
  removedStageId: string | number
): string {
  const remainingSkipped = (initiative?.skippedStages || []).filter(
    (id) => String(id) !== String(removedStageId)
  );
  const nextInitiative = { ...initiative, skippedStages: remainingSkipped };
  const roadmap = getRoadmapStages(stages);
  for (const stage of roadmap) {
    if (!isStageComplete(nextInitiative, stage.id, tasks)) {
      return String(stage.id);
    }
  }
  return 'completed';
}

export function resolvePhaseAfterStage(
  stages: RoadmapStage[],
  completedStageId: string | number
): string {
  const roadmap = getRoadmapStages(stages);
  const idx = roadmap.findIndex((s) => String(s.id) === String(completedStageId));
  if (idx < 0) return String(completedStageId);
  if (idx < roadmap.length - 1) return String(roadmap[idx + 1].id);
  return 'completed';
}

/** First roadmap stage that still has incomplete work (skipped stages count as done). */
export function computeInitiativePhase(
  initiative: InitiativeWithSkippedStages | undefined,
  stages: RoadmapStage[],
  tasks: MarketingDetailedTask[] | undefined
): string {
  const roadmap = getRoadmapStages(stages);
  for (const stage of roadmap) {
    if (!isStageComplete(initiative, stage.id, tasks)) {
      return String(stage.id);
    }
  }
  return 'completed';
}

export function isInitiativeRoadmapComplete(
  initiative: InitiativeWithSkippedStages | undefined,
  stages: RoadmapStage[],
  tasks: MarketingDetailedTask[] | undefined
): boolean {
  return getRoadmapStages(stages).every((stage) =>
    isStageComplete(initiative, stage.id, tasks)
  );
}

/** Progress % for list cards — matches EventBoard task tab (includes skipped tasks). */
export function getInitiativeTaskProgressPercent(
  detailedTasks: MarketingDetailedTask[] | undefined,
  stages: RoadmapStage[]
): number {
  if (!detailedTasks?.length || stages.length === 0) return 0;
  return countVisibleEventTasks(detailedTasks, stages).percent;
}
