import {
  aggregateMonthMetrics,
  deliverablesCompletion,
  getLumaAttend,
  getLumaReg,
  itemsInMonth,
  kpiHitRate,
  kpiScoreBlocks,
  parseItemDate,
} from '@/lib/commandAggregations';
import { ensureReviewOnEvent } from '@/lib/eventReviewDefaults';
import type { CommandEvent } from '@/types/eventReview';
import { firstNonEmptyStr } from '@/lib/marketingInitiatives';
import type { InitiativeKind, MarketingInitiative } from '@/lib/marketingInitiatives';
import { toCommandEvent } from '@/lib/marketingInitiatives';
import { withReturnTo } from '@/lib/navigationReturn';
import type { MarketingInsightsBundle } from '@/lib/marketingInsights';

function initiativeLocationValues(item: MarketingInitiative): string[] {
  const city = (item.city || '').trim();
  const partnered =
    firstNonEmptyStr(item.raw, ['partneredLocations', 'if3']) ||
    (item.location && item.location !== city ? item.location : '');
  return [city, partnered].filter(Boolean);
}

export interface BreakdownExpenseLine {
  label: string;
  value: number;
  sublabel?: string;
}

export interface BreakdownLine {
  label: string;
  value: number | string;
  eventId?: string;
  href?: string;
  sublabel?: string;
  /** Line-item expenses for an initiative (hover/click drill-down). */
  expenses?: BreakdownExpenseLine[];
}

export interface MarketingFilters {
  month: string;
  location: string;
  initiativeType: InitiativeKind | 'all';
  eventType: string;
  phase: string;
}

export const EMPTY_MARKETING_FILTERS: MarketingFilters = {
  month: '',
  location: 'all',
  initiativeType: 'all',
  eventType: 'all',
  phase: 'all',
};

export function parseMarketingFiltersFromSearchParams(
  params: URLSearchParams,
  defaultMonth: string
): MarketingFilters {
  return {
    month: params.get('month') || defaultMonth,
    location: params.get('location') || 'all',
    initiativeType: (params.get('initiativeType') as InitiativeKind | 'all') || 'all',
    eventType: params.get('eventType') || 'all',
    phase: params.get('phase') || 'all',
  };
}

export function marketingFiltersToSearchParams(filters: MarketingFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (filters.month) p.set('month', filters.month);
  if (filters.location && filters.location !== 'all') p.set('location', filters.location);
  if (filters.initiativeType && filters.initiativeType !== 'all')
    p.set('initiativeType', filters.initiativeType);
  if (filters.eventType && filters.eventType !== 'all') p.set('eventType', filters.eventType);
  if (filters.phase && filters.phase !== 'all') p.set('phase', filters.phase);
  return p;
}

export function filterInitiatives(
  items: MarketingInitiative[],
  filters: MarketingFilters
): MarketingInitiative[] {
  const inMonth = items.filter((item) =>
    itemsInMonth([{ date: item.date, createdAt: item.createdAt }], filters.month).length > 0
  );

  return inMonth.filter((item) => {
    if (filters.initiativeType !== 'all' && item.kind !== filters.initiativeType) return false;
    if (filters.location !== 'all') {
      const target = filters.location.toLowerCase();
      const matches = initiativeLocationValues(item).some((loc) => loc.toLowerCase() === target);
      if (!matches) return false;
    }
    if (filters.eventType !== 'all') {
      const t = (item.eventType || 'Uncategorized').toLowerCase();
      if (t !== filters.eventType.toLowerCase()) return false;
    }
    if (filters.phase !== 'all' && String(item.phase || 'p1') !== filters.phase) return false;
    return true;
  });
}

