import type {
  CommandTask,
  Department,
  TaskActivity,
  TaskChecklistItem,
  TaskComment,
  TaskPriority,
  TaskSubtask,
} from '@/types/task';
import {
  FULL_MARKETING_TASK_VERSION,
  isFullMarketingDetailedTask,
  upgradeLegacyMarketingDetailedTask,
} from './marketingTaskFields';
import { normalizeMarketingPriority, ownersToAssignees } from './marketingTaskSync';
import type { TeamMember } from './teamMemberUtils';
import { normalizeAssigneeEmails } from './teamMemberUtils';
import { buildMarketingStatusHistory } from './marketingTaskStatus';
import { calendarToday, toLocalCalendarDateString } from './taskDashboard';

export type MarketingParentType = 'event' | 'program' | 'campaign' | 'sales';

export interface TaskSource {
  type: MarketingParentType;
  parentId: string;
  parentName: string;
  href: string;
  stageId?: string;
  stageName?: string;
  eventDate: string;
  sourceTaskId: string;
}

export interface MarketingParent {
  id: string;
  name?: string;
  date?: string;
  createdAt?: string;
  detailedTasks?: MarketingDetailedTask[];
  stageDeadlines?: Record<string, string>;
  /** Per-event overrides for task-group owners (category id → owner display name). */
  categoryOwnerOverrides?: Record<string, string>;
}

export interface MarketingDetailedTask {
  id: string;
  title?: string;
  name?: string;
  status?: string;
  owner?: string;
  assignees?: string[];
  stageId?: string | number;
  source?: string;
  resources?: unknown[];
  /** ISO timestamp when status was last changed (for kanban sort). */
  statusChangedAt?: string;
  /** Pipeline status transitions for momentum scoring. */
  statusHistory?: { status: string; at: string }[];
  /** 2+ = full task fields editable from Tasks sidebar. */
  taskVersion?: number;
  description?: string;
  priority?: TaskPriority;
  department?: Department;
  departments?: Department[];
  dueDate?: string;
  dueDateChangeCount?: number;
  startDate?: string;
  timeEstimate?: string;
  tags?: string[];
  subtasks?: TaskSubtask[];
  checklist?: TaskChecklistItem[];
  comments?: TaskComment[];
  activity?: TaskActivity[];
  completedAt?: string;
  createdAt?: string;
  createdBy?: string;
  /** Group label within a pipeline step (e.g. Logistics, Content). */
  taskCategory?: string;
  /** Stable id for task category (from configuration). */
  taskCategoryId?: string;
}

export function isFullMarketingCommandTask(task: CommandTask): boolean {
  return Boolean(task.source) && (task.marketingTaskVersion ?? 0) >= FULL_MARKETING_TASK_VERSION;
}

export const MARKETING_TASK_PREFIX = 'mkt:';

export function isMarketingTaskId(id: string): boolean {
  return id.startsWith(MARKETING_TASK_PREFIX);
}

export function buildMarketingTaskId(
  type: MarketingParentType,
  parentId: string,
  taskId: string
): string {
  return `${MARKETING_TASK_PREFIX}${type}:${parentId}:${taskId}`;
}

export function parseMarketingTaskId(id: string): {
  type: MarketingParentType;
  parentId: string;
  taskId: string;
} | null {
  if (!isMarketingTaskId(id)) return null;
  const rest = id.slice(MARKETING_TASK_PREFIX.length);
  const [type, parentId, taskId] = rest.split(':');
  if (
    (type !== 'event' &&
      type !== 'program' &&
      type !== 'campaign' &&
      type !== 'sales') ||
    !parentId ||
    !taskId
  ) {
    return null;
  }
  return { type: type as MarketingParentType, parentId, taskId };
}

export function parseParentDate(item: { date?: string; createdAt?: string }): string {
  const raw = item.date || item.createdAt;
  if (!raw) return calendarToday();
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return calendarToday();
  return toLocalCalendarDateString(d);
}

