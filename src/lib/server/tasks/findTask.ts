import { db } from '@/lib/server/firebase-admin';
import type { CommandTask } from '@/lib/server/tasks/types';

const TASKS_COLLECTION = 'tasks';
/** How many recent tasks to scan for a fuzzy title match. */
const SEARCH_BATCH_SIZE = 50;

/**
 * Resolves a task by Firestore doc ID first; if that misses, falls back to a
 * case-insensitive title keyword search over the most recent tasks.
 * Returns a single task on an exact/unique match, an array when the title
 * search is ambiguous, or null when nothing matches.
 */
export async function findTaskByIdentifier(
  identifier: string
): Promise<CommandTask | CommandTask[] | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;

  const directSnap = await db.collection(TASKS_COLLECTION).doc(trimmed).get();
  if (directSnap.exists) {
    return { id: directSnap.id, ...directSnap.data() } as CommandTask;
  }

  const recentSnap = await db
    .collection(TASKS_COLLECTION)
    .orderBy('createdAt', 'desc')
    .limit(SEARCH_BATCH_SIZE)
    .get();

  const needle = trimmed.toLowerCase();
  const matches = recentSnap.docs
    .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }) as CommandTask)
    .filter((task) => task.title?.toLowerCase().includes(needle));

  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];
  return matches;
}
