import { useState, useEffect } from 'react';
import { collection, query, orderBy, addDoc, updateDoc, doc } from '@/lib/fs';
import { db } from './firebase';
import { stripUndefinedDeep } from './firestoreSanitize';
import { subscribeToSharedQuery, FIRESTORE_SHARED_KEYS } from './firestoreSubscribe';

export const useSales = () => {
  const [sales, setSales] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return subscribeToSharedQuery<any>(
      FIRESTORE_SHARED_KEYS.sales,
      () => query(collection(db, 'sales'), orderBy('createdAt', 'desc')),
      (items) => {
        setSales(items);
        setLoading(false);
      },
      (error) => {
        console.error('Firebase error (sales):', error);
        setLoading(false);
      }
    );
  }, []);

  const addSale = async (sale: any) => {
    try {
      const ref = await addDoc(
        collection(db, 'sales'),
        stripUndefinedDeep({
          ...sale,
          phase: sale.phase || 'p1',
          createdAt: new Date().toISOString(),
        })
      );
      return ref.id;
    } catch (e) {
      console.error('Error adding sales campaign:', e);
      return null;
    }
  };

  const updateSale = async (id: string, updates: any) => {
    try {
      const saleRef = doc(db, 'sales', id);
      await updateDoc(saleRef, stripUndefinedDeep(updates));
    } catch (e) {
      console.error('Error updating sales campaign:', e);
    }
  };

  const deleteSale = async (id: string, data: any) => {
    try {
      const { archiveAndDelete } = await import('./archive');
      await archiveAndDelete('sales', id, data);
    } catch (e) {
      console.error('Error deleting sales campaign:', e);
    }
  };

  return { sales, loading, addSale, updateSale, deleteSale };
};
