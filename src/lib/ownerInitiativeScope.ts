import type { InitiativeEntityKind } from './initiativeEntity';
import { getInitiativeConfig } from './initiativeEntity';
import { parseInitiativeOwnership } from './initiativeOwnership';
import {
  computeInitiativeHealth,
  computeInitiativeHealthFromTasks,
  isMarketingTaskOverdue,
  type InitiativeHealth,
} from './initiativeHealth';
import type {
  MarketingDetailedTask,
  MarketingParent,
  MarketingParentType,
} from './marketingTasks';
import { itemsInMonth } from './commandAggregations';
import { calendarToday } from './taskDashboard';
import {
  categoriesForStep,
  LEGACY_TASK_CATEGORY_SETTINGS_DOC,
  normalizeStagesWithCategories,
  normalizeTaskCategories,
  resolveCategoryName,
  resolveCategoryOwner,
  resolveTaskCategoryId,
  type PipelineStageDefinition,
} from './taskCategories';
import { findMemberByToken, type TeamMember } from './teamMemberUtils';
import { doc, getDoc } from '@/lib/fs';
import { db } from './firebase';

export type OwnerScopeKind = 'initiative' | 'category';

export interface OwnerScopeItem {
  id: string;
  scopeKind: OwnerScopeKind;
  initiativeKind: MarketingParentType;
  parentId: string;
  parentName: string;
  href: string;
  label: string;
  roleLabel: string;
  health: InitiativeHealth;
  openTasks: MarketingDetailedTask[];
  overdueTasks: MarketingDetailedTask[];
}

export type InitiativeStagesCatalog = Record<
  InitiativeEntityKind,
  PipelineStageDefinition[]
>;

export function ownerTokenMatchesUser(
  ownerToken: string | undefined,
  userEmail: string,
  members: TeamMember[]
): boolean {
  const token = (ownerToken || '').trim();
  const email = userEmail.toLowerCase().trim();
  if (!token || !email) return false;
  if (token.toLowerCase() === email) return true;
  const member = findMemberByToken(token, members);
  return member?.email.toLowerCase() === email;
}

export function initiativeOwnershipMatchesUser(
  owner: string | undefined,
  others: string[] | undefined,
  userEmail: string,
  members: TeamMember[]
): boolean {
  const parsed = parseInitiativeOwnership(owner, others);
  if (ownerTokenMatchesUser(parsed.owner, userEmail, members)) return true;
  return parsed.others.some((name) =>
    ownerTokenMatchesUser(name, userEmail, members)
  );
}

/** Primary initiative owner only — used for personal dashboard scope. */
export function initiativePrimaryOwnerMatchesUser(
  owner: string | undefined,
  others: string[] | undefined,
  userEmail: string,
  members: TeamMember[]
): boolean {
  const parsed = parseInitiativeOwnership(owner, others);
  return ownerTokenMatchesUser(parsed.owner, userEmail, members);
}

function parentHref(kind: MarketingParentType, parentId: string): string {
  const prefix =
    kind === 'event'
      ? '/events'
      : kind === 'program'
        ? '/programs'
        : kind === 'campaign'
          ? '/campaigns'
          : '/tasks';
  return kind === 'sales' ? '/tasks' : `${prefix}/${parentId}`;
}

function parentDisplayName(
  parent: MarketingParent,
  kind: MarketingParentType
): string {
  if (parent.name?.trim()) return parent.name.trim();
  if (kind === 'event') return 'Untitled event';
  if (kind === 'program') return 'Untitled program';
  if (kind === 'campaign') return 'Untitled campaign';
  return 'Untitled sales campaign';
}

function kindLabel(kind: MarketingParentType): string {
  if (kind === 'event') return 'Event';
  if (kind === 'program') return 'Program';
  if (kind === 'campaign') return 'Campaign';
  return 'Sales';
}

function isOpenMarketingTask(status?: string): boolean {
  const s = (status || '').toLowerCase().trim();
  return s !== 'done' && s !== 'skipped' && s !== 'completed';
}

function openTasksInScope(tasks: MarketingDetailedTask[]): MarketingDetailedTask[] {
  return tasks.filter((t) => isOpenMarketingTask(t.status));
}

function overdueTasksInScope(
  tasks: MarketingDetailedTask[],
  parent: MarketingParent,
  today: string
): MarketingDetailedTask[] {
  return openTasksInScope(tasks).filter((t) =>
    isMarketingTaskOverdue(t, parent, today)
  );
}

function healthSortRank(item: OwnerScopeItem): number {
  const colorRank =
    item.health.color === 'red' ? 0 : item.health.color === 'amber' ? 1 : 2;
  return colorRank * 1000 - item.health.overdueCount * 10 - item.health.openCount;
}

