'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc } from '@/lib/fs';
import { db } from '@/lib/firebase';
import { getInitiativeConfig, type InitiativeEntityKind } from './initiativeEntity';
import {
  categoriesForStep,
  DEFAULT_TASK_CATEGORIES,
  LEGACY_TASK_CATEGORY_SETTINGS_DOC,
  normalizeTaskCategories,
  normalizeStagesWithCategories,
  type TaskCategoryDefinition,
} from './taskCategories';

/** Task categories for one pipeline step (Event → Step → Category → Tasks). */
export function useStepTaskCategories(
  entityKind: InitiativeEntityKind,
  stepId: string | number | null | undefined
) {
  const [categories, setCategories] = useState<TaskCategoryDefinition[]>(
    DEFAULT_TASK_CATEGORIES
  );
  const [loading, setLoading] = useState(true);
  const stepKey = stepId != null ? String(stepId) : '';

  useEffect(() => {
    if (!stepKey) {
      setCategories([...DEFAULT_TASK_CATEGORIES]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const config = getInitiativeConfig(entityKind);
    const stagesDoc = config.stagesSettingsDoc;
    const legacyDoc = LEGACY_TASK_CATEGORY_SETTINGS_DOC[entityKind];

    (async () => {
      try {
        const [stagesSnap, legacySnap] = await Promise.all([
          getDoc(doc(db, 'settings', stagesDoc)),
          getDoc(doc(db, 'settings', legacyDoc)),
        ]);
        if (cancelled) return;

        const legacyGlobal = legacySnap.exists()
          ? normalizeTaskCategories(legacySnap.data().categories)
          : undefined;

        let stageCategories = DEFAULT_TASK_CATEGORIES;
        if (stagesSnap.exists()) {
          const rawStages = stagesSnap.data().stages || [];
          const stages = normalizeStagesWithCategories(rawStages, legacyGlobal);
          const match = stages.find((s) => String(s.id) === stepKey);
          stageCategories = categoriesForStep(match);
        } else if (legacyGlobal?.length) {
          stageCategories = legacyGlobal;
        }

        setCategories(stageCategories);
      } catch (e) {
        console.error('Failed to load step task categories', e);
        if (!cancelled) setCategories([...DEFAULT_TASK_CATEGORIES]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [entityKind, stepKey]);

  return { categories, loading };
}

/** @deprecated Use useStepTaskCategories(entityKind, stepId) */
export function useTaskCategories(entityKind: InitiativeEntityKind) {
  return useStepTaskCategories(entityKind, 'p1');
}
