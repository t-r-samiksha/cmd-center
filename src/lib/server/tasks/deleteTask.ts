import { db } from '@/lib/server/firebase-admin';

const TASKS_COLLECTION = 'tasks';

/** Mirrors `deleteTask` in src/lib/useTasks.ts — hard delete, no soft-delete/audit trail. */
export async function deleteTask(taskId: string, deletedBy?: string): Promise<boolean> {
  void deletedBy;

  const taskRef = db.collection(TASKS_COLLECTION).doc(taskId);
  const snap = await taskRef.get();
  if (!snap.exists) return false;

  await taskRef.delete();
  return true;
}
