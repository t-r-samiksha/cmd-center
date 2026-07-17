import type { CommandEvent, EventReview } from '@/types/eventReview';
import { ensureReviewOnEvent } from '@/lib/eventReviewDefaults';
import type { EventReviewDefaults } from '@/types/eventReview';

export function parseItemDate(item: { date?: string; createdAt?: string }): Date | null {
  const raw = item.date || item.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function itemsInMonth<T extends { date?: string; createdAt?: string }>(
  items: T[],
  month: string
): T[] {
  const [y, m] = month.split('-').map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0, 23, 59, 59, 999);
  return items.filter((item) => {
    const d = parseItemDate(item);
    return d && d >= start && d <= end;
  });
}

export function eventsInMonth(events: CommandEvent[], month: string): CommandEvent[] {
  return itemsInMonth(events, month);
}

function parseNum(val: unknown): number {
  if (val == null || val === '') return 0;
  if (typeof val === 'number') return val;
  return parseFloat(String(val).replace(/[^0-9.]/g, '')) || 0;
}

export function deliverablesCompletion(review: EventReview): { done: number; total: number; pct: number } {
  const items = review.client.deliverables || [];
  const countable = items.filter((d) => d.status !== 'na');
  const done = countable.filter((d) => d.status === 'done').length;
  const total = countable.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export function kpiHitRate(review: EventReview): { hit: number; total: number; pct: number } {
  const kpis = review.kpis || [];
  const withTarget = kpis.filter((k) => (k.target || '').trim() !== '');
  const hit = withTarget.filter((k) => k.hit === true).length;
  const total = withTarget.length;
  return { hit, total, pct: total ? Math.round((hit / total) * 100) : 0 };
}

export function kpiScoreBlocks(review: EventReview, legacyTarget?: string, legacyAchieved?: string) {
  const rate = kpiHitRate(review);
  if (rate.total > 0) {
    return { label: `${rate.hit}/${rate.total} KPIs`, pct: rate.pct, hit: rate.hit >= rate.total };
  }
  const t = parseNum(legacyTarget);
  const a = parseNum(legacyAchieved);
  if (t > 0) {
    const pct = Math.round((a / t) * 100);
    return { label: `${a}/${t}`, pct, hit: a >= t };
  }
  return { label: '—', pct: 0, hit: null as boolean | null };
}

export interface MonthCommandMetrics {
  eventsHeld: number;
  totalAttended: number;
  totalRegistered: number;
  avgShowRate: number | null;
  deliverablesPct: number;
  crmLeadsTouched: number;
  kpiHitPct: number;
  pipelineMoves: number;
}

export function aggregateMonthMetrics(
  monthEvents: CommandEvent[],
  defaults: EventReviewDefaults | null
): MonthCommandMetrics {
  let totalAttended = 0;
  let totalRegistered = 0;
  let deliverablesSum = 0;
  let deliverablesCount = 0;
  let kpiHitSum = 0;
  let kpiHitCount = 0;
  let crmTouched = 0;
  let pipelineMoves = 0;

  monthEvents.forEach((ev) => {
    const { review, luma } = ensureReviewOnEvent(ev, defaults);
    const attended = luma.attendedCount ?? review.funnel.attended ?? 0;
    const registered = luma.registeredCount ?? review.funnel.lumaRegistered ?? 0;
    totalAttended += attended;
    totalRegistered += registered;

    const del = deliverablesCompletion(review);
    if (del.total > 0) {
      deliverablesSum += del.pct;
      deliverablesCount++;
    }

    const kpi = kpiHitRate(review);
    if (kpi.total > 0) {
      kpiHitSum += kpi.pct;
      kpiHitCount++;
    }

    (review.crmLeads || []).forEach((lead) => {
      if (lead.invited || lead.attended) crmTouched++;
      const before = (lead.pipelineBefore || '').trim();
      const after = (lead.pipelineAfter || '').trim();
      if (before && after && before !== after) pipelineMoves++;
    });
  });

  const avgShowRate =
    totalRegistered > 0 ? Math.round((totalAttended / totalRegistered) * 100) : null;

  return {
    eventsHeld: monthEvents.length,
    totalAttended,
    totalRegistered,
    avgShowRate,
    deliverablesPct: deliverablesCount ? Math.round(deliverablesSum / deliverablesCount) : 0,
    crmLeadsTouched: crmTouched,
    kpiHitPct: kpiHitCount ? Math.round(kpiHitSum / kpiHitCount) : 0,
    pipelineMoves,
  };
}

export interface MonthFunnelTotals {
  crmInvited: number;
  lumaRegistered: number;
  attended: number;
  clientPlatform: number;
}

export function aggregateMonthFunnel(
  monthEvents: CommandEvent[],
  defaults: EventReviewDefaults | null
): MonthFunnelTotals {
  const totals: MonthFunnelTotals = {
    crmInvited: 0,
    lumaRegistered: 0,
    attended: 0,
    clientPlatform: 0,
  };

  monthEvents.forEach((ev) => {
    const { review, luma } = ensureReviewOnEvent(ev, defaults);
    totals.crmInvited += review.funnel.crmInvited ?? review.crmLeads.filter((l) => l.invited).length;
    totals.lumaRegistered += luma.registeredCount ?? review.funnel.lumaRegistered ?? 0;
    totals.attended += luma.attendedCount ?? review.funnel.attended ?? 0;
    totals.clientPlatform +=
      review.funnel.clientPlatform ?? review.client.clientPlatform?.registeredOnClientPlatform ?? 0;
  });

  return totals;
}

export function biggestFunnelDrop(funnel: MonthFunnelTotals): string | null {
  const steps: { label: string; value: number }[] = [
    { label: 'CRM invited', value: funnel.crmInvited },
    { label: 'Luma registered', value: funnel.lumaRegistered },
    { label: 'Attended', value: funnel.attended },
    { label: 'Client platform', value: funnel.clientPlatform },
  ];
  let maxDrop = 0;
  let maxLabel: string | null = null;
  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1].value;
    const curr = steps[i].value;
    if (prev > 0 && curr < prev) {
      const drop = prev - curr;
      const pct = Math.round(((prev - curr) / prev) * 100);
      if (drop > maxDrop) {
        maxDrop = drop;
        maxLabel = `${steps[i - 1].label} → ${steps[i].label} (−${pct}%)`;
      }
    }
  }
  return maxLabel;
}

