export type {
  CommandTask,
  CommandTaskInput,
  Department,
  TaskPriority,
  TaskSubtask,
  TaskChecklistItem,
  TaskComment,
  TaskActivity,
  StatusHistoryEntry,
  StatusColumn,
  TaskSource,
} from '@/types/task';

export {
  DEPARTMENTS,
  PRIORITIES,
  DEFAULT_STATUS_COLUMNS,
  STATUS_COLORS,
  normalizeStatusColumns,
  normalizeTaskStatus,
} from '@/types/task';
