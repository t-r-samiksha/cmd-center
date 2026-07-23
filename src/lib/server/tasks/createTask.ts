import { db } from '@/lib/server/firebase-admin';
import { stripUndefinedDeep } from '@/lib/firestoreSanitize';
import type {
  CommandTask,
  CommandTaskInput,
  Department,
  TaskActivity,
  TaskPriority,
  TaskSubtask,
} from '@/lib/server/tasks/types';

const TASKS_COLLECTION = 'tasks';

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

function now(): string {
  return new Date().toISOString();
}

function buildActivity(text: string, userName?: string): TaskActivity {
  return { id: uid(), text, at: now(), userName };
}

function validateTaskFields(task: Partial<CommandTaskInput>): string | null {
  if (!task.title?.trim()) return 'Title is required';
  if (!task.assignees?.length) return 'At least one assignee is required';
  if (!task.department && !task.departments?.length) return 'Department is required';
  if (!task.dueDate?.trim()) return 'Due date is required';
  return null;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  priority?: TaskPriority;
  assignees: string[];
  department: Department;
  dueDate: string;
  tags?: string[];
  subtasks?: TaskSubtask[];
  createdBy?: string;
}

/** Mirrors `addTask` in src/lib/useTasks.ts, using firebase-admin instead of the client SDK. */
export async function createTask(input: CreateTaskInput): Promise<string> {
  const err = validateTaskFields(input);
  if (err) throw new Error(err);

  const status = 'todo';
  const actor = input.createdBy || 'System';
  const departments: Department[] = [input.department];

  const payload: Omit<CommandTask, 'id'> = {
    title: input.title.trim(),
    description: input.description ?? '',
    status,
    priority: input.priority ?? 'medium',
    assignees: input.assignees,
    department: departments[0],
    departments,
    dueDate: input.dueDate.slice(0, 10),
    tags: input.tags ?? [],
    subtasks: input.subtasks ?? [],
    checklist: [],
    comments: [],
    activity: [buildActivity('Task created via Google Chat', actor)],
    statusHistory: [{ status, at: now() }],
    createdAt: now(),
    createdBy: input.createdBy,
  };

  const ref = await db.collection(TASKS_COLLECTION).add(stripUndefinedDeep(payload));
  return ref.id;
}
