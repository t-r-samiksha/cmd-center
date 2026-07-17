import type {
  Department,
  TaskChecklistItem,
  TaskComment,
  TaskPriority,
  TaskSubtask,
} from '@/types/task';
import type { MarketingDetailedTask, MarketingParent } from './marketingTasks';

export const FULL_MARKETING_TASK_VERSION = 2;

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

function now(): string {
  return new Date().toISOString();
}

function parentDueFallback(parent?: MarketingParent): string {
  const raw = parent?.date || parent?.createdAt;
  if (!raw) return now().slice(0, 10);
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return now().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

type CreateFullMarketingTaskInput = {
  id?: string;
  stageId?: string | number;
  title?: string;
  name?: string;
  status?: string;
  source?: string;
  owner?: string;
  assignees?: string[];
  resources?: unknown[];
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
  activity?: MarketingDetailedTask['activity'];
  createdAt?: string;
  createdBy?: string;
  taskCategory?: string;
  taskCategoryId?: string;
};

export function isFullMarketingDetailedTask(task: MarketingDetailedTask): boolean {
  return (task.taskVersion ?? 0) >= FULL_MARKETING_TASK_VERSION;
}

export function upgradeLegacyMarketingDetailedTask(
  task: MarketingDetailedTask,
  parent?: MarketingParent
): MarketingDetailedTask {
  if (isFullMarketingDetailedTask(task)) return task;

  const title = (task.title || task.name || 'Untitled task').trim();
  const eventDate = parentDueFallback(parent);
  const stageId = task.stageId != null ? String(task.stageId) : undefined;
  const dueDate =
    task.dueDate?.trim() ||
    (stageId && parent?.stageDeadlines?.[stageId]
      ? parent.stageDeadlines[stageId].slice(0, 10)
      : undefined);

  return {
    ...task,
    title,
    name: title,
    taskVersion: FULL_MARKETING_TASK_VERSION,
    description:
      task.description?.trim() || (task.source ? `Source: ${task.source}` : ''),
    priority: task.priority ?? 'medium',
    department: task.department ?? 'marketing',
    departments:
      task.departments?.length
        ? task.departments
        : task.department
          ? [task.department]
          : ['marketing'],
    assignees: task.assignees ?? [],
    dueDate,
    dueDateChangeCount: task.dueDateChangeCount ?? 0,
    startDate: task.startDate,
    timeEstimate: task.timeEstimate,
    tags: task.tags ?? [],
    subtasks: task.subtasks ?? [],
    checklist: task.checklist ?? [],
    comments: task.comments ?? [],
    activity:
      task.activity ??
      [{ id: uid(), text: 'Upgraded to full task', at: now() }],
    statusHistory: task.statusHistory ?? [],
    resources: task.resources ?? [],
    createdAt: task.createdAt ?? eventDate,
    createdBy: task.createdBy,
  };
}

export function upgradeParentDetailedTasks(
  parent: MarketingParent
): MarketingDetailedTask[] {
  return (parent.detailedTasks || []).map((task) =>
    upgradeLegacyMarketingDetailedTask(task, parent)
  );
}

/** Default shape for marketing tasks created from today onward. */
export function createFullMarketingDetailedTask(
  input: CreateFullMarketingTaskInput
): MarketingDetailedTask {
  const title = (input.title || input.name || 'New marketing task').trim();
  return {
    id: input.id || uid(),
    stageId: input.stageId,
    title,
    name: title,
    status: input.status || 'To do',
    source: input.source || 'Internal',
    owner: input.owner || '',
    assignees: input.assignees || [],
    resources: input.resources || [],
    taskVersion: FULL_MARKETING_TASK_VERSION,
    description: input.description ?? '',
    priority: input.priority ?? 'medium',
    department: input.department ?? input.departments?.[0] ?? 'marketing',
    departments:
      input.departments?.length
        ? input.departments
        : input.department
          ? [input.department]
          : ['marketing'],
    dueDate: input.dueDate,
    dueDateChangeCount: input.dueDateChangeCount ?? 0,
    startDate: input.startDate,
    timeEstimate: input.timeEstimate,
    tags: input.tags ?? [],
    subtasks: input.subtasks ?? [],
    checklist: input.checklist ?? [],
    comments: input.comments ?? [],
    activity: input.activity ?? [
      { id: uid(), text: 'Created task', at: now() },
    ],
    statusHistory: [],
    createdAt: input.createdAt ?? now(),
    createdBy: input.createdBy,
    taskCategory: input.taskCategory,
    taskCategoryId: input.taskCategoryId,
  };
}

export function upgradeTemplateTasksToFull(
  tasks: Array<Record<string, unknown>>
): MarketingDetailedTask[] {
  return tasks.map((task) =>
    createFullMarketingDetailedTask({
      id: String(task.id ?? uid()),
      stageId: task.stageId as string | number | undefined,
      title: typeof task.title === 'string' ? task.title : undefined,
      name: typeof task.name === 'string' ? task.name : undefined,
      status: typeof task.status === 'string' ? task.status : 'To do',
      source: typeof task.source === 'string' ? task.source : 'Internal',
      owner: typeof task.owner === 'string' ? task.owner : '',
      resources: Array.isArray(task.resources) ? task.resources : [],
      taskCategoryId:
        typeof task.taskCategoryId === 'string' ? task.taskCategoryId : undefined,
    })
  );
}
