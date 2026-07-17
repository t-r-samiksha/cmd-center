import type { InitiativeEntityKind } from './initiativeEntity';
import { getInitiativeConfig } from './initiativeEntity';
import type { MarketingDetailedTask, MarketingParent } from './marketingTasks';
import {
  categoriesForStep,
  GENERAL_TASK_CATEGORY_ID,
  normalizeStagesWithCategories,
  normalizeTaskCategories,
  resolveCategoryName,
  type PipelineStageDefinition,
  type TaskCategoryDefinition,
  LEGACY_TASK_CATEGORY_SETTINGS_DOC,
} from './taskCategories';
import { doc, getDoc } from '@/lib/fs';
import { db } from './firebase';

export interface TemplateTaskCategoryRow {
  id: string;
  stageId?: string | number;
  title?: string;
  taskCategoryId?: string;
}

export function parseTemplateTaskRows(raw: unknown): TemplateTaskCategoryRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: TemplateTaskCategoryRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = String(row.id || '').trim();
    if (!id) continue;
    const taskCategoryId =
      typeof row.taskCategoryId === 'string' && row.taskCategoryId.trim()
        ? row.taskCategoryId.trim()
        : undefined;
    const title =
      typeof row.title === 'string' && row.title.trim()
        ? row.title.trim()
        : typeof row.name === 'string' && row.name.trim()
          ? row.name.trim()
          : undefined;
    rows.push({
      id,
      stageId: row.stageId as string | number | undefined,
      title,
      taskCategoryId,
    });
  }
  return rows;
}

function categoriesForStageId(
  stages: PipelineStageDefinition[],
  stageId: string | number | undefined
): TaskCategoryDefinition[] {
  const stage = stages.find((s) => String(s.id) === String(stageId));
  return categoriesForStep(stage);
}

function shouldApplyTemplateCategory(
  task: MarketingDetailedTask,
  templateCategoryId: string
): boolean {
  const currentId = (task.taskCategoryId || '').trim();
  if (!currentId) return true;
  if (
    currentId === GENERAL_TASK_CATEGORY_ID &&
    templateCategoryId !== GENERAL_TASK_CATEGORY_ID
  ) {
    return true;
  }
  return false;
}

/** Apply template taskCategoryId onto existing initiative tasks (matched by task id). */
export function syncParentTaskCategoriesFromTemplate(
  parent: MarketingParent,
  templateTasks: TemplateTaskCategoryRow[],
  stages: PipelineStageDefinition[]
): { tasks: MarketingDetailedTask[]; changed: boolean } {
  const templateById = new Map<string, string>();
  const templateByStageTitle = new Map<string, string>();
  for (const row of templateTasks) {
    if (!row.taskCategoryId) continue;
    templateById.set(row.id, row.taskCategoryId);
    if (row.title && row.stageId != null) {
      const key = `${String(row.stageId)}::${row.title.trim().toLowerCase()}`;
      templateByStageTitle.set(key, row.taskCategoryId);
    }
  }
  if (templateById.size === 0 && templateByStageTitle.size === 0) {
    return { tasks: parent.detailedTasks || [], changed: false };
  }

  let changed = false;
  const tasks = (parent.detailedTasks || []).map((task) => {
    const taskTitle = (task.title || task.name || '').trim().toLowerCase();
    const stageKey =
      task.stageId != null && taskTitle
        ? `${String(task.stageId)}::${taskTitle}`
        : '';
    const templateCategoryId =
      templateById.get(String(task.id)) ||
      (stageKey ? templateByStageTitle.get(stageKey) : undefined);
    if (!templateCategoryId) return task;
    if (!shouldApplyTemplateCategory(task, templateCategoryId)) return task;
    if ((task.taskCategoryId || '').trim() === templateCategoryId) return task;

    const cats = categoriesForStageId(stages, task.stageId);
    changed = true;
    return {
      ...task,
      taskCategoryId: templateCategoryId,
      taskCategory: resolveCategoryName(templateCategoryId, cats),
    };
  });

  return { tasks, changed };
}

export type InitiativeTemplatesByKind = Record<
  InitiativeEntityKind,
  TemplateTaskCategoryRow[]
>;

export type InitiativeStagesByKind = Record<
  InitiativeEntityKind,
  PipelineStageDefinition[]
>;

export async function loadInitiativeTemplatesAndStages(): Promise<{
  templates: InitiativeTemplatesByKind;
  stages: InitiativeStagesByKind;
}> {
  const kinds: InitiativeEntityKind[] = ['event', 'program', 'campaign', 'sales'];
  const templates = {} as InitiativeTemplatesByKind;
  const stages = {} as InitiativeStagesByKind;

  await Promise.all(
    kinds.map(async (kind) => {
      const config = getInitiativeConfig(kind);
      try {
        const [templateSnap, stagesSnap, legacySnap] = await Promise.all([
          getDoc(doc(db, 'settings', config.templateSettingsDoc)),
          getDoc(doc(db, 'settings', config.stagesSettingsDoc)),
          getDoc(doc(db, 'settings', LEGACY_TASK_CATEGORY_SETTINGS_DOC[kind])),
        ]);

        const legacyGlobal = legacySnap.exists()
          ? normalizeTaskCategories(legacySnap.data().categories)
          : undefined;

        if (stagesSnap.exists()) {
          stages[kind] = normalizeStagesWithCategories(
            stagesSnap.data().stages || [],
            legacyGlobal
          );
        } else {
          stages[kind] = [];
        }

        if (templateSnap.exists()) {
          const data = templateSnap.data();
          const rawTasks = data[config.templateTasksField];
          templates[kind] = parseTemplateTaskRows(rawTasks);
        } else {
          templates[kind] = [];
        }
      } catch (e) {
        console.error(`Failed to load template/stages for ${kind}`, e);
        templates[kind] = [];
        stages[kind] = [];
      }
    })
  );

  return { templates, stages };
}

export function enrichParentWithTemplateCategories(
  parent: MarketingParent,
  kind: InitiativeEntityKind,
  templates: InitiativeTemplatesByKind,
  stagesByKind: InitiativeStagesByKind
): MarketingParent {
  const templateTasks = templates[kind] || [];
  const stages = stagesByKind[kind] || [];
  const { tasks, changed } = syncParentTaskCategoriesFromTemplate(
    parent,
    templateTasks,
    stages
  );
  if (!changed) return parent;
  return { ...parent, detailedTasks: tasks };
}
