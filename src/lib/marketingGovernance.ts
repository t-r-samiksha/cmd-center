import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  collection,
  updateDoc,
} from '@/lib/fs';
import { db } from './firebase';
import { stripUndefinedDeep } from './firestoreSanitize';
import type { InitiativeEntityKind } from './initiativeEntity';
import { INITIATIVE_ENTITY_CONFIG } from './initiativeEntity';
import { calendarToday } from './taskDashboard';

export const GOVERNANCE_SETTINGS_DOC_ID = 'marketing_governance';
export const GOVERNANCE_REQUESTS_COLLECTION = 'marketing_governance_requests';

export type GovernanceStatus = 'approved' | 'pending_approval' | 'rejected';
export type GovernanceRequestType = 'creation' | 'late_completion' | 'deadline_change';
export type GovernanceRequestStatus = 'pending' | 'approved' | 'rejected';

export interface InitiativeTypeApplyTo {
  event: boolean;
  program: boolean;
  campaign: boolean;
  sales: boolean;
}

export interface MarketingGovernanceSettings {
  masterEnabled: boolean;
  creationLeadTime: {
    enabled: boolean;
    minDaysBeforeEvent: number;
    applyTo: InitiativeTypeApplyTo;
  };
  stageDeadlines: {
    enabled: boolean;
    allowMarketingToEdit: boolean;
    applyTo: InitiativeTypeApplyTo;
    offsets: Record<InitiativeEntityKind, Record<string, number>>;
  };
  lateCompletion: {
    enabled: boolean;
    applyTo: InitiativeTypeApplyTo;
  };
  updatedAt?: string;
  updatedBy?: string;
}

export interface GovernanceAuditEntry {
  id: string;
  changedAt: string;
  changedBy: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  summary: string;
}

export interface GovernanceRequest {
  id?: string;
  type: GovernanceRequestType;
  status: GovernanceRequestStatus;
  initiativeKind: InitiativeEntityKind;
  initiativeId: string;
  requestedBy: string;
  requestedAt: string;
  reason?: string;
  metadata?: {
    eventDate?: string;
    daysGap?: number;
    stageId?: string;
    taskId?: string;
    proposedDeadline?: string;
    proposedStatus?: string;
    initiativeName?: string;
  };
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
}

const DEFAULT_APPLY_TO: InitiativeTypeApplyTo = {
  event: true,
  program: true,
  campaign: true,
  sales: false,
};

function defaultOffsetsForStages(stageIds: string[]): Record<string, number> {
  const defaults = [21, 14, 10, 7, 3, 1];
  const result: Record<string, number> = {};
  stageIds.forEach((id, i) => {
    result[id] = defaults[i] ?? Math.max(1, defaults[defaults.length - 1] - (i - defaults.length + 1));
  });
  return result;
}

