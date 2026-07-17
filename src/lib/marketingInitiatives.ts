import type { CommandEvent, EventLuma, EventReview } from '@/types/eventReview';

export type InitiativeKind = 'event' | 'program' | 'campaign';

export interface MarketingExpense {
  id?: string;
  name?: string;
  amount?: number;
  date?: string;
  tags?: string | string[];
  description?: string;
}

export interface MarketingInitiative {
  id: string;
  kind: InitiativeKind;
  name: string;
  date?: string;
  createdAt?: string;
  phase: string;
  city: string;
  location: string;
  eventType: string;
  collaborations: string;
  budget: number;
  spent: number;
  expenses: MarketingExpense[];
  luma?: EventLuma;
  lumaEventId?: string;
  review?: EventReview;
  googleFeedback?: string;
  eventLearnings?: string;
  targetKpi?: string;
  achievedKpi?: string;
  funding?: string;
  audience?: string;
  channel?: string;
  href: string;
  raw: Record<string, unknown>;
}

export function firstNonEmptyStr(ev: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = ev[k];
    if (v != null && String(v).trim() !== '') return String(v);
  }
  return '';
}

function parseBudget(val: unknown, if5?: unknown): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (if5 != null && String(if5).trim() !== '') {
    const n = parseFloat(String(if5).replace(/,/g, ''));
    if (Number.isFinite(n)) return n;
  }
  if (val == null) return 0;
  return parseFloat(String(val).replace(/[^0-9.]/g, '')) || 0;
}

function parseSpent(val: unknown): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (val == null) return 0;
  return parseFloat(String(val).replace(/[^0-9.]/g, '')) || 0;
}

export function normalizeMarketingRow(
  row: Record<string, unknown>,
  kind: InitiativeKind
): MarketingInitiative {
  const id = String(row.id ?? '');
  const city = firstNonEmptyStr(row, ['city', 'if4']);
  const partnered = firstNonEmptyStr(row, ['partneredLocations', 'if3', 'location']);
  const href =
    kind === 'event'
      ? `/events/${id}`
      : kind === 'program'
        ? `/programs/${id}`
        : `/campaigns/${id}`;

  return {
    id,
    kind,
    name: String(row.name || 'Unnamed'),
    date: typeof row.date === 'string' ? row.date : undefined,
    createdAt: typeof row.createdAt === 'string' ? row.createdAt : undefined,
    phase: String(row.phase || 'p1'),
    city,
    location: city || partnered,
    eventType: typeof row.eventType === 'string' ? row.eventType : '',
    collaborations: firstNonEmptyStr(row, ['collaborations', 'if1']),
    budget: parseBudget(row.budget, row.if5),
    spent: parseSpent(row.spent),
    expenses: Array.isArray(row.expenses) ? (row.expenses as MarketingExpense[]) : [],
    luma: row.luma as EventLuma | undefined,
    lumaEventId:
      typeof row.lumaEventId === 'string'
        ? row.lumaEventId
        : (row.luma as EventLuma | undefined)?.lumaEventId,
    review: row.review as EventReview | undefined,
    googleFeedback: typeof row.googleFeedback === 'string' ? row.googleFeedback : '',
    eventLearnings: typeof row.eventLearnings === 'string' ? row.eventLearnings : '',
    targetKpi: typeof row.targetKpi === 'string' ? row.targetKpi : undefined,
    achievedKpi: typeof row.achievedKpi === 'string' ? row.achievedKpi : undefined,
    href,
    raw: row,
  };
}

export function toCommandEvent(initiative: MarketingInitiative): CommandEvent {
  return {
    id: initiative.id,
    name: initiative.name,
    date: initiative.date,
    createdAt: initiative.createdAt,
    phase: initiative.phase,
    collaborations: initiative.collaborations,
    partneredLocations: initiative.location,
    targetKpi: initiative.targetKpi,
    achievedKpi: initiative.achievedKpi,
    luma: initiative.luma,
    lumaEventId: initiative.lumaEventId,
    review: initiative.review,
  };
}
