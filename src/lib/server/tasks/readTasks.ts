import type { DocumentData, Query } from 'firebase-admin/firestore';
import { db } from '@/lib/server/firebase-admin';
import type { CommandTask } from '@/lib/server/tasks/types';

const TASKS_COLLECTION = 'tasks';
/** Cap on how many docs we pull from Firestore before applying in-memory post-filters. */
const QUERY_BATCH_CAP = 500;

export interface ReadTasksFilters {
  assignee?: string;
  status?: string;
  department?: string;
  priority?: string;
  /** ISO date (YYYY-MM-DD); keeps tasks due strictly before this date. */
  dueBefore?: string;
  /** ISO date (YYYY-MM-DD); keeps tasks due strictly after this date. */
  dueAfter?: string;
  /** Case-insensitive substring match against title. */
  searchText?: string;
  limit?: number;
}

/**
 * Reads tasks with the given filters. Firestore can't combine a range filter
 * (dueBefore/dueAfter) or a text search with the other equality/array-contains
 * filters in one query, so those are applied as post-query filters in memory.
 */
export async function readTasks(filters: ReadTasksFilters = {}): Promise<CommandTask[]> {
  const {
    assignee,
    status,
    department,
    priority,
    dueBefore,
    dueAfter,
    searchText,
    limit = 10,
  } = filters;

  let query: Query<DocumentData> = db.collection(TASKS_COLLECTION);

  if (assignee) {
    query = query.where('assignees', 'array-contains', assignee);
  }
  if (status) {
    query = query.where('status', '==', status);
  }
  if (department) {
    query = query.where('department', '==', department);
  }
  if (priority) {
    query = query.where('priority', '==', priority);
  }

  const needsPostFilter = Boolean(dueBefore || dueAfter || searchText);
  const fetchSize = needsPostFilter ? QUERY_BATCH_CAP : Math.max(limit, 1);

  query = query.orderBy('createdAt', 'desc').limit(fetchSize);

  const snapshot = await query.get();
  let tasks = snapshot.docs.map(
    (docSnap) => ({ id: docSnap.id, ...docSnap.data() }) as CommandTask
  );

  if (dueBefore) {
    tasks = tasks.filter((task) => !!task.dueDate && task.dueDate < dueBefore);
  }
  if (dueAfter) {
    tasks = tasks.filter((task) => !!task.dueDate && task.dueDate > dueAfter);
  }
  if (searchText) {
    const needle = searchText.toLowerCase();
    tasks = tasks.filter((task) => task.title?.toLowerCase().includes(needle));
  }

  return tasks.slice(0, limit);
}
