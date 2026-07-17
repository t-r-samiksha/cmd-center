import { useState, useEffect } from 'react';
import { collection, query, orderBy, addDoc, updateDoc, doc } from '@/lib/fs';
import { db } from './firebase';
import type { EventLuma, EventReview } from '@/types/eventReview';
import { stripUndefinedDeep } from './firestoreSanitize';
import { subscribeToSharedQuery, FIRESTORE_SHARED_KEYS } from './firestoreSubscribe';

export const useEvents = () => {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return subscribeToSharedQuery<any>(
      FIRESTORE_SHARED_KEYS.events,
      () => query(collection(db, 'events'), orderBy('date', 'asc')),
      (items) => {
        setEvents(items);
        setLoading(false);
      },
      (error) => {
        console.error('Firebase error:', error);
        setLoading(false);
      }
    );
  }, []);

  const addEvent = async (event: any) => {
    try {
      const ref = await addDoc(collection(db, 'events'), stripUndefinedDeep({
        ...event,
        phase: event.phase || 'p1',
        createdAt: new Date().toISOString()
      }));
      return ref.id;
    } catch (e) {
      console.error("Error adding event:", e);
      return null;
    }
  };

  const updateEvent = async (id: string, updates: any) => {
    try {
      const eventRef = doc(db, 'events', id);
      await updateDoc(eventRef, stripUndefinedDeep(updates));
    } catch (e) {
      console.error("Error updating event:", e);
    }
  };

  const deleteEvent = async (id: string, data: any) => {
    try {
      const { archiveAndDelete } = await import('./archive');
      await archiveAndDelete('events', id, data);
    } catch (e) {
      console.error("Error deleting event:", e);
    }
  };

  const patchEventReview = async (id: string, review: EventReview) => {
    await updateEvent(id, { review });
  };

  const patchEventLuma = async (id: string, luma: EventLuma, lumaEventId?: string) => {
    const updates: Record<string, unknown> = { luma };
    if (lumaEventId) updates.lumaEventId = lumaEventId;
    await updateEvent(id, updates);
  };

  return { events, loading, addEvent, updateEvent, deleteEvent, patchEventReview, patchEventLuma };
};
