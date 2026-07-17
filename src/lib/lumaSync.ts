import { collection, doc, getDoc, getDocs, updateDoc } from '@/lib/fs';
import { db } from '@/lib/firebase';
import { stripUndefinedDeep } from '@/lib/firestoreSanitize';
import { itemsInMonth } from '@/lib/commandAggregations';
import {
  fetchLumaEvent,
  fetchLumaGuestAnalytics,
  findLumaEventByName,
  LumaApiError,
  LumaConfigError,
} from '@/lib/lumaClient';
import type { EventLuma } from '@/types/eventReview';

export type LumaSyncCollection = 'events' | 'programs';

export interface SyncLumaEntityInput {
  collectionName: LumaSyncCollection;
  eventId: string;
  lumaEventId?: string;
  eventName?: string;
}

export interface SyncLumaEntitySuccess {
  ok: true;
  lumaEventName: string;
  registeredCount: number;
  attendedCount: number;
  lastSyncedAt: string;
  statusBreakdown: Awaited<ReturnType<typeof fetchLumaGuestAnalytics>>['statusBreakdown'];
  utmBreakdown: Awaited<ReturnType<typeof fetchLumaGuestAnalytics>>['utmBreakdown'];
  recentGuests: Awaited<ReturnType<typeof fetchLumaGuestAnalytics>>['recentGuests'];
  approvedCount: number;
  pendingApprovalCount: number;
  waitlistCount: number;
  eventMeta: {
    id: string;
    name: string;
    startAt?: string;
    endAt?: string;
    url?: string;
    location?: string;
    timezone?: string;
  };
}

export interface SyncLumaEntityFailure {
  ok: false;
  error: string;
  status?: number;
}

export type SyncLumaEntityResult = SyncLumaEntitySuccess | SyncLumaEntityFailure;

function cronTimezone(): string {
  return process.env.CRON_TIMEZONE || 'Asia/Kolkata';
}

export function currentMonthInTimezone(tz: string = cronTimezone()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  if (!year || !month) {
    return new Date().toISOString().slice(0, 7);
  }
  return `${year}-${month}`;
}

export function isLumaCronEnabled(): boolean {
  const raw = process.env.LUMA_CRON_ENABLED?.trim().toLowerCase();
  if (!raw) return true;
  return raw !== 'false' && raw !== '0' && raw !== 'off';
}

async function recordSyncError(
  collectionName: LumaSyncCollection,
  eventId: string,
  message: string
): Promise<void> {
  try {
    await updateDoc(doc(db, collectionName, eventId), {
      luma: {
        syncError: message,
        lastSyncedAt: new Date().toISOString(),
      },
    });
  } catch {
    /* ignore */
  }
}

async function resolveLumaEventId(
  lumaEventId?: string,
  eventName?: string
): Promise<{ id: string } | { error: string; status: number }> {
  let resolved = lumaEventId?.trim();

  if (!resolved && eventName) {
    resolved = await findLumaEventByName(eventName);
    if (!resolved) {
      return {
        error: `No Luma event found matching the name: "${eventName}"`,
        status: 404,
      };
    }
  }

  if (!resolved) {
    return { error: 'lumaEventId or eventName is required to sync', status: 400 };
  }

  if (!resolved.startsWith('evt-')) {
    return {
      error:
        'Luma event IDs usually start with evt-. Copy the ID from your Luma event URL or admin.',
      status: 400,
    };
  }

  return { id: resolved };
}

export async function syncLumaEntity(
  input: SyncLumaEntityInput
): Promise<SyncLumaEntityResult> {
  const { collectionName, eventId } = input;

  try {
    const resolved = await resolveLumaEventId(input.lumaEventId, input.eventName);
    if ('error' in resolved) {
      return { ok: false, error: resolved.error, status: resolved.status };
    }

    const lumaEventId = resolved.id;
    const lumaEvent = await fetchLumaEvent(lumaEventId);
    const analytics = await fetchLumaGuestAnalytics(lumaEventId);
    const now = new Date().toISOString();

    const eventRef = doc(db, collectionName, eventId);
    const snap = await getDoc(eventRef);
    if (!snap.exists()) {
      return { ok: false, error: 'Event not found', status: 404 };
    }

    const existing = snap.data();
    const review = existing.review || {};
    const existingLuma = (existing.luma || {}) as EventLuma;

    await updateDoc(
      eventRef,
      stripUndefinedDeep({
        lumaEventId,
        lumaAudienceApproved: String(analytics.approvedCount || 0),
        lumaCheckedIn: String(analytics.attendedCount || 0),
        lumaTotalRegistration: String(analytics.registeredCount || 0),
        lumaPendingApproval: String(analytics.pendingApprovalCount || 0),
        lumaWaitingList: String(analytics.waitlistCount || 0),
        lumaUtmParameters:
          analytics.utmBreakdown && analytics.utmBreakdown.length > 0
            ? analytics.utmBreakdown
                .map((u) => `${u.label}: ${u.count} (${u.pct}%)`)
                .join('\n')
            : 'No UTM parameters recorded.',
        luma: {
          ...existingLuma,
          lumaEventId,
          registeredCount: analytics.registeredCount,
          totalRegistrationCount: analytics.totalRegistrationCount,
          attendedCount: analytics.attendedCount,
          approvedCount: analytics.approvedCount,
          pendingApprovalCount: analytics.pendingApprovalCount,
          waitlistCount: analytics.waitlistCount,
          lastSyncedAt: now,
          syncError: '',
          lumaEventName: lumaEvent.name,
          eventMeta: {
            id: lumaEvent.id,
            name: lumaEvent.name,
            startAt: lumaEvent.startAt,
            endAt: lumaEvent.endAt,
            url: lumaEvent.url,
            location: lumaEvent.location,
            timezone: lumaEvent.timezone,
          },
          statusBreakdown: analytics.statusBreakdown,
          utmBreakdown: analytics.utmBreakdown,
          recentGuests: analytics.recentGuests,
        },
        review: {
          ...review,
          funnel: {
            ...(review.funnel || {}),
            lumaRegistered: analytics.registeredCount,
            attended: analytics.attendedCount,
          },
        },
      })
    );

    return {
      ok: true,
      lumaEventName: lumaEvent.name,
      registeredCount: analytics.registeredCount,
      attendedCount: analytics.attendedCount,
      lastSyncedAt: now,
      statusBreakdown: analytics.statusBreakdown,
      utmBreakdown: analytics.utmBreakdown,
      recentGuests: analytics.recentGuests,
      approvedCount: analytics.approvedCount,
      pendingApprovalCount: analytics.pendingApprovalCount,
      waitlistCount: analytics.waitlistCount,
      eventMeta: {
        id: lumaEvent.id,
        name: lumaEvent.name,
        startAt: lumaEvent.startAt,
        endAt: lumaEvent.endAt,
        url: lumaEvent.url,
        location: lumaEvent.location,
        timezone: lumaEvent.timezone,
      },
    };
  } catch (e) {
    if (e instanceof LumaConfigError) {
      return { ok: false, error: e.message, status: 503 };
    }
    if (e instanceof LumaApiError) {
      const status = e.status === 429 ? 429 : e.status >= 400 && e.status < 500 ? e.status : 502;
      await recordSyncError(collectionName, eventId, e.message);
      return { ok: false, error: e.message, status };
    }

    const message = e instanceof Error ? e.message : 'Luma sync failed';
    console.error('Luma sync error:', e);
    await recordSyncError(collectionName, eventId, message);
    return { ok: false, error: message, status: 500 };
  }
}

