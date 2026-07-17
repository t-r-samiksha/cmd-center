'use client';

import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from '@/lib/fs';
import { db } from '@/lib/firebase';
import {
  BurningProblem,
  MonthlyBurningRecord,
  monthlyBurningDocId,
  normalizeBurningProblems,
} from '@/lib/monthlyBurning';

const EMPTY: MonthlyBurningRecord = {
  month: '',
  problems: [],
};

export function useMonthlyBurning(month: string) {
  const [record, setRecord] = useState<MonthlyBurningRecord>({ ...EMPTY, month });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!month) {
      setRecord({ ...EMPTY, month });
      setLoading(false);
      return;
    }

    setLoading(true);
    const ref = doc(db, 'monthly_burning', monthlyBurningDocId(month));
    const unsub = onSnapshot(
      ref,
      (snap: any) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<MonthlyBurningRecord>;
          setRecord({
            month,
            problems: normalizeBurningProblems(data),
            updatedAt: data.updatedAt,
            updatedBy: data.updatedBy,
          });
        } else {
          setRecord({ ...EMPTY, month });
        }
        setLoading(false);
      },
      () => {
        setRecord({ ...EMPTY, month });
        setLoading(false);
      }
    );
    return () => unsub();
  }, [month]);

  const save = useCallback(
    async (problems: BurningProblem[], updatedBy?: string) => {
      if (!month) return;
      setSaving(true);
      const ref = doc(db, 'monthly_burning', monthlyBurningDocId(month));
      const cleaned = problems.map((p, i) => ({
        id: p.id || `problem-${i}`,
        title: (p.title || `Problem ${i + 1}`).trim(),
        description: p.description.trim(),
        challenge: (p.challenge || '').trim(),
        reward: (p.reward || '').trim(),
      }));
      await setDoc(
        ref,
        {
          month,
          problems: cleaned,
          content: '',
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
