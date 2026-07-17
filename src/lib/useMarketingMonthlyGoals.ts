'use client';

import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, setDoc } from '@/lib/fs';
import { db } from '@/lib/firebase';
import {
  LEGACY_MARKETING_REMINDERS_DOC,
  type MarketingMonthlyGoalsRecord,
  marketingMonthlyGoalsDocId,
} from '@/lib/marketingMonthlyGoals';

const EMPTY = (month: string): MarketingMonthlyGoalsRecord => ({
  month,
  items: [],
});

export function useMarketingMonthlyGoals(month: string) {
  const [record, setRecord] = useState<MarketingMonthlyGoalsRecord>(EMPTY(month));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!month) {
      setRecord(EMPTY(month));
      setLoading(false);
      return;
    }

    const ref = doc(db, 'marketing_monthly_goals', marketingMonthlyGoalsDocId(month));
    const unsub = onSnapshot(
      ref,
      async (snap: any) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<MarketingMonthlyGoalsRecord>;
          setRecord({
            month,
            items: Array.isArray(data.items) ? data.items.slice(0, 5) : [],
            updatedAt: data.updatedAt,
            updatedBy: data.updatedBy,
          });
          setLoading(false);
          return;
        }

        const currentMonth = new Date().toISOString().slice(0, 7);
        if (month === currentMonth) {
          try {
            const legacySnap = await getDoc(
              doc(db, 'settings', LEGACY_MARKETING_REMINDERS_DOC)
            );
            if (legacySnap.exists()) {
              const legacy = legacySnap.data() as { items?: string[] };
              const items = Array.isArray(legacy.items)
                ? legacy.items.filter((s) => s.trim()).slice(0, 5)
                : [];
              if (items.length > 0) {
                setRecord({ month, items });
                setLoading(false);
                return;
              }
            }
          } catch {
            /* ignore legacy read errors */
          }
        }

        setRecord(EMPTY(month));
        setLoading(false);
      },
      () => {
        setRecord(EMPTY(month));
        setLoading(false);
      }
    );
    return () => unsub();
  }, [month]);

  const save = useCallback(
    async (items: string[], updatedBy?: string) => {
      if (!month) return;
      setSaving(true);
      const ref = doc(db, 'marketing_monthly_goals', marketingMonthlyGoalsDocId(month));
      await setDoc(
        ref,
        {
          month,
          items: items.filter((s) => s.trim()).slice(0, 5),
          updatedAt: new Date().toISOString(),
          ...(updatedBy ? { updatedBy } : {}),
        },
        { merge: true }
      );
      setSaving(false);
    },
    [month]
  );

  return { record, loading, saving, save };
}
