'use client';

import { useEffect, useState } from 'react';
import { doc } from '@/lib/fs';
import { db } from '@/lib/firebase';
import {
  FIRESTORE_SHARED_KEYS,
  subscribeToSharedDoc,
} from '@/lib/firestoreSubscribe';
import {
  DEFAULT_INITIATIVE_FORM_FIELDS,
  ensureInitiativeArsFields,
  normalizeFormFields,
  type FormConfigField,
} from '@/lib/eventFormConfig';

function ensureArsFields(loaded: FormConfigField[]): FormConfigField[] {
  return ensureInitiativeArsFields(loaded);
}

export function useInitiativeFormConfig() {
  const [formFields, setFormFields] = useState<FormConfigField[]>(DEFAULT_INITIATIVE_FORM_FIELDS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return subscribeToSharedDoc<{ formFields?: unknown } | null>(
      FIRESTORE_SHARED_KEYS.initiativeFormConfig,
      () => doc(db, 'settings', 'initiative_form_config'),
      (data) => {
        if (data?.formFields) {
          const loaded = ensureArsFields(normalizeFormFields(data.formFields));
          setFormFields(loaded);
        } else {
          setFormFields(DEFAULT_INITIATIVE_FORM_FIELDS);
        }
        setLoading(false);
      },
      (err) => {
        console.error('Failed to load initiative form config', err);
        setLoading(false);
      }
    );
  }, []);

  return { formFields, loading };
}
