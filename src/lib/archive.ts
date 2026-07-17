import { db } from './firebase';
import { collection, addDoc, doc, deleteDoc, serverTimestamp } from '@/lib/fs';

export const archiveAndDelete = async (collectionName: string, id: string, data: any) => {
  try {
    // 1. Save to deleted_items collection
    await addDoc(collection(db, 'deleted_items'), {
      originalCollection: collectionName,
      originalId: id,
      data: data,
      deletedAt: serverTimestamp(),
    });

    // 2. Delete from original collection
    await deleteDoc(doc(db, collectionName, id));
    
    return true;
  } catch (e) {
    console.error("Archive failed:", e);
    throw e;
  }
};
