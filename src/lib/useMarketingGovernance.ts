'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  limit,
} from '@/lib/fs';
import { db } from './firebase';
import {
  GOVERNANCE_SETTINGS_DOC_ID,
  GOVERNANCE_REQUESTS_COLLECTION,
  normalizeMarketingGovernanceSettings,
  type MarketingGovernanceSettings,
  type GovernanceAuditEntry,
  type GovernanceRequest,
  DEFAULT_MARKETING_GOVERNANCE_SETTINGS,
} from './marketingGovernance';

export function useMarketingGovernance() {
  const [settings, setSettings] = useState<MarketingGovernanceSettings>(
    DEFAULT_MARKETING_GOVERNANCE_SETTINGS
  );
  const [auditLog, setAuditLog] = useState<GovernanceAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const settingsRef = doc(db, 'settings', GOVERNANCE_SETTINGS_DOC_ID);
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap: any) => {
        if (snap.exists()) {
          setSettings(
            normalizeMarketingGovernanceSettings(
              snap.data() as Partial<MarketingGovernanceSettings>
            )
          );
        } else {
          setSettings({ ...DEFAULT_MARKETING_GOVERNANCE_SETTINGS });
        }
        setLoading(false);
      },
      () => setLoading(false)
    );

    const auditQ = query(
      collection(db, 'settings', GOVERNANCE_SETTINGS_DOC_ID, 'audit_log'),
      orderBy('changedAt', 'desc'),
      limit(50)
    );
    const unsubAudit = onSnapshot(auditQ, (snap: any) => {
      setAuditLog(
        snap.docs.map((d: any) => ({
          id: d.id,
          ...(d.data() as Omit<GovernanceAuditEntry, 'id'>),
        }))
      );
    });

    return () => {
      unsubSettings();
      unsubAudit();
    };
  }, []);

  return { settings, auditLog, loading };
}

export function useGovernanceRequests() {
  const [requests, setRequests] = useState<GovernanceRequest[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(
      collection(db, GOVERNANCE_REQUESTS_COLLECTION),
      orderBy('requestedAt', 'desc')
    );

    const unsub = onSnapshot(
      q,
      (snap: any) => {
        setRequests(
          snap.docs.map((d: any) => ({
            id: d.id,
            ...(d.data() as Omit<GovernanceRequest, 'id'>),
          }))
        );
        setLoading(false);
      },
      (err: any) => {
        console.error('Governance requests listener error:', err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, []);

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return { requests, pendingCount, loading };
}
