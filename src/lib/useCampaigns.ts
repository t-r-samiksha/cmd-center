import { useState, useEffect } from 'react';
import { collection, query, orderBy, addDoc, updateDoc, doc } from '@/lib/fs';
import { db } from './firebase';
import { stripUndefinedDeep } from './firestoreSanitize';
import { subscribeToSharedQuery, FIRESTORE_SHARED_KEYS } from './firestoreSubscribe';

export const useCampaigns = () => {
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return subscribeToSharedQuery<any>(
      FIRESTORE_SHARED_KEYS.campaigns,
      () => query(collection(db, 'campaigns'), orderBy('createdAt', 'desc')),
      (items) => {
        setCampaigns(items);
        setLoading(false);
      },
      (error) => {
        console.error('Firebase error (campaigns):', error);
        setLoading(false);
      }
    );
  }, []);

  const addCampaign = async (campaign: any) => {
    try {
      const ref = await addDoc(
        collection(db, 'campaigns'),
        stripUndefinedDeep({
          ...campaign,
          phase: campaign.phase || 'p1',
          createdAt: new Date().toISOString(),
        })
      );
      return ref.id;
    } catch (e) {
      console.error('Error adding campaign:', e);
      return null;
    }
  };

  const updateCampaign = async (id: string, updates: any) => {
    try {
      const campaignRef = doc(db, 'campaigns', id);
      await updateDoc(campaignRef, stripUndefinedDeep(updates));
    } catch (e) {
      console.error('Error updating campaign:', e);
    }
  };

  const deleteCampaign = async (id: string, data: any) => {
    try {
      const { archiveAndDelete } = await import('./archive');
      await archiveAndDelete('campaigns', id, data);
    } catch (e) {
      console.error('Error deleting campaign:', e);
    }
  };

  return { campaigns, loading, addCampaign, updateCampaign, deleteCampaign };
};
