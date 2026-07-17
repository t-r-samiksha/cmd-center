export type Department = 'product' | 'sales' | 'marketing';
export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low';

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskComment {
  id: string;
  author: string;
  text: string;
  at: string;
}

export interface TaskActivity {
  id: string;
  text: string;
  at: string;
  userName?: string;
}

export interface StatusHistoryEntry {
  status: string;
  at: string;
}

export interface StatusColumn {
  id: string;
  label: string;
  color: string;
  order: number;
}

export interface TaskSource {
  type: 'event' | 'program' | 'campaign' | 'sales';
  parentId: string;
  parentName: string;
  href: string;
  stageId?: string;
  stageName?: string;
  eventDate: string;
  sourceTaskId: string;
}

export interface CommandTask {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: TaskPriority;
  assignees: string[];
  department: Department;
  /** When set, task spans multiple departments; `department` mirrors the first entry. */
  departments?: Department[];
  dueDate: string;
  /** How many times the deadline was changed after creation (max 2). */
  dueDateChangeCount?: number;
  tags: string[];
  startDate?: string;
  timeEstimate?: string;
  subtasks: TaskSubtask[];
  checklist: TaskChecklistItem[];
  comments: TaskComment[];
  activity: TaskActivity[];
  statusHistory: StatusHistoryEntry[];
  /** Set when status becomes done; cleared when moved out of done. */
  completedAt?: string;
  createdAt: string;
  createdBy?: string;
  /** Populated when task is aggregated from Event Marketing or Platform Events */
  source?: TaskSource;
  /** >= 2 when sourced from a full marketing detailed task (sidebar-editable). */
  marketingTaskVersion?: number;
  /** Group within initiative pipeline step (events/campaigns/platform). */
  taskCategory?: string;
  /** Stable id for task category catalog entry. */
  taskCategoryId?: string;
}

export const DEPARTMENTS: { id: Department; label: string }[] = [
  { id: 'product', label: 'Product' },
  { id: 'sales', label: 'Sales' },
  { id: 'marketing', label: 'Marketing' },
];

export const PRIORITIES: { id: TaskPriority; label: string }[] = [
  { id: 'urgent', label: 'Urgent' },
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
];

export const DEFAULT_STATUS_COLUMNS: StatusColumn[] = [
  { id: 'todo', label: 'To Do', color: 'blue', order: 0 },
  { id: 'progress', label: 'In Progress', color: 'amber', order: 1 },
  { id: 'review', label: 'In Review', color: 'purple', order: 2 },
  { id: 'done', label: 'Completed', color: 'green', order: 3 },
  { id: 'skipped', label: 'Skipped', color: 'slate', order: 4 },
];

const REMOVED_COLUMN_IDS = new Set([
  'on-hold',
  'backlog',
  'testing',
  'deployment',
]);

/** Normalize stored columns — drop removed statuses and remap legacy tasks. */
export function normalizeStatusColumns(columns: StatusColumn[]): StatusColumn[] {
  const filtered = columns.filter((c) => !REMOVED_COLUMN_IDS.has(c.id));
  if (filtered.length >= 5) {
    return [...filtered].sort((a, b) => a.order - b.order);
  }
  return DEFAULT_STATUS_COLUMNS;
}

export function normalizeTaskStatus(status: string): string {
  if (REMOVED_COLUMN_IDS.has(status)) {
    if (status === 'on-hold' || status === 'backlog') return 'todo';
    if (status === 'testing' || status === 'deployment') return 'review';
  }
  return status;
}

export const STATUS_COLORS: Record<string, string> = {
  slate: 'var(--text3)',
  blue: 'var(--blue)',
  amber: 'var(--amber)',
  purple: 'var(--purple)',
  teal: 'var(--teal)',
  green: 'var(--teal)',
};

export type CommandTaskInput = Omit<
  CommandTask,
  'id' | 'comments' | 'activity' | 'statusHistory' | 'createdAt'
> & {
  id?: string;
};
