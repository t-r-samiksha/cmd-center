import { useState, useEffect } from 'react';
import { collection, query, orderBy, addDoc, updateDoc, doc } from '@/lib/fs';
import { db } from './firebase';
import { stripUndefinedDeep } from './firestoreSanitize';
import { subscribeToSharedQuery, FIRESTORE_SHARED_KEYS } from './firestoreSubscribe';

export const usePrograms = () => {
  const [programs, setPrograms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return subscribeToSharedQuery<any>(
      FIRESTORE_SHARED_KEYS.programs,
      () => query(collection(db, 'programs'), orderBy('createdAt', 'desc')),
      (items) => {
        setPrograms(items);
        setLoading(false);
      },
      (error) => {
        console.error('Firebase error (programs):', error);
        setLoading(false);
      }
    );
  }, []);

  const addProgram = async (program: any) => {
    try {
      const ref = await addDoc(
        collection(db, 'programs'),
        stripUndefinedDeep({
          ...program,
          phase: program.phase || 'p1',
          createdAt: new Date().toISOString(),
        })
      );
      return ref.id;
    } catch (e) {
      console.error("Error adding program:", e);
      return null;
    }
  };

  const updateProgram = async (id: string, updates: any) => {
    try {
      const programRef = doc(db, 'programs', id);
      await updateDoc(programRef, stripUndefinedDeep(updates));
    } catch (e) {
      console.error("Error updating program:", e);
    }
  };

  const deleteProgram = async (id: string, data: any) => {
    try {
      const { archiveAndDelete } = await import('./archive');
      await archiveAndDelete('programs', id, data);
    } catch (e) {
      console.error("Error deleting program:", e);
    }
  };

  return { programs, loading, addProgram, updateProgram, deleteProgram };
};
