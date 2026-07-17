import { doc, getDoc, updateDoc } from '@/lib/fs';
import { db } from '@/lib/firebase';
import { stripUndefinedDeep } from '@/lib/firestoreSanitize';
import type { EventLuma } from '@/types/eventReview';

export async function mergeEventLuma(
  eventId: string,
  collectionName: 'events' | 'programs' = 'events',
  patch: Partial<EventLuma>
): Promise<EventLuma> {
  const ref = doc(db, collectionName, eventId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Event not found');

  const existing = (snap.data().luma || {}) as EventLuma;
  const merged: EventLuma = { ...existing, ...patch };
  await updateDoc(ref, stripUndefinedDeep({ luma: merged }));
  return merged;
}
