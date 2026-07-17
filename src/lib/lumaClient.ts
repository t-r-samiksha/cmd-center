/**
 * Luma Public API — https://docs.luma.com/reference/getting-started-with-your-api
 * Auth: x-luma-api-key header. Keys are scoped to one calendar (Luma Plus required).
 *
 * Registration policy: broad — count all guests except declined/rejected/canceled.
 * Attendance: any guest with check-in on a ticket (event_tickets[].checked_in_at).
 */

const LUMA_API_BASE = 'https://public-api.luma.com';

export interface LumaGuestCounts {
  registeredCount: number;
  attendedCount: number;
}

export interface LumaEventSummary {
  id: string;
  name: string;
  startAt?: string;
  endAt?: string;
  url?: string;
  location?: string;
  timezone?: string;
}

export interface LumaBreakdownItem {
  label: string;
  count: number;
  pct: number;
}

export interface LumaRecentGuest {
  name: string;
  approvalStatus: string;
  registeredAt?: string;
  utmSource?: string;
  checkedIn: boolean;
}

export interface LumaGuestAnalytics {
  /** Active registrations (excludes declined/rejected/canceled) — matches Luma “Registered” KPI */
  registeredCount: number;
  /** All guest rows from Luma, including declined / not coming */
  totalRegistrationCount: number;
  attendedCount: number;
  /** Guests with approval_status approved (Luma “Going”) */
  approvedCount: number;
  /** Guests awaiting host approval (approval_status pending_approval) */
  pendingApprovalCount: number;
  waitlistCount: number;
  statusBreakdown: LumaBreakdownItem[];
  utmBreakdown: LumaBreakdownItem[];
  recentGuests: LumaRecentGuest[];
}

const NOT_COMING_STATUSES = new Set(['declined', 'rejected', 'canceled', 'cancelled']);

/** Luma Public API approval_status values */
const PENDING_APPROVAL_STATUSES = new Set(['pending_approval', 'pending']);
const WAITLIST_STATUSES = new Set(['waitlist', 'waitlisted']);
const GOING_STATUSES = new Set(['approved', 'session']);

const STATUS_DISPLAY_LABELS: Record<string, string> = {
  approved: 'Approved',
  pending_approval: 'Pending approval',
  pending: 'Pending approval',
  waitlist: 'Waitlist',
  waitlisted: 'Waitlist',
  invited: 'Invited',
  declined: 'Declined',
  session: 'Session',
  unknown: 'Unknown',
};

export class LumaConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LumaConfigError';
  }
}

export class LumaApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'LumaApiError';
    this.status = status;
  }
}

function getApiKey(): string {
  const key = process.env.LUMA_API_KEY?.trim();
  if (!key) {
    throw new LumaConfigError(
      'LUMA_API_KEY is not configured. Add it to your environment to sync Luma registration and attendance.'
    );
  }
  return key;
}

type GuestEntry = Record<string, unknown>;

function entryApprovalStatus(entry: GuestEntry): string {
  const nested = entry.guest as GuestEntry | undefined;
  const raw =
    (entry.approval_status as string) ||
    (nested?.approval_status as string) ||
    (entry.status as string) ||
    '';
  const status = String(raw).toLowerCase().trim();
  if (status === 'going') return 'approved';
  if (status === 'rejected' || status === 'canceled' || status === 'cancelled') return 'declined';
  if (status === 'waitlisted') return 'waitlist';
  return status;
}

function entryEventTickets(entry: GuestEntry): GuestEntry[] {
  const nested = entry.guest as GuestEntry | undefined;
  const collected: GuestEntry[] = [];
  const seen = new Set<string>();

  const addTicket = (ticket: unknown) => {
    if (!ticket || typeof ticket !== 'object') return;
    const t = ticket as GuestEntry;
    const id = String(t.id || t.api_id || '');
    const key = id || `idx-${collected.length}`;
    if (seen.has(key)) return;
    seen.add(key);
    collected.push(t);
  };

  const addFrom = (source?: GuestEntry) => {
    if (!source) return;
    const list = source.event_tickets;
    if (Array.isArray(list)) list.forEach(addTicket);
    addTicket(source.event_ticket);
  };

  addFrom(entry);
  addFrom(nested);
  return collected;
}

/**
 * Counts as a real registration (not a bare invite).
 * Luma “invited” guests have not completed registration — exclude them from totals.
 */