/** Calendar date for month filters — preserves YYYY-MM-DD without timezone shift. */
export function parentCalendarDate(parent: { date?: string }): string {
  const raw = (parent.date || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  return parseParentDate({ date: raw });
}

export function matchesTaskMonthFilter(task: CommandTask, filterMonth: string): boolean {
  if (filterMonth === 'all') return true;
  const isCurrentMonthView = filterMonth === new Date().toISOString().slice(0, 7);
  const eventDate = task.source?.eventDate || '';
  if (eventDate) {
    if (eventDate.slice(0, 7) === filterMonth) return true;
  } else if (isCurrentMonthView) {
    return true;
  }
  const dueMonth = (task.dueDate || '').slice(0, 7);
  return dueMonth === filterMonth;
}

export function mapMarketingStatusToColumn(status?: string): string {
  const s = (status || 'To do').toLowerCase().replace(/\s+/g, ' ').trim();
  if (s === 'skipped') return 'skipped';
  if (s === 'done' || s === 'completed') return 'done';
  if (s === 'in review') return 'review';
  if (s === 'in progress') return 'progress';
  if (s === 'to do' || s === 'todo') return 'todo';
  return 'todo';
}

export function mapColumnToMarketingStatus(columnId: string): string {
  switch (columnId) {
    case 'progress':
      return 'In progress';
    case 'review':
      return 'In Review';
    case 'done':
      return 'Done';
    case 'skipped':
      return 'Skipped';
    default:
      return 'To do';
  }
}

function resolveOwnerEmail(
  task: MarketingDetailedTask,
  members: TeamMember[]
): string[] {
  const fromArray = normalizeAssigneeEmails(task.assignees || [], members);
  const fromOwner = ownersToAssignees(task.owner, members);
  const merged: string[] = [];
  for (const email of [...fromArray, ...fromOwner]) {
    const lower = email.toLowerCase();
    if (!merged.some((e) => e.toLowerCase() === lower)) merged.push(lower);
  }
  return merged;
}

function stageDueDate(
  parent: MarketingParent,
  stageId?: string | number
): string {
  if (stageId != null && parent.stageDeadlines?.[String(stageId)]) {
    return parent.stageDeadlines[String(stageId)].slice(0, 10);
  }
  return parseParentDate(parent);
}

function flattenParentTasks(
  parent: MarketingParent,
  type: MarketingParentType,
  members: TeamMember[],
  stagesMap: Record<string, string>
): CommandTask[] {
  const tasks = parent.detailedTasks || [];
  const parentName =
    parent.name ||
    (type === 'event'
      ? 'Untitled event'
      : type === 'program'
        ? 'Untitled program'
        : type === 'campaign'
          ? 'Untitled campaign'
          : type === 'sales'
            ? 'Untitled sales campaign'
            : 'Untitled');
  const eventDate = parentCalendarDate(parent);
  const href =
    type === 'event'
      ? `/events/${parent.id}`
      : type === 'program'
        ? `/programs/${parent.id}`
        : type === 'campaign'
          ? `/campaigns/${parent.id}`
          : '/tasks';

  return tasks.map((task, index) => {
    const normalizedTask = upgradeLegacyMarketingDetailedTask(task, parent);
    const taskId = normalizedTask.id || `${parent.id}-task-${index}`;
    const stageId = normalizedTask.stageId != null ? String(normalizedTask.stageId) : undefined;
    const fullTask = isFullMarketingDetailedTask(normalizedTask);
    const assignees = resolveOwnerEmail(normalizedTask, members);
    const dueDate =
      (fullTask && normalizedTask.dueDate?.trim()) || stageDueDate(parent, stageId);
    const status = mapMarketingStatusToColumn(normalizedTask.status);

    const source: TaskSource = {
      type,
      parentId: parent.id,
      parentName,
      href,
      stageId,
      stageName: stageId ? stagesMap[stageId] || stageId : undefined,
      eventDate,
      sourceTaskId: taskId,
    };

    const statusHistory = buildMarketingStatusHistory(normalizedTask, parent);

    const stageTag = stageId ? stagesMap[stageId] || stageId : undefined;
    const tags = fullTask
      ? (normalizedTask.tags?.length ? normalizedTask.tags : stageTag ? [stageTag] : [])
      : stageTag
        ? [stageTag]
        : [];

    return {
      id: buildMarketingTaskId(type, parent.id, taskId),
      title: (normalizedTask.title || normalizedTask.name || 'Untitled task').trim(),
      description: fullTask
        ? (normalizedTask.description ?? '')
        : normalizedTask.source
          ? `Source: ${normalizedTask.source}`
          : '',
      status,
      priority: fullTask ? normalizeMarketingPriority(normalizedTask.priority) : 'medium',
      assignees,
      department: fullTask
        ? (normalizedTask.department as Department) ||
          ((type === 'sales' ? 'sales' : 'marketing') as Department)
        : ((type === 'sales' ? 'sales' : 'marketing') as Department),
      departments: fullTask
        ? normalizedTask.departments?.length
          ? normalizedTask.departments
          : normalizedTask.department
            ? [normalizedTask.department as Department]
            : undefined
        : undefined,
      dueDate,
      dueDateChangeCount: fullTask ? normalizedTask.dueDateChangeCount : undefined,
      startDate: fullTask ? normalizedTask.startDate : undefined,
      timeEstimate: fullTask ? normalizedTask.timeEstimate : undefined,
      tags,
      subtasks: fullTask ? normalizedTask.subtasks || [] : [],
      checklist: fullTask ? normalizedTask.checklist || [] : [],
      comments: fullTask ? normalizedTask.comments || [] : [],
      activity: fullTask ? normalizedTask.activity || [] : [],
      statusHistory,
      completedAt:
        normalizedTask.completedAt ||
        (status === 'done' ? statusHistory[statusHistory.length - 1]?.at : undefined),
      createdAt: fullTask && normalizedTask.createdAt ? normalizedTask.createdAt : eventDate,
      createdBy: fullTask ? normalizedTask.createdBy : undefined,
      marketingTaskVersion: normalizedTask.taskVersion,
      taskCategory: normalizedTask.taskCategory,
      taskCategoryId: normalizedTask.taskCategoryId,
      source,
    };
  });
}

export function flattenMarketingTasks(
  events: MarketingParent[],
  programs: MarketingParent[],
  campaigns: MarketingParent[],
  sales: MarketingParent[],
  members: TeamMember[],
  stagesMap: Record<string, string> = {}
): CommandTask[] {
  const fromEvents = events.flatMap((e) =>
    flattenParentTasks(e, 'event', members, stagesMap)
  );
  const fromPrograms = programs.flatMap((p) =>
    flattenParentTasks(p, 'program', members, stagesMap)
  );
  const fromCampaigns = campaigns.flatMap((c) =>
    flattenParentTasks(c, 'campaign', members, stagesMap)
  );
  const fromSales = sales.flatMap((s) =>
    flattenParentTasks(s, 'sales', members, stagesMap)
  );
  return [...fromEvents, ...fromPrograms, ...fromCampaigns, ...fromSales];
}

export function patchMarketingDetailedTask(
  parent: MarketingParent,
  taskId: string,
  patch: Partial<MarketingDetailedTask>
): MarketingDetailedTask[] {
  return (parent.detailedTasks || []).map((t) =>
    t.id === taskId ? { ...t, ...patch } : t
  );
}
