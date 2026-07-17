import type { InitiativeEntityKind } from './initiativeEntity';
import type { MarketingDetailedTask, MarketingParent } from './marketingTasks';

export interface TaskCategoryDefinition {
  id: string;
  name: string;
  /** Default owner display name (matches configuration assignee dropdown). */
  owner: string;
  order?: number;
}

/** Pipeline step — categories are scoped to each step. */
export interface PipelineStageDefinition {
  id: string;
  name: string;
  icon?: string;
  taskCategories?: TaskCategoryDefinition[];
}

export const GENERAL_TASK_CATEGORY_ID = 'general';

export const DEFAULT_TASK_CATEGORIES: TaskCategoryDefinition[] = [
  { id: GENERAL_TASK_CATEGORY_ID, name: 'General', owner: '', order: 0 },
];

export const TASK_CATEGORY_SETTINGS_DOC: Record<InitiativeEntityKind, string> = {
  event: 'event_task_categories',
  program: 'program_task_categories',
  campaign: 'campaign_task_categories',
  sales: 'sales_task_categories',
};

/** @deprecated Legacy global catalog — migrated onto each step's taskCategories. */
export const LEGACY_TASK_CATEGORY_SETTINGS_DOC = TASK_CATEGORY_SETTINGS_DOC;

export function categoriesForStep(
  stage: Pick<PipelineStageDefinition, 'taskCategories'> | undefined | null
): TaskCategoryDefinition[] {
  return normalizeTaskCategories(stage?.taskCategories);
}

export function normalizeStagesWithCategories(
  rawStages: unknown[],
  legacyGlobal?: TaskCategoryDefinition[]
): PipelineStageDefinition[] {
  const fallback = legacyGlobal?.length
    ? normalizeTaskCategories(legacyGlobal)
    : DEFAULT_TASK_CATEGORIES;

  if (!Array.isArray(rawStages)) return [];

  return rawStages.map((item, index) => {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = String(row.id || `p${index + 1}`).trim();
    const name = String(row.name || 'Unnamed step').trim();
    return {
      id,
      name,
      ...(typeof row.icon === 'string' ? { icon: row.icon } : {}),
      taskCategories: normalizeTaskCategories(row.taskCategories ?? fallback),
    };
  });
}

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

export function normalizeTaskCategories(
  raw: unknown
): TaskCategoryDefinition[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [...DEFAULT_TASK_CATEGORIES];
  }
  const seen = new Set<string>();
  const out: TaskCategoryDefinition[] = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const row = item as Record<string, unknown>;
    const id = String(row.id || '').trim() || uid();
    if (seen.has(id)) return;
    seen.add(id);
    const name = String(row.name || '').trim() || 'Unnamed';
    out.push({
      id,
      name,
      owner: String(row.owner || '').trim(),
      order: typeof row.order === 'number' ? row.order : index,
    });
  });
  out.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (!out.some((c) => c.id === GENERAL_TASK_CATEGORY_ID)) {
    out.unshift({ ...DEFAULT_TASK_CATEGORIES[0] });
  }
  return out;
}

export function categoryById(
  categories: TaskCategoryDefinition[],
  id?: string
): TaskCategoryDefinition | undefined {
  if (!id) return undefined;
  return categories.find((c) => c.id === id);
}

/** Resolve stored task category id from id field or legacy name string. */
export function resolveTaskCategoryId(
  task: Pick<MarketingDetailedTask, 'taskCategoryId' | 'taskCategory'>,
  categories: TaskCategoryDefinition[]
): string {
  const direct = (task.taskCategoryId || '').trim();
  if (direct && categories.some((c) => c.id === direct)) return direct;

  const legacyName = (task.taskCategory || '').trim().toLowerCase();
  if (legacyName) {
    const match = categories.find(
      (c) => c.name.trim().toLowerCase() === legacyName
    );
    if (match) return match.id;
  }
  return GENERAL_TASK_CATEGORY_ID;
}

export function resolveCategoryName(
  categoryId: string,
  categories: TaskCategoryDefinition[]
): string {
  return categoryById(categories, categoryId)?.name || 'General';
}

export function resolveCategoryOwner(
  categoryId: string,
  categories: TaskCategoryDefinition[],
  parent?: Pick<MarketingParent, 'categoryOwnerOverrides'>
): string {
  const override = parent?.categoryOwnerOverrides?.[categoryId];
  if (override !== undefined && override !== null) {
    return String(override).trim();
  }
  return categoryById(categories, categoryId)?.owner || '';
}

export function groupTasksByCategoryId<T extends MarketingDetailedTask>(
  tasks: T[],
  categories: TaskCategoryDefinition[]
): Array<{ categoryId: string; name: string; owner: string; tasks: T[] }> {
  const map = new Map<string, T[]>();
  for (const task of tasks) {
    const key = resolveTaskCategoryId(task, categories);
    const list = map.get(key) || [];
    list.push(task);
    map.set(key, list);
  }

  const orderedIds = [
    ...categories.map((c) => c.id),
    ...Array.from(map.keys()).filter((id) => !categories.some((c) => c.id === id)),
  ];

  const seen = new Set<string>();
  const groups: Array<{
    categoryId: string;
    name: string;
    owner: string;
    tasks: T[];
  }> = [];

  for (const categoryId of orderedIds) {
    if (seen.has(categoryId)) continue;
    const bucket = map.get(categoryId);
    if (!bucket?.length) continue;
    seen.add(categoryId);
    groups.push({
      categoryId,
      name: resolveCategoryName(categoryId, categories),
      owner: categoryById(categories, categoryId)?.owner || '',
      tasks: bucket,
    });
  }
  return groups;
}