interface ParentRow {
  kind: MarketingParentType;
  entityKind: InitiativeEntityKind;
  parent: MarketingParent & { owner?: string; others?: string[] };
}

export function buildOwnerScopeItems(
  parents: ParentRow[],
  stagesCatalog: InitiativeStagesCatalog,
  userEmail: string,
  members: TeamMember[],
  month: string,
  today: string = calendarToday()
): OwnerScopeItem[] {
  if (!userEmail.trim()) return [];

  const inMonthParents = parents.filter((row) =>
    itemsInMonth([row.parent], month).length > 0
  );

  const items: OwnerScopeItem[] = [];
  const initiativeKeys = new Set<string>();

  for (const { kind, entityKind, parent } of inMonthParents) {
    const parentName = parentDisplayName(parent, kind);
    const href = parentHref(kind, parent.id);
    const tasks = parent.detailedTasks || [];

    if (
      initiativePrimaryOwnerMatchesUser(
        parent.owner,
        parent.others,
        userEmail,
        members
      )
    ) {
      const health = computeInitiativeHealth(parent, today);
      const openTasks = openTasksInScope(tasks);
      if (openTasks.length > 0 || health.overdueCount > 0) {
        initiativeKeys.add(parent.id);
        items.push({
          id: `initiative:${parent.id}`,
          scopeKind: 'initiative',
          initiativeKind: kind,
          parentId: parent.id,
          parentName,
          href,
          label: parentName,
          roleLabel: `${kindLabel(kind)} owner`,
          health,
          openTasks,
          overdueTasks: overdueTasksInScope(tasks, parent, today),
        });
      }
    }

    const stages = stagesCatalog[entityKind] || [];
    const categoryBuckets = new Map<
      string,
      { categoryName: string; tasks: MarketingDetailedTask[] }
    >();

    for (const task of tasks) {
      const stageId = task.stageId != null ? String(task.stageId) : '';
      const stage = stages.find((s) => String(s.id) === stageId);
      const categories = categoriesForStep(stage);
      const categoryId = resolveTaskCategoryId(task, categories);
      const categoryName = resolveCategoryName(categoryId, categories);
      const categoryOwner = resolveCategoryOwner(categoryId, categories, parent);
      if (!ownerTokenMatchesUser(categoryOwner, userEmail, members)) continue;

      const bucketKey = `${parent.id}:${categoryName.toLowerCase().trim() || 'general'}`;
      const bucket = categoryBuckets.get(bucketKey) || {
        categoryName,
        tasks: [],
      };
      bucket.tasks.push(task);
      categoryBuckets.set(bucketKey, bucket);
    }

    for (const bucket of categoryBuckets.values()) {
      if (initiativeKeys.has(parent.id)) continue;

      const scopedTasks = bucket.tasks;
      const health = computeInitiativeHealthFromTasks(scopedTasks, parent, today);
      const openTasks = openTasksInScope(scopedTasks);
      if (openTasks.length === 0 && health.overdueCount === 0) continue;

      const categorySlug = bucket.categoryName.toLowerCase().trim() || 'general';

      items.push({
        id: `category:${parent.id}:${categorySlug}`,
        scopeKind: 'category',
        initiativeKind: kind,
        parentId: parent.id,
        parentName,
        href,
        label: parentName,
        roleLabel: `Category · ${bucket.categoryName}`,
        health,
        openTasks,
        overdueTasks: overdueTasksInScope(scopedTasks, parent, today),
      });
    }
  }

  return items.sort((a, b) => healthSortRank(a) - healthSortRank(b));
}

export async function loadInitiativeStagesCatalog(): Promise<InitiativeStagesCatalog> {
  const kinds: InitiativeEntityKind[] = ['event', 'program', 'campaign', 'sales'];
  const catalog = {} as InitiativeStagesCatalog;

  await Promise.all(
    kinds.map(async (kind) => {
      const config = getInitiativeConfig(kind);
      try {
        const [stagesSnap, legacySnap] = await Promise.all([
          getDoc(doc(db, 'settings', config.stagesSettingsDoc)),
          getDoc(doc(db, 'settings', LEGACY_TASK_CATEGORY_SETTINGS_DOC[kind])),
        ]);
        const legacyGlobal = legacySnap.exists()
          ? normalizeTaskCategories(legacySnap.data().categories)
          : undefined;
        const rawStages = stagesSnap.exists() ? stagesSnap.data().stages || [] : [];
        catalog[kind] = normalizeStagesWithCategories(rawStages, legacyGlobal);
      } catch (e) {
        console.error(`Failed to load stages for ${kind}`, e);
        catalog[kind] = [];
      }
    })
  );

  return catalog;
}