export const DEFAULT_STAGE_OFFSETS: Record<InitiativeEntityKind, Record<string, number>> = {
  event: defaultOffsetsForStages(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']),
  program: defaultOffsetsForStages(['p1', 'p2', 'p3']),
  campaign: defaultOffsetsForStages(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']),
  sales: defaultOffsetsForStages(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']),
};

export const DEFAULT_MARKETING_GOVERNANCE_SETTINGS: MarketingGovernanceSettings = {
  masterEnabled: false,
  creationLeadTime: {
    enabled: false,
    minDaysBeforeEvent: 7,
    applyTo: { ...DEFAULT_APPLY_TO },
  },
  stageDeadlines: {
    enabled: false,
    allowMarketingToEdit: false,
    applyTo: { ...DEFAULT_APPLY_TO },
    offsets: {
      event: { ...DEFAULT_STAGE_OFFSETS.event },
      program: { ...DEFAULT_STAGE_OFFSETS.program },
      campaign: { ...DEFAULT_STAGE_OFFSETS.campaign },
      sales: { ...DEFAULT_STAGE_OFFSETS.sales },
    },
  },
  lateCompletion: {
    enabled: false,
    applyTo: { ...DEFAULT_APPLY_TO },
  },
};

export function isAnyGovernanceRuleEnabled(
  settings: MarketingGovernanceSettings
): boolean {
  return (
    settings.creationLeadTime.enabled ||
    settings.stageDeadlines.enabled ||
    settings.lateCompletion.enabled
  );
}

export function withSyncedMasterFlag(
  settings: MarketingGovernanceSettings
): MarketingGovernanceSettings {
  return {
    ...settings,
    masterEnabled: isAnyGovernanceRuleEnabled(settings),
  };
}

/** Compare saved vs draft settings without metadata / normalization drift. */
export function serializeGovernanceSettingsForCompare(
  settings: MarketingGovernanceSettings
): string {
  const normalized = normalizeMarketingGovernanceSettings(settings);
  return JSON.stringify({
    masterEnabled: normalized.masterEnabled,
    creationLeadTime: normalized.creationLeadTime,
    stageDeadlines: normalized.stageDeadlines,
    lateCompletion: normalized.lateCompletion,
  });
}

export function governanceSettingsEqual(
  a: MarketingGovernanceSettings,
  b: MarketingGovernanceSettings
): boolean {
  return serializeGovernanceSettingsForCompare(a) === serializeGovernanceSettingsForCompare(b);
}

function mergeApplyTo(partial?: Partial<InitiativeTypeApplyTo>): InitiativeTypeApplyTo {
  return { ...DEFAULT_APPLY_TO, ...partial };
}

function mergeOffsets(
  partial?: Partial<Record<InitiativeEntityKind, Record<string, number>>>
): Record<InitiativeEntityKind, Record<string, number>> {
  const kinds: InitiativeEntityKind[] = ['event', 'program', 'campaign', 'sales'];
  const result = {} as Record<InitiativeEntityKind, Record<string, number>>;
  for (const kind of kinds) {
    result[kind] = {
      ...DEFAULT_STAGE_OFFSETS[kind],
      ...(partial?.[kind] || {}),
    };
  }
  return result;
}

export function normalizeMarketingGovernanceSettings(
  partial?: Partial<MarketingGovernanceSettings> | null
): MarketingGovernanceSettings {
  if (!partial) return { ...DEFAULT_MARKETING_GOVERNANCE_SETTINGS };
  return {
    masterEnabled: partial.masterEnabled ?? DEFAULT_MARKETING_GOVERNANCE_SETTINGS.masterEnabled,
    creationLeadTime: {
      enabled:
        partial.creationLeadTime?.enabled ??
        DEFAULT_MARKETING_GOVERNANCE_SETTINGS.creationLeadTime.enabled,
      minDaysBeforeEvent:
        partial.creationLeadTime?.minDaysBeforeEvent ??
        DEFAULT_MARKETING_GOVERNANCE_SETTINGS.creationLeadTime.minDaysBeforeEvent,
      applyTo: mergeApplyTo(partial.creationLeadTime?.applyTo),
    },
    stageDeadlines: {
      enabled:
        partial.stageDeadlines?.enabled ??
        DEFAULT_MARKETING_GOVERNANCE_SETTINGS.stageDeadlines.enabled,
      allowMarketingToEdit:
        partial.stageDeadlines?.allowMarketingToEdit ??
        DEFAULT_MARKETING_GOVERNANCE_SETTINGS.stageDeadlines.allowMarketingToEdit,
      applyTo: mergeApplyTo(partial.stageDeadlines?.applyTo),
      offsets: mergeOffsets(partial.stageDeadlines?.offsets),
    },
    lateCompletion: {
      enabled:
        partial.lateCompletion?.enabled ??
        DEFAULT_MARKETING_GOVERNANCE_SETTINGS.lateCompletion.enabled,
      applyTo: mergeApplyTo(partial.lateCompletion?.applyTo),
    },
    updatedAt: partial.updatedAt,
    updatedBy: partial.updatedBy,
  };
}

/** Calendar days from start (inclusive) to end (exclusive-style diff). */
export function daysBetween(startYmd: string, endYmd: string): number {
  const start = new Date(`${startYmd.slice(0, 10)}T12:00:00`);
  const end = new Date(`${endYmd.slice(0, 10)}T12:00:00`);
  const ms = end.getTime() - start.getTime();
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

export function subtractDaysFromYmd(eventDate: string, daysBefore: number): string {
  return applyEventDateOffset(eventDate, daysBefore);
}

/** Positive offset = days before event; negative = days after (e.g. post-marketing). */
export function applyEventDateOffset(eventDate: string, offsetDays: number): string {
  const d = new Date(`${eventDate.slice(0, 10)}T12:00:00`);
  d.setDate(d.getDate() - offsetDays);
  return d.toISOString().slice(0, 10);
}

export function computeStageDeadlines(
  eventDate: string,
  offsets: Record<string, number>
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [stageId, offsetDays] of Object.entries(offsets)) {
    if (typeof offsetDays === 'number' && eventDate) {
      result[stageId] = applyEventDateOffset(eventDate, offsetDays);
    }
  }
  return result;
}

export function isGovernanceActiveForKind(
  settings: MarketingGovernanceSettings,
  kind: InitiativeEntityKind
): boolean {
  return (
    (settings.creationLeadTime.enabled && settings.creationLeadTime.applyTo[kind]) ||
    (settings.stageDeadlines.enabled && settings.stageDeadlines.applyTo[kind]) ||
    (settings.lateCompletion.enabled && settings.lateCompletion.applyTo[kind])
  );
}

export function needsCreationApproval(
  settings: MarketingGovernanceSettings,
  kind: InitiativeEntityKind,
  eventDate: string,
  today: string = calendarToday()
): boolean {
  if (!settings.creationLeadTime.enabled) return false;
  if (!settings.creationLeadTime.applyTo[kind]) return false;
  const gap = daysBetween(today, eventDate);
  return gap < settings.creationLeadTime.minDaysBeforeEvent;
}

export function shouldAutoComputeStageDeadlines(
  settings: MarketingGovernanceSettings,
  kind: InitiativeEntityKind
): boolean {
  return settings.stageDeadlines.enabled && settings.stageDeadlines.applyTo[kind];
}

export function canMarketingEditDeadlines(
  settings: MarketingGovernanceSettings,
  kind: InitiativeEntityKind,
  isPrivileged: boolean
): boolean {
  if (isPrivileged) return true;
  if (!settings.stageDeadlines.enabled) return true;
  if (!settings.stageDeadlines.applyTo[kind]) return true;
  return settings.stageDeadlines.allowMarketingToEdit;
}

export function isLateCompletionEnforced(
  settings: MarketingGovernanceSettings,
  kind: InitiativeEntityKind
): boolean {
  return settings.lateCompletion.enabled && settings.lateCompletion.applyTo[kind];
}

export function isInitiativeGovernanceRejected(
  governanceStatus?: GovernanceStatus
): boolean {
  return governanceStatus === 'rejected';
}

export function isInitiativeGovernanceLocked(
  governanceStatus?: GovernanceStatus
): boolean {
  return (
    governanceStatus === 'pending_approval' || governanceStatus === 'rejected'
  );
}

export function isInitiativeGovernancePending(
  governanceStatus?: GovernanceStatus
): boolean {
  return governanceStatus === 'pending_approval';
}

/** Pending/rejected governance items stay visible even when month filter would hide them. */
export function matchesInitiativeMonthFilter(
  event: { date?: string; governanceStatus?: GovernanceStatus },
  monthFilter: string
): boolean {
  const isCurrentMonthView = monthFilter === new Date().toISOString().slice(0, 7);
  const eventDate = event.date || '';
  const matchesMonth =
    eventDate.startsWith(monthFilter) || (eventDate === '' && isCurrentMonthView);
  const governanceVisible =
    event.governanceStatus === 'pending_approval' ||
    event.governanceStatus === 'rejected';
  return matchesMonth || governanceVisible;
}

export async function getMarketingGovernanceSettings(): Promise<MarketingGovernanceSettings> {
  const ref = doc(db, 'settings', GOVERNANCE_SETTINGS_DOC_ID);
  const snap = await getDoc(ref);
  if (!snap.exists()) return { ...DEFAULT_MARKETING_GOVERNANCE_SETTINGS };
  return normalizeMarketingGovernanceSettings(
    snap.data() as Partial<MarketingGovernanceSettings>
  );
}

export async function saveMarketingGovernanceSettings(
  settings: MarketingGovernanceSettings,
  updatedBy: string,
  auditEntries: Omit<GovernanceAuditEntry, 'id' | 'changedAt' | 'changedBy'>[]
): Promise<void> {
  const payload: MarketingGovernanceSettings = {
    ...withSyncedMasterFlag(settings),
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  await setDoc(
    doc(db, 'settings', GOVERNANCE_SETTINGS_DOC_ID),
    stripUndefinedDeep(payload)
  );
  if (auditEntries.length > 0) {
    const auditCol = collection(db, 'settings', GOVERNANCE_SETTINGS_DOC_ID, 'audit_log');
    const now = new Date().toISOString();
    await Promise.all(
      auditEntries.map((entry) =>
        addDoc(auditCol, {
          ...entry,
          changedAt: now,
          changedBy: updatedBy,
        })
      )
    );
  }
}

export async function createGovernanceRequest(
  request: Omit<GovernanceRequest, 'id' | 'status' | 'requestedAt'> & {
    status?: GovernanceRequestStatus;
    requestedAt?: string;
  }
): Promise<string> {
  const ref = await addDoc(
    collection(db, GOVERNANCE_REQUESTS_COLLECTION),
    stripUndefinedDeep({
      ...request,
      status: request.status ?? 'pending',
      requestedAt: request.requestedAt ?? new Date().toISOString(),
    })
  );
  return ref.id;
}

export async function resolveGovernanceRequest(
  requestId: string,
  status: 'approved' | 'rejected',
  resolvedBy: string,
  resolutionNote?: string
): Promise<void> {
  await updateDoc(doc(db, GOVERNANCE_REQUESTS_COLLECTION, requestId), {
    status,
    resolvedBy,
    resolvedAt: new Date().toISOString(),
    ...(resolutionNote ? { resolutionNote } : {}),
  });
}

export function getInitiativeCollection(kind: InitiativeEntityKind): string {
  return INITIATIVE_ENTITY_CONFIG[kind].collection;
}

export async function updateInitiativeGovernanceStatus(
  kind: InitiativeEntityKind,
  initiativeId: string,
  status: GovernanceStatus,
  extra?: Record<string, unknown>
): Promise<void> {
  const collectionName = getInitiativeCollection(kind);
  await updateDoc(doc(db, collectionName, initiativeId), stripUndefinedDeep({
    governanceStatus: status,
    ...(status === 'approved'
      ? {
          governanceResolvedAt: new Date().toISOString(),
          governanceRejectionNote: '',
        }
      : status === 'pending_approval'
        ? { governanceRequestedAt: new Date().toISOString() }
        : status === 'rejected'
          ? { governanceRejectedAt: new Date().toISOString() }
          : {}),
    ...extra,
  }));
}

export function isStageOverdue(
  stageId: string,
  stageDeadlines: Record<string, string> | undefined,
  today: string = calendarToday()
): boolean {
  const deadline = stageDeadlines?.[stageId]?.trim();
  if (!deadline) return false;
  return deadline.slice(0, 10) < today;
}

export function diffSettingsForAudit(
  prev: MarketingGovernanceSettings,
  next: MarketingGovernanceSettings
): Omit<GovernanceAuditEntry, 'id' | 'changedAt' | 'changedBy'>[] {
  const entries: Omit<GovernanceAuditEntry, 'id' | 'changedAt' | 'changedBy'>[] = [];
  const push = (field: string, oldValue: unknown, newValue: unknown, summary: string) => {
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
      entries.push({ field, oldValue, newValue, summary });
    }
  };

  push('masterEnabled', prev.masterEnabled, next.masterEnabled, 'Master governance toggle');
  push(
    'creationLeadTime',
    prev.creationLeadTime,
    next.creationLeadTime,
    'Creation lead time settings'
  );
  push('stageDeadlines', prev.stageDeadlines, next.stageDeadlines, 'Stage deadline settings');
  push('lateCompletion', prev.lateCompletion, next.lateCompletion, 'Late completion settings');

  return entries;
}
