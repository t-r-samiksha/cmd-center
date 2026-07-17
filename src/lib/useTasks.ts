import { useCallback, useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from '@/lib/fs';
import { db } from './firebase';
import { stripUndefinedDeep } from './firestoreSanitize';
import { applyDueDateChange } from './taskDueDatePolicy';
import { safeUnsubscribe, subscribeToQuery } from './firestoreSubscribe';
import type {
  CommandTask,
  CommandTaskInput,
  Department,
  StatusColumn,
  TaskActivity,
  TaskComment,
} from '@/types/task';
import { DEFAULT_STATUS_COLUMNS, normalizeStatusColumns, normalizeTaskStatus } from '@/types/task';

const TASKS_COLLECTION = 'tasks';

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

function now(): string {
  return new Date().toISOString();
}

export function validateTaskFields(
  task: Partial<CommandTaskInput>
): string | null {
  if (!task.title?.trim()) return 'Title is required';
  if (!task.assignees?.length) return 'At least one assignee is required';
  if (!task.department && !task.departments?.length) return 'Department is required';
  if (!task.dueDate?.trim()) return 'Due date is required';
  return null;
}

function statusLabel(statusId: string, columns: StatusColumn[]): string {
  return columns.find((c) => c.id === statusId)?.label || statusId;
}

function buildActivity(
  text: string,
  userName?: string
): TaskActivity {
  return { id: uid(), text, at: now(), userName };
}


export function useTasks(userName?: string) {
  const [tasks, setTasks] = useState<CommandTask[]>([]);
  const [statusColumns, setStatusColumns] = useState<StatusColumn[]>(
    DEFAULT_STATUS_COLUMNS
  );
  const [loading, setLoading] = useState(
    () => true
  );

  useEffect(() => {
    const seedStatusColumns = async () => {
      const ref = doc(db, 'settings', 'task_status_columns');
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, { columns: DEFAULT_STATUS_COLUMNS });
      }
    };

    seedStatusColumns().catch(console.error);

    let columnsAlive = true;
    const unsubColumns = onSnapshot(doc(db, 'settings', 'task_status_columns'), (snap: any) => {
      if (!columnsAlive) return;
      if (snap.exists()) {
        const data = snap.data();
        const cols = (data.columns as StatusColumn[]) || DEFAULT_STATUS_COLUMNS;
        setStatusColumns(normalizeStatusColumns(cols));
      } else {
        setStatusColumns(DEFAULT_STATUS_COLUMNS);
      }
    });

    const q = query(
      collection(db, TASKS_COLLECTION),
      orderBy('createdAt', 'desc')
    );

    const unsubTasks = subscribeToQuery<CommandTask>(
      q,
      (items) => {
        setTasks(
          items.map((item) => ({
            ...item,
            status: normalizeTaskStatus((item.status as string) || 'todo'),
          }))
        );
        setLoading(false);
      },
      (error: any) => {
        console.error('Tasks snapshot error:', error);
        setLoading(false);
      }
    );

    return () => {
      columnsAlive = false;
      safeUnsubscribe(unsubColumns);
      unsubTasks();
    };
  }, []);

  const addTask = useCallback(
    async (input: CommandTaskInput, actorName?: string): Promise<string | null> => {
      const err = validateTaskFields(input);
      if (err) throw new Error(err);

      const status = input.status || 'todo';
      const actor = actorName || userName || 'System';
      const departments =
        input.departments?.length
          ? input.departments
          : input.department
            ? [input.department]
            : (['marketing'] as Department[]);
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
        startDate: input.startDate,
        timeEstimate: input.timeEstimate,
        subtasks: input.subtasks ?? [],
        checklist: input.checklist ?? [],
        comments: [],
        activity: [buildActivity('Created task', actor)],
        statusHistory: [{ status, at: now() }],
        createdAt: now(),
        createdBy: input.createdBy,
      };

      const ref = await addDoc(
        collection(db, TASKS_COLLECTION),
        stripUndefinedDeep(payload)
      );
      return ref.id;
    },
    [userName]
  );

  const updateTask = useCallback(
    async (
      id: string,
      patch: Partial<CommandTask>,
      actorName?: string
    ): Promise<void> => {
      const oldTask = tasks.find((t) => t.id === id);
      if (!oldTask) return;

      const merged = { ...oldTask, ...patch };
      const err = validateTaskFields(merged);
      if (err) throw new Error(err);

      const actor = actorName || userName || 'System';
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

      await updateDoc(
        doc(db, TASKS_COLLECTION, id),
        stripUndefinedDeep(updates)
      );
    },
    [tasks, statusColumns, userName]
  );

  const moveTask = useCallback(
    async (id: string, status: string, actorName?: string): Promise<void> => {
      const oldTask = tasks.find((t) => t.id === id);
      if (!oldTask || oldTask.status === status) return;

      const actor = actorName || userName || 'System';
      const from = statusLabel(oldTask.status, statusColumns);
      const to = statusLabel(status, statusColumns);

      const at = now();
      await updateDoc(
        doc(db, TASKS_COLLECTION, id),
        stripUndefinedDeep({
          status,
          completedAt: status === 'done' ? at : null,
          activity: [
            ...(oldTask.activity || []),
            buildActivity(`changed status from ${from} to ${to}`, actor),
          ],
          statusHistory: [...(oldTask.statusHistory || []), { status, at }],
        })
      );
    },
    [tasks, statusColumns, userName]
  );

  const deleteTask = useCallback(async (id: string): Promise<void> => {
    await deleteDoc(doc(db, TASKS_COLLECTION, id));
  }, []);

  const addComment = useCallback(
    async (taskId: string, text: string, author: string): Promise<void> => {
      const oldTask = tasks.find((t) => t.id === taskId);
      if (!oldTask || !text.trim()) return;

      const comment: TaskComment = {
        id: uid(),
        author,
        text: text.trim(),
        at: now(),
      };

      await updateDoc(
        doc(db, TASKS_COLLECTION, taskId),
        stripUndefinedDeep({
          comments: [...(oldTask.comments || []), comment],
          activity: [
            ...(oldTask.activity || []),
            buildActivity('added a comment', author),
          ],
        })
      );
    },
    [tasks]
  );

  return {
    tasks,
    statusColumns,
    loading,
    addTask,
    updateTask,
    moveTask,
    deleteTask,
    addComment,
    validateTaskFields,
  };
}

/*
 * Recommended Firestore security rules (apply in Firebase console):
 *
 * match /tasks/{taskId} {
 *   allow read: if request.auth != null;
 *   allow create: if request.auth != null;
 *   allow update: if request.auth != null;
 *   allow delete: if request.auth != null
 *     && (get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin'
 *         || resource.data.createdBy == request.auth.token.email);
 * }
 */