export function distinctLocations(items: MarketingInitiative[]): string[] {
  const set = new Set<string>();
  items.forEach((item) => {
    initiativeLocationValues(item).forEach((loc) => set.add(loc));
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function distinctEventTypes(items: MarketingInitiative[]): string[] {
  const set = new Set<string>();
  items.forEach((item) => {
    const t = (item.eventType || '').trim();
    if (t) set.add(t);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export interface BudgetAggregate {
  totalBudget: number;
  totalSpent: number;
  remaining: number;
  utilizationPct: number;
  breakdown: BreakdownLine[];
  categoryBreakdown: BreakdownLine[];
}

function expenseDisplayName(exp: { name?: string; description?: string }): string {
  const name = (exp.name || exp.description || '').trim();
  return name || 'Unnamed expense';
}

function initiativeExpenseLines(
  expenses: MarketingInitiative['expenses']
): BreakdownExpenseLine[] {
  const lines: BreakdownExpenseLine[] = [];
  for (const exp of expenses || []) {
    const value = Number(exp.amount) || 0;
    if (value <= 0) continue;
    const date =
      typeof exp.date === 'string' && exp.date.trim()
        ? new Date(exp.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
        : undefined;
    lines.push({
      label: expenseDisplayName(exp),
      value,
      ...(date ? { sublabel: date } : {}),
    });
  }
  return lines.sort((a, b) => b.value - a.value);
}

export function aggregateBudget(initiatives: MarketingInitiative[]): BudgetAggregate {
  let totalBudget = 0;
  let totalSpent = 0;
  const breakdown: BreakdownLine[] = [];
  const expenseNameTotals = new Map<string, number>();

  initiatives.forEach((item) => {
    totalBudget += item.budget;
    totalSpent += item.spent;
    const expenseLines = initiativeExpenseLines(item.expenses);
    breakdown.push({
      label: item.name,
      value: item.spent,
      sublabel: `Budget ₹${item.budget.toLocaleString('en-IN')}`,
      eventId: item.id,
      href: item.href,
      expenses: expenseLines.length > 0 ? expenseLines : undefined,
    });
    expenseLines.forEach((line) => {
      expenseNameTotals.set(line.label, (expenseNameTotals.get(line.label) || 0) + line.value);
    });
  });

  const remaining = totalBudget - totalSpent;
  const utilizationPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  const categoryBreakdown: BreakdownLine[] = Array.from(expenseNameTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value: Math.round(value) }));

  return {
    totalBudget,
    totalSpent,
    remaining,
    utilizationPct,
    breakdown: breakdown.sort((a, b) => Number(b.value) - Number(a.value)),
    categoryBreakdown,
  };
}

export interface StageAggregate {
  phase: string;
  count: number;
  breakdown: BreakdownLine[];
}

export function aggregateStages(
  initiatives: MarketingInitiative[],
  stagesMap: Record<string, string>
): StageAggregate[] {
  const byPhase = new Map<string, MarketingInitiative[]>();
  initiatives.forEach((item) => {
    const phase = String(item.phase || 'p1');
    if (!byPhase.has(phase)) byPhase.set(phase, []);
    byPhase.get(phase)!.push(item);
  });

  return Array.from(byPhase.entries())
    .map(([phase, list]) => ({
      phase,
      count: list.length,
      breakdown: list.map((item) => ({
        label: item.name,
        value: 1,
        sublabel: stagesMap[phase] || phase,
        eventId: item.id,
        href: item.href,
      })),
    }))
    .sort((a, b) => b.count - a.count);
}

export interface EventTypeAggregate {
  type: string;
  count: number;
  breakdown: BreakdownLine[];
}

export function aggregateEventTypes(initiatives: MarketingInitiative[]): EventTypeAggregate[] {
  const byType = new Map<string, MarketingInitiative[]>();
  initiatives.forEach((item) => {
    const type = (item.eventType || 'Uncategorized').trim() || 'Uncategorized';
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type)!.push(item);
  });

  return Array.from(byType.entries())
    .map(([type, list]) => ({
      type,
      count: list.length,
      breakdown: list.map((item) => ({
        label: item.name,
        value: 1,
        eventId: item.id,
        href: item.href,
      })),
    }))
    .sort((a, b) => b.count - a.count);
}

export interface LumaAggregate {
  registered: number;
  attended: number;
  approved: number;
  pending: number;
  waitlist: number;
  avgShowRate: number | null;
  lastSyncedAt: string | null;
  eventsWithLuma: number;
  breakdownRegistered: BreakdownLine[];
  breakdownAttended: BreakdownLine[];
  breakdownShowRate: BreakdownLine[];
}

function hasLumaData(item: MarketingInitiative): boolean {
  const reg = getLumaReg(toCommandEvent(item));
  const lumaId = item.lumaEventId || item.luma?.lumaEventId;
  return Boolean(lumaId) || reg > 0 || Boolean(item.luma?.lastSyncedAt);
}

export function aggregateLuma(initiatives: MarketingInitiative[]): LumaAggregate {
  const withLuma = initiatives.filter((i) => i.kind === 'event' && hasLumaData(i));
  let registered = 0;
  let attended = 0;
  let approved = 0;
  let pending = 0;
  let waitlist = 0;
  let lastSyncedAt: string | null = null;
  const breakdownRegistered: BreakdownLine[] = [];
  const breakdownAttended: BreakdownLine[] = [];
  const breakdownShowRate: BreakdownLine[] = [];

  withLuma.forEach((item) => {
    const ev = toCommandEvent(item);
    const reg = getLumaReg(ev);
    const att = getLumaAttend(ev);
    registered += reg;
    attended += att;
    approved += item.luma?.approvedCount ?? 0;
    pending += item.luma?.pendingApprovalCount ?? 0;
    waitlist += item.luma?.waitlistCount ?? 0;

    const synced = item.luma?.lastSyncedAt;
    if (synced && (!lastSyncedAt || synced > lastSyncedAt)) lastSyncedAt = synced;

    breakdownRegistered.push({
      label: item.name,
      value: reg,
      eventId: item.id,
      href: item.href,
    });
    breakdownAttended.push({
      label: item.name,
      value: att,
      eventId: item.id,
      href: item.href,
    });
    const showRate = reg > 0 ? Math.round((att / reg) * 100) : 0;
    breakdownShowRate.push({
      label: item.name,
      value: reg > 0 ? `${showRate}%` : '—',
      sublabel: `${att}/${reg}`,
      eventId: item.id,
      href: item.href,
    });
  });

  const avgShowRate = registered > 0 ? Math.round((attended / registered) * 100) : null;

  return {
    registered,
    attended,
    approved,
    pending,
    waitlist,
    avgShowRate,
    lastSyncedAt,
    eventsWithLuma: withLuma.length,
    breakdownRegistered: breakdownRegistered.sort((a, b) => Number(b.value) - Number(a.value)),
    breakdownAttended: breakdownAttended.sort((a, b) => Number(b.value) - Number(a.value)),
    breakdownShowRate,
  };
}

export interface KpiHealthResult {
  score: number;
  kpiHitPct: number;
  deliverablesPct: number;
  showRatePct: number | null;
  budgetEfficiencyPct: number;
  perEvent: BreakdownLine[];
}

export function computeKpiHealth(
  initiatives: MarketingInitiative[],
  luma: LumaAggregate,
  budget: BudgetAggregate
): KpiHealthResult {
  const events = initiatives.filter((i) => i.kind === 'event').map(toCommandEvent);
  const metrics = aggregateMonthMetrics(events, null);

  const budgetEfficiencyPct =
    budget.totalBudget > 0
      ? Math.max(0, Math.min(100, 100 - Math.abs(budget.utilizationPct - 85)))
      : 0;

  const showRatePct = luma.avgShowRate;
  const kpiHitPct = metrics.kpiHitPct;
  const deliverablesPct = metrics.deliverablesPct;

  const showComponent = showRatePct ?? 0;
  const score = Math.round(
    kpiHitPct * 0.35 + deliverablesPct * 0.25 + showComponent * 0.25 + budgetEfficiencyPct * 0.15
  );

  const perEvent: BreakdownLine[] = events.map((ev) => {
    const { review } = ensureReviewOnEvent(ev, null);
    const kpi = kpiScoreBlocks(review, ev.targetKpi, ev.achievedKpi);
    const del = deliverablesCompletion(review);
    return {
      label: ev.name || 'Event',
      value: `${kpi.pct}% KPI · ${del.pct}% deliv.`,
      eventId: ev.id,
      href: `/events/${ev.id}`,
    };
  });

  return {
    score: Math.min(100, Math.max(0, score)),
    kpiHitPct,
    deliverablesPct,
    showRatePct,
    budgetEfficiencyPct,
    perEvent,
  };
}

export interface RankedEvent {
  rank: number;
  eventId: string;
  name: string;
  href: string;
  score: number;
  registrations: number;
  attendance: number;
  showRate: number;
  kpiPct: number;
  deliverablesPct: number;
  feedbackSnippet: string;
}

export const RANKING_WEIGHTS = {
  showRate: 0.4,
  kpi: 0.3,
  registrations: 0.2,
  deliverables: 0.1,
} as const;

export function rankLumaEvents(initiatives: MarketingInitiative[]): RankedEvent[] {
  const events = initiatives.filter((i) => i.kind === 'event' && hasLumaData(i));
  const regs = events.map((e) => getLumaReg(toCommandEvent(e)));
  const maxReg = Math.max(...regs, 1);

  const scored = events.map((item) => {
    const ev = toCommandEvent(item);
    const reg = getLumaReg(ev);
    const att = getLumaAttend(ev);
    const showRate = reg > 0 ? att / reg : 0;
    const { review } = ensureReviewOnEvent(ev, null);
    const kpiPct = kpiHitRate(review).pct;
    const delPct = deliverablesCompletion(review).pct;
    const regNorm = reg / maxReg;

    const score =
      (showRate * RANKING_WEIGHTS.showRate +
        (kpiPct / 100) * RANKING_WEIGHTS.kpi +
        regNorm * RANKING_WEIGHTS.registrations +
        (delPct / 100) * RANKING_WEIGHTS.deliverables) *
      100;

    const feedback =
      item.googleFeedback?.trim() ||
      review.feedback?.summary?.trim() ||
      '';

    return {
      eventId: item.id,
      name: item.name,
      href: item.href,
      score: Math.round(score * 10) / 10,
      registrations: reg,
      attendance: att,
      showRate: reg > 0 ? Math.round(showRate * 100) : 0,
      kpiPct,
      deliverablesPct: delPct,
      feedbackSnippet: feedback.slice(0, 80) + (feedback.length > 80 ? '…' : ''),
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .map((row, i) => ({ ...row, rank: i + 1 }));
}

export interface MarketingAlert {
  id: string;
  severity: 'warning' | 'danger' | 'info';
  title: string;
  reason: string;
  href?: string;
}

const STALE_SYNC_DAYS = 7;

export function generateMarketingAlerts(
  initiatives: MarketingInitiative[],
  stagesMap: Record<string, string>
): MarketingAlert[] {
  const alerts: MarketingAlert[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  initiatives.forEach((item) => {
    if (item.kind !== 'event') return;
    const ev = toCommandEvent(item);
    const eventDate = parseItemDate(ev);
    const isPast = eventDate && eventDate < today;
    const lumaId = item.lumaEventId || item.luma?.lumaEventId;
    const phaseName = stagesMap[item.phase] || item.phase;

    if (!lumaId && !item.luma?.lastSyncedAt) {
      alerts.push({
        id: `luma-missing-${item.id}`,
        severity: 'warning',
        title: item.name,
        reason: 'No Luma event linked',
        href: item.href,
      });
    }

    const syncedAt = item.luma?.lastSyncedAt;
    if (syncedAt) {
      const age = (Date.now() - new Date(syncedAt).getTime()) / (1000 * 60 * 60 * 24);
      if (age > STALE_SYNC_DAYS) {
        alerts.push({
          id: `luma-stale-${item.id}`,
          severity: 'info',
          title: item.name,
          reason: `Luma sync is ${Math.floor(age)} days old`,
          href: item.href,
        });
      }
    }

    if (isPast && item.phase !== 'completed') {
      alerts.push({
        id: `phase-stuck-${item.id}`,
        severity: 'danger',
        title: item.name,
        reason: `Past event still in ${phaseName}`,
        href: item.href,
      });
    }

    if (item.budget <= 0) {
      alerts.push({
        id: `budget-missing-${item.id}`,
        severity: 'warning',
        title: item.name,
        reason: 'No budget set',
        href: item.href,
      });
    }

    const feedback =
      item.googleFeedback?.trim() ||
      item.review?.feedback?.summary?.trim() ||
      '';
    if (isPast && !feedback) {
      alerts.push({
        id: `feedback-missing-${item.id}`,
        severity: 'info',
        title: item.name,
        reason: 'No feedback captured',
        href: item.href,
      });
    }
  });

  return alerts;
}

export function initiativeCountBreakdown(initiatives: MarketingInitiative[]): BreakdownLine[] {
  const counts = { event: 0, program: 0, campaign: 0 };
  initiatives.forEach((i) => {
    counts[i.kind] += 1;
  });
  return [
    { label: 'Events', value: counts.event },
    { label: 'Programs', value: counts.program },
    { label: 'Campaigns', value: counts.campaign },
  ];
}

function hrefWithReturn(href: string | undefined, returnTo: string): string | undefined {
  return href ? withReturnTo(href, returnTo) : undefined;
}

function breakdownWithReturn(lines: BreakdownLine[], returnTo: string): BreakdownLine[] {
  return lines.map((line) => ({ ...line, href: hrefWithReturn(line.href, returnTo) }));
}

/** Attach ?returnTo= so event detail back buttons restore the marketing dashboard + filters. */
export function attachMarketingReturnTo(
  returnTo: string,
  data: {
    luma: LumaAggregate;
    budget: BudgetAggregate;
    stages: StageAggregate[];
    eventTypes: EventTypeAggregate[];
    kpiHealth: KpiHealthResult;
    rankings: RankedEvent[];
    alerts: MarketingAlert[];
    bundle: MarketingInsightsBundle;
  }
) {
  return {
    luma: {
      ...data.luma,
      breakdownRegistered: breakdownWithReturn(data.luma.breakdownRegistered, returnTo),
      breakdownAttended: breakdownWithReturn(data.luma.breakdownAttended, returnTo),
      breakdownShowRate: breakdownWithReturn(data.luma.breakdownShowRate, returnTo),
    },
    budget: {
      ...data.budget,
      breakdown: breakdownWithReturn(data.budget.breakdown, returnTo),
    },
    stages: data.stages.map((stage) => ({
      ...stage,
      breakdown: breakdownWithReturn(stage.breakdown, returnTo),
    })),
    eventTypes: data.eventTypes.map((row) => ({
      ...row,
      breakdown: breakdownWithReturn(row.breakdown, returnTo),
    })),
    kpiHealth: {
      ...data.kpiHealth,
      perEvent: breakdownWithReturn(data.kpiHealth.perEvent, returnTo),
    },
    rankings: data.rankings.map((row) => ({
      ...row,
      href: withReturnTo(row.href, returnTo),
    })),
    alerts: data.alerts.map((alert) => ({
      ...alert,
      href: hrefWithReturn(alert.href, returnTo),
    })),
    bundle: {
      ...data.bundle,
      feedback: data.bundle.feedback
        ? {
            ...data.bundle.feedback,
            sources: data.bundle.feedback.sources.map((source) => ({
              ...source,
              href: withReturnTo(source.href, returnTo),
            })),
          }
        : null,
      learnings: data.bundle.learnings
        ? {
            ...data.bundle.learnings,
            sources: data.bundle.learnings.sources.map((source) => ({
              ...source,
              href: withReturnTo(source.href, returnTo),
            })),
          }
        : null,
    },
  };
}
