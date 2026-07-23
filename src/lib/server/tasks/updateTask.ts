import type { UpdateData } from 'firebase-admin/firestore';
import { db } from '@/lib/server/firebase-admin';
import { stripUndefinedDeep } from '@/lib/firestoreSanitize';
import { applyDueDateChange } from '@/lib/taskDueDatePolicy';
import {
  DEFAULT_STATUS_COLUMNS,
  normalizeStatusColumns,
} from '@/lib/server/tasks/types';
import type { CommandTask, StatusColumn, TaskActivity } from '@/lib/server/tasks/types';

const TASKS_COLLECTION = 'tasks';
const STATUS_COLUMNS_DOC = 'task_status_columns';

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

function now(): string {
  return new Date().toISOString();
}

function buildActivity(text: string, userName?: string): TaskActivity {
  return { id: uid(), text, at: now(), userName };
}

function statusLabel(statusId: string, columns: StatusColumn[]): string {
  return columns.find((c) => c.id === statusId)?.label || statusId;
}

async function getStatusColumns(): Promise<StatusColumn[]> {
  const snap = await db.collection('settings').doc(STATUS_COLUMNS_DOC).get();
  if (!snap.exists) return DEFAULT_STATUS_COLUMNS;
  const data = snap.data();
  const cols = (data?.columns as StatusColumn[]) || DEFAULT_STATUS_COLUMNS;
  return normalizeStatusColumns(cols);
}

/** Mirrors `updateTask` in src/lib/useTasks.ts, using firebase-admin instead of the client SDK. */
export async function updateTask(
  taskId: string,
  patch: Partial<CommandTask>,
  updatedBy?: string
): Promise<boolean> {
  const taskRef = db.collection(TASKS_COLLECTION).doc(taskId);
  const snap = await taskRef.get();
  if (!snap.exists) return false;

  const oldTask = { id: snap.id, ...snap.data() } as CommandTask;
  const statusColumns = await getStatusColumns();
  const actor = updatedBy || 'System';
  const changes: TaskActivity[] = [];

  const updates: Partial<CommandTask> = { ...patch };

  if (patch.dueDate !== undefined) {
    const dueDateChange = applyDueDateChange(oldTask, patch.dueDate);
    if (dueDateChange) {
      updates.dueDate = dueDateChange.dueDate;
      updates.dueDateChangeCount = dueDateChange.dueDateChangeCount;
    } else {
      delete updates.dueDate;
    }
  }

  Object.entries(updates).forEach(([key, value]) => {
    if (JSON.stringify(oldTask[key as keyof CommandTask]) === JSON.stringify(value)) {
      return;
    }
    let text = `Updated ${key}`;
    if (key === 'status') {
      text = `changed status from ${statusLabel(oldTask.status, statusColumns)} to ${statusLabel(String(value), statusColumns)}`;
    } else if (key === 'priority') {
      text = `changed priority from ${oldTask.priority} to ${value}`;
    } else if (key === 'assignees') {
      text = 'updated assignees';
    } else if (key === 'department') {
      text = `changed department to ${value}`;
    } else if (key === 'dueDate') {
      text = `set due date to ${value}`;
    } else if (key === 'title') {
      text = 'updated title';
    }
    changes.push(buildActivity(text, actor));
  });

  if (patch.status && patch.status !== oldTask.status) {
    const at = now();
    updates.statusHistory = [
      ...(oldTask.statusHistory || []),
      { status: patch.status, at },
    ];
    if (patch.status === 'done') {
      updates.completedAt = at;
    } else {
      (updates as Record<string, unknown>).completedAt = null;
    }
  }
  if (changes.length) {
    updates.activity = [...(oldTask.activity || []), ...changes];
  }

  await taskRef.update(stripUndefinedDeep(updates) as UpdateData<CommandTask>);
  return true;
}