function countsAsRegistration(entry: GuestEntry): boolean {
  const status = entryApprovalStatus(entry);
  if (NOT_COMING_STATUSES.has(status) || status === 'invited') return false;
  if (
    GOING_STATUSES.has(status) ||
    PENDING_APPROVAL_STATUSES.has(status) ||
    WAITLIST_STATUSES.has(status)
  ) {
    return true;
  }
  // Some rows omit approval_status but have a registration timestamp
  return !status && Boolean(guestRegisteredAt(entry));
}

function ticketCheckedIn(ticket: GuestEntry): boolean {
  const at = ticket.checked_in_at;
  return at != null && at !== '';
}

/** Per-ticket check-in (event_tickets[].checked_in_at or event_ticket.checked_in_at) */
function isCheckedIn(entry: GuestEntry): boolean {
  const tickets = entryEventTickets(entry);
  if (tickets.some(ticketCheckedIn)) return true;

  const nested = entry.guest as GuestEntry | undefined;
  const topCheckedAt = entry.checked_in_at ?? nested?.checked_in_at;
  if (topCheckedAt != null && topCheckedAt !== '') return true;

  if (nested?.checked_in === true || entry.checked_in === true) return true;

  const status = entryApprovalStatus(entry);
  return status === 'checked_in' || status === 'checked-in' || status === 'attended';
}

function parseErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body) {
    if ('message' in body && body.message) return String(body.message);
    if ('error' in body && body.error) return String(body.error);
  }
  return fallback;
}

function friendlyLumaError(status: number, raw: string): string {
  if (status === 401) {
    return 'Invalid Luma API key. Check LUMA_API_KEY in your environment.';
  }
  if (status === 403) {
    return 'This API key cannot access that event. Keys are scoped to one calendar — use an evt- ID from that calendar.';
  }
  if (status === 404) {
    return 'Luma event not found. Use an event ID starting with evt- from your Luma dashboard.';
  }
  if (status === 429) {
    return 'Luma rate limit reached. Wait a minute and try again.';
  }
  return raw || `Luma API error (${status})`;
}

async function lumaFetch(path: string, params: Record<string, string>): Promise<unknown> {
  const apiKey = getApiKey();
  const url = new URL(path, LUMA_API_BASE);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url.toString(), {
    headers: {
      'x-luma-api-key': apiKey,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }

  if (!res.ok) {
    const raw = parseErrorMessage(body, text || res.statusText);
    throw new LumaApiError(res.status, friendlyLumaError(res.status, raw));
  }

  return body;
}

/** Validate evt- ID and return display metadata (GET /v1/event/get) */
export async function fetchLumaEvent(lumaEventId: string): Promise<LumaEventSummary> {
  const id = lumaEventId.trim();
  if (!id) throw new Error('Luma event ID is required');

  const data = (await lumaFetch('/v1/event/get', { id })) as {
    event?: Record<string, unknown>;
  };

  const event = data.event;
  if (!event?.id) {
    throw new LumaApiError(404, 'Luma event not found. Use an event ID starting with evt-.');
  }

  const geo = event.geo_address_json as Record<string, unknown> | null | undefined;
  const locPart = (v: unknown) => (v != null && v !== '' ? String(v) : undefined);
  const location =
    locPart(geo?.city_state) || locPart(geo?.full_address) || locPart(geo?.address);

  return {
    id: String(event.id),
    name: String(event.name || event.title || 'Luma event'),
    startAt: event.start_at ? String(event.start_at) : undefined,
    endAt: event.end_at ? String(event.end_at) : undefined,
    url: event.url ? String(event.url) : undefined,
    location,
    timezone: event.timezone ? String(event.timezone) : undefined,
  };
}

/** Fetch all events from the calendar (GET /v1/calendar/list-events) */
export async function listLumaEvents(): Promise<LumaEventSummary[]> {
  try {
    const allEntries: Record<string, unknown>[] = [];
    let cursor: string | undefined;
    let hasMore = true;
    let pages = 0;
    const maxPages = 15; // Safeguard

    while (hasMore && pages < maxPages) {
      const params: Record<string, string> = { pagination_limit: '50' };
      if (cursor) params.pagination_cursor = cursor;

      const data = (await lumaFetch('/v1/calendar/list-events', params)) as {
        entries?: Record<string, unknown>[];
        has_more?: boolean;
        next_cursor?: string;
      };

      if (!data.entries || data.entries.length === 0) {
        break;
      }

      allEntries.push(...data.entries);
      cursor = data.has_more && data.next_cursor ? data.next_cursor : undefined;
      hasMore = !!cursor;
      pages++;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return allEntries.map((event: any) => ({
      id: String(event.id),
      name: String(event.name || event.title || 'Luma event'),
      startAt: event.start_at ? String(event.start_at) : undefined,
      endAt: event.end_at ? String(event.end_at) : undefined,
      url: event.url ? String(event.url) : undefined,
      location: event.geo_address_json ? String(event.geo_address_json.city_state || event.geo_address_json.full_address || event.geo_address_json.address) : undefined,
      timezone: event.timezone ? String(event.timezone) : undefined,
    }));
  } catch (e) {
    console.warn('Could not list Luma events:', e);
    return [];
  }
}

/** Find a Luma event by an exact (case-insensitive) name match */
export async function findLumaEventByName(eventName: string): Promise<string | undefined> {
  if (!eventName) return undefined;
  try {
    const events = await listLumaEvents();
    const normalizedSearch = eventName.toLowerCase().trim();
    const matched = events.find((e) => e.name.toLowerCase().trim() === normalizedSearch);
    return matched?.id;
  } catch (e) {
    console.error('Failed to search Luma events by name', e);
    return undefined;
  }
}

function guestDisplayName(entry: GuestEntry): string {
  const nested = entry.guest as GuestEntry | undefined;
  const name =
    entry.user_name ||
    nested?.user_name ||
    [entry.user_first_name, entry.user_last_name].filter(Boolean).join(' ') ||
    entry.user_email ||
    nested?.user_email ||
    'Guest';
  return String(name);
}

function guestRegisteredAt(entry: GuestEntry): string | undefined {
  const at = entry.registered_at || (entry.guest as GuestEntry | undefined)?.registered_at;
  return at ? String(at) : undefined;
}

function guestUtmSource(entry: GuestEntry): string | undefined {
  const utm = entry.utm_source || (entry.guest as GuestEntry | undefined)?.utm_source;
  return utm ? String(utm) : undefined;
}

function incrementCount(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) || 0) + 1);
}