interface FirestoreEntityRow {
  id: string;
  name?: string;
  date?: string;
  createdAt?: string;
  lumaEventId?: string;
  luma?: { lumaEventId?: string };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchCollectionRows(collectionName: LumaSyncCollection): Promise<FirestoreEntityRow[]> {
  const snap = await getDocs(collection(db, collectionName));
  return snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as FirestoreEntityRow[];
}

function entityDisplayName(row: FirestoreEntityRow): string | undefined {
  const name = row.name?.trim();
  return name || undefined;
}

function entityLumaId(row: FirestoreEntityRow): string | undefined {
  const id = (row.lumaEventId || row.luma?.lumaEventId || '').trim();
  return id || undefined;
}

export interface SyncMonthLumaResultItem {
  collection: LumaSyncCollection;
  id: string;
  name?: string;
  ok: boolean;
  error?: string;
  registeredCount?: number;
  attendedCount?: number;
}

export interface SyncCurrentMonthLumaResult {
  month: string;
  synced: number;
  skipped: number;
  failed: number;
  errors: { collection: LumaSyncCollection; id: string; name?: string; error: string }[];
  results?: SyncMonthLumaResultItem[];
}

const SYNC_DELAY_MS = 750;

export async function syncMonthLuma(month: string): Promise<SyncCurrentMonthLumaResult> {
  const result: SyncCurrentMonthLumaResult = {
    month,
    synced: 0,
    skipped: 0,
    failed: 0,
    errors: [],
    results: [],
  };

  if (!process.env.LUMA_API_KEY?.trim()) {
    result.errors.push({
      collection: 'events',
      id: '_',
      error: 'LUMA_API_KEY is not configured',
    });
    return result;
  }

  const collections: LumaSyncCollection[] = ['events', 'programs'];

  for (const collectionName of collections) {
    const rows = await fetchCollectionRows(collectionName);
    const inMonth = itemsInMonth(rows, month);

    for (const row of inMonth) {
      const lumaEventId = entityLumaId(row);
      const eventName = entityDisplayName(row);

      if (!lumaEventId && !eventName) {
        result.skipped += 1;
        result.results!.push({
          collection: collectionName,
          id: row.id,
          name: eventName,
          ok: false,
          error: 'skipped — no Luma ID or name',
        });
        continue;
      }

      const syncResult = await syncLumaEntity({
        collectionName,
        eventId: row.id,
        lumaEventId,
        eventName: lumaEventId ? undefined : eventName,
      });

      if (syncResult.ok) {
        result.synced += 1;
        result.results!.push({
          collection: collectionName,
          id: row.id,
          name: eventName,
          ok: true,
          registeredCount: syncResult.registeredCount,
          attendedCount: syncResult.attendedCount,
        });
      } else if (syncResult.status === 404 && !lumaEventId) {
        result.skipped += 1;
        result.results!.push({
          collection: collectionName,
          id: row.id,
          name: eventName,
          ok: false,
          error: syncResult.error,
        });
      } else {
        result.failed += 1;
        result.errors.push({
          collection: collectionName,
          id: row.id,
          name: eventName,
          error: syncResult.error,
        });
        result.results!.push({
          collection: collectionName,
          id: row.id,
          name: eventName,
          ok: false,
          error: syncResult.error,
        });
      }

      await sleep(SYNC_DELAY_MS);
    }
  }

  return result;
}

export async function syncCurrentMonthLuma(): Promise<SyncCurrentMonthLumaResult> {
  return syncMonthLuma(currentMonthInTimezone());
}