/** @deprecated Use eventsInMonth */
export const filterEventsByMonth = eventsInMonth;

export function getPartnerName(ev: CommandEvent): string {
  return ev.collaborations || ev.if1 || ensureReviewOnEvent(ev, null).review.client.partnerName || '—';
}

export function getLumaReg(ev: CommandEvent): number {
  const { review, luma } = ensureReviewOnEvent(ev, null);
  return luma.registeredCount ?? review.funnel.lumaRegistered ?? 0;
}

export function getLumaAttend(ev: CommandEvent): number {
  const { review, luma } = ensureReviewOnEvent(ev, null);
  const legacy = parseNum((ev as { attendees?: string }).attendees);
  return luma.attendedCount ?? review.funnel.attended ?? legacy;
}

export function getCrmInvited(ev: CommandEvent): number {
  const { review } = ensureReviewOnEvent(ev, null);
  const f = review.funnel as { crmLeadsInvited?: number };
  if (f.crmLeadsInvited != null) return f.crmLeadsInvited;
  if (review.funnel.crmInvited != null) return review.funnel.crmInvited;
  return review.crmLeads.filter((l) => l.invited).length;
}

export function overallKpiHitRate(ev: CommandEvent): number {
  const { review } = ensureReviewOnEvent(ev, null);
  return kpiHitRate(review).pct;
}

export function kpiHitBlocks(
  ev: CommandEvent,
  count = 5
): ('hit' | 'near' | 'missed' | 'empty')[] {
  const { review } = ensureReviewOnEvent(ev, null);
  const blocks: ('hit' | 'near' | 'missed' | 'empty')[] = [];
  const kpis = review.kpis.slice(0, count);
  for (let i = 0; i < count; i++) {
    const k = kpis[i];
    if (!k) {
      blocks.push('empty');
      continue;
    }
    if (k.hit === true) blocks.push('hit');
    else if (k.hit === false) blocks.push('missed');
    else if ((k.target || '').toString().trim()) blocks.push('missed');
    else blocks.push('empty');
  }
  return blocks;
}

export interface MonthAggregates {
  eventCount: number;
  totalAttended: number;
  totalRegistered: number;
  avgShowRate: number;
  avgDeliverablePct: number;
  crmLeadsTouched: number;
  avgKpiHitRate: number;
  totalCrmInvited: number;
  totalClientConverted: number;
  pipelineMoves: number;
  eventsMissingTracking: number;
}

export function aggregateMonth(monthEvents: CommandEvent[]): MonthAggregates {
  const metrics = aggregateMonthMetrics(monthEvents, null);
  const funnel = aggregateMonthFunnel(monthEvents, null);
  let eventsMissingTracking = 0;
  monthEvents.forEach((ev) => {
    const { review } = ensureReviewOnEvent(ev, null);
    if ((review.client.clientPlatform as { notTracked?: boolean })?.notTracked) {
      eventsMissingTracking += 1;
    }
  });
  return {
    eventCount: metrics.eventsHeld,
    totalAttended: metrics.totalAttended,
    totalRegistered: metrics.totalRegistered,
    avgShowRate: metrics.avgShowRate ?? 0,
    avgDeliverablePct: metrics.deliverablesPct,
    crmLeadsTouched: metrics.crmLeadsTouched,
    avgKpiHitRate: metrics.kpiHitPct,
    totalCrmInvited: funnel.crmInvited,
    totalClientConverted: funnel.clientPlatform,
    pipelineMoves: metrics.pipelineMoves,
    eventsMissingTracking,
  };
}

export function taskExecutionPct(ev: CommandEvent): { done: number; total: number; pct: number } {
  const tasks = ev.detailedTasks || [];
  const total = tasks.length || 1;
  const done = tasks.filter((t) => t.status === 'Done').length;
  return { done, total, pct: Math.round((done / total) * 100) };
}