function toBreakdown(map: Map<string, number>, total: number, topN = 8): LumaBreakdownItem[] {
  const denom = total > 0 ? total : [...map.values()].reduce((sum, n) => sum + n, 0);
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([status, count]) => ({
      label: status,
      count,
      pct: denom > 0 ? Math.round((count / denom) * 100) : 0,
    }));
}

/** Human-readable label for a Luma approval_status value. */
export function lumaStatusLabel(status: string): string {
  return STATUS_DISPLAY_LABELS[status] || status.replace(/_/g, ' ');
}

/** Resolve a count from stored breakdown rows (raw API status keys). */
export function lumaStatusCount(
  items: LumaBreakdownItem[] | undefined,
  ...statusKeys: string[]
): number | undefined {
  if (!items?.length || !statusKeys.length) return undefined;
  const keys = new Set(statusKeys.map((k) => k.toLowerCase()));
  let sum = 0;
  let found = false;
  for (const item of items) {
    if (keys.has(item.label.toLowerCase())) {
      sum += item.count;
      found = true;
    }
  }
  return found ? sum : undefined;
}

/** UTM rows for display — only when real ?utm_source= links exist; pct vs active registrations */
function buildUtmBreakdown(utmMap: Map<string, number>, registeredTotal: number): LumaBreakdownItem[] {
  const tracked = [...utmMap.entries()].filter(([label]) => label !== '(none)');
  if (tracked.length === 0) return [];
  const denom = registeredTotal > 0 ? registeredTotal : tracked.reduce((sum, [, n]) => sum + n, 0);
  return toBreakdown(new Map(tracked), denom);
}

/** Recompute UTM display rows from stored breakdown (fixes stale sync data with >100% pct) */
export function sanitizeUtmBreakdownForDisplay(
  items: LumaBreakdownItem[] | undefined,
  registeredTotal?: number
): LumaBreakdownItem[] {
  if (!items?.length) return [];
  const tracked = items.filter((i) => i.label !== '(none)');
  if (!tracked.length) return [];
  const denom =
    registeredTotal && registeredTotal > 0
      ? registeredTotal
      : tracked.reduce((sum, i) => sum + i.count, 0);
  return tracked
    .sort((a, b) => b.count - a.count)
    .map((item) => ({
      ...item,
      pct: denom > 0 ? Math.round((item.count / denom) * 100) : 0,
    }));
}

/** Host manage URL for the Luma Insights tab (Sources, Cities — not in the public API) */
export function lumaInsightsManageUrl(lumaEventId?: string, publicUrl?: string): string | undefined {
  const id = lumaEventId?.trim();
  if (id?.startsWith('evt-')) {
    return `https://lu.ma/event/manage/${id}/insights`;
  }
  if (publicUrl) {
    try {
      const u = new URL(publicUrl);
      const slug = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (slug) return `https://lu.ma/${slug}/manage/insights`;
    } catch {
      /* ignore */
    }
  }
  return undefined;
}

async function paginateGuests(eventId: string): Promise<GuestEntry[]> {
  const all: GuestEntry[] = [];
  let cursor: string | undefined;
  let pages = 0;
  // Large events (4k+ guests). Do not pass sort_column — sorted pages return
  // invited-only slices first and truncate before approved/pending rows appear.
  const maxPages = 200;

  do {
    const params: Record<string, string> = {
      event_id: eventId,
      pagination_limit: '100',
    };
    if (cursor) params.pagination_cursor = cursor;

    const data = (await lumaFetch('/v1/event/get-guests', params)) as {
      entries?: GuestEntry[];
      has_more?: boolean;
      next_cursor?: string;
    };

    all.push(...(data.entries || []));
    cursor = data.has_more && data.next_cursor ? data.next_cursor : undefined;
    pages++;
  } while (cursor && pages < maxPages);

  if (cursor) {
    console.warn(
      `Luma guest pagination truncated for ${eventId} after ${maxPages} pages (${all.length} guests).`
    );
  }

  return all;
}

/** Full guest list for registration-answer analysis (separate from metrics sync). */
export async function fetchLumaGuestEntries(lumaEventId: string): Promise<GuestEntry[]> {
  const eventId = lumaEventId.trim();
  if (!eventId) throw new Error('Luma event ID is required');
  await fetchLumaEvent(eventId);
  return paginateGuests(eventId);
}

/** Paginate GET /v1/event/get-guests — broad registered + ticket check-in attended */
export async function fetchLumaGuestCounts(lumaEventId: string): Promise<LumaGuestCounts> {
  const analytics = await fetchLumaGuestAnalytics(lumaEventId);
  return {
    registeredCount: analytics.registeredCount,
    attendedCount: analytics.attendedCount,
  };
}

/** Aggregate guest list into registration analytics (UTM, status, recent registrants) */
export async function fetchLumaGuestAnalytics(lumaEventId: string): Promise<LumaGuestAnalytics> {
  const eventId = lumaEventId.trim();
  if (!eventId) throw new Error('Luma event ID is required');

  await fetchLumaEvent(eventId);
  const entries = await paginateGuests(eventId);

  let registeredCount = 0;
  let attendedCount = 0;
  let approvedCount = 0;
  let pendingApprovalCount = 0;
  let waitlistCount = 0;
  const statusMap = new Map<string, number>();
  const utmMap = new Map<string, number>();
  const recentGuests: LumaRecentGuest[] = [];

  for (const entry of entries) {
    const status = entryApprovalStatus(entry) || 'unknown';
    incrementCount(statusMap, status);

    if (countsAsRegistration(entry)) {
      registeredCount++;
      const utm = guestUtmSource(entry) || '(none)';
      incrementCount(utmMap, utm);
    }

    if (isCheckedIn(entry)) attendedCount++;
    if (GOING_STATUSES.has(status)) approvedCount++;
    if (PENDING_APPROVAL_STATUSES.has(status)) pendingApprovalCount++;
    if (WAITLIST_STATUSES.has(status)) waitlistCount++;
  }

  const recentSorted = [...entries].sort((a, b) => {
    const atA = guestRegisteredAt(a) || '';
    const atB = guestRegisteredAt(b) || '';
    return atB.localeCompare(atA);
  });
  for (const entry of recentSorted) {
    if (recentGuests.length >= 25) break;
    const status = entryApprovalStatus(entry) || 'unknown';
    const utmRaw = guestUtmSource(entry);
    recentGuests.push({
      name: guestDisplayName(entry),
      approvalStatus: status,
      registeredAt: guestRegisteredAt(entry),
      utmSource: utmRaw || undefined,
      checkedIn: isCheckedIn(entry),
    });
  }

  const totalRegistrationCount = entries.length;

  return {
    registeredCount,
    totalRegistrationCount,
    attendedCount,
    approvedCount,
    pendingApprovalCount,
    waitlistCount,
    statusBreakdown: toBreakdown(statusMap, totalRegistrationCount),
    utmBreakdown: buildUtmBreakdown(utmMap, registeredCount),
    recentGuests,
  };
}

/** Health check for configuration screens */
export async function testLumaConnection(): Promise<{ ok: true; email?: string }> {
  const data = (await lumaFetch('/v1/user/get-self', {})) as {
    user?: { email?: string };
  };
  return { ok: true, email: data.user?.email };
}
