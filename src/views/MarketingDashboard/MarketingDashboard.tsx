'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import styles from './MarketingDashboard.module.css';
import { db } from '@/lib/firebase';
import { doc, getDoc } from '@/lib/fs';
import { phaseTemplate } from '@/data/events';
import {
  getMarketingEventTypeOptions,
  getMarketingLocationOptions,
} from '@/lib/eventFormConfig';
import { useInitiativeFormConfig } from '@/lib/useInitiativeFormConfig';
import { useMarketingInitiatives } from '@/lib/useMarketingInitiatives';
import {
  aggregateBudget,
  aggregateEventTypes,
  aggregateLuma,
  aggregateStages,
  attachMarketingReturnTo,
  computeKpiHealth,
  distinctEventTypes,
  distinctLocations,
  filterInitiatives,
  generateMarketingAlerts,
  initiativeCountBreakdown,
  marketingFiltersToSearchParams,
  parseMarketingFiltersFromSearchParams,
  rankLumaEvents,
} from '@/lib/marketingAggregations';
import { currentPathWithQuery } from '@/lib/navigationReturn';
import { useMarketingInsights } from '@/lib/useMarketingInsights';
import { formatInsightsToast, formatLumaSyncToast } from '@/lib/marketingActionSummaries';
import type { SyncCurrentMonthLumaResult } from '@/lib/lumaSync';
import { useToast } from '@/components/Toast/ToastContext';
import {
  dispatchMarketingActionState,
  MARKETING_GENERATE_INSIGHTS_EVENT,
  MARKETING_LUMA_SYNC_EVENT,
} from '@/lib/marketingTopbarEvents';
import MarketingPlaybook from '@/components/MarketingDashboard/MarketingPlaybook';
import MarketingFiltersBar from '@/components/MarketingDashboard/MarketingFilters';
import AtAGlanceSection from '@/components/MarketingDashboard/AtAGlanceSection';
import PipelineSection from '@/components/MarketingDashboard/PipelineSection';
import EventTypesSection from '@/components/MarketingDashboard/EventTypesSection';
import LumaSection from '@/components/MarketingDashboard/LumaSection';
import BudgetSection from '@/components/MarketingDashboard/BudgetSection';
import KpiAlertsRow from '@/components/MarketingDashboard/KpiAlertsRow';
import FeedbackSection from '@/components/MarketingDashboard/FeedbackSection';
import LearningsSection from '@/components/MarketingDashboard/LearningsSection';
import RankingSection from '@/components/MarketingDashboard/RankingSection';

const EVENT_PHASE_ORDER = ['p1', 'p2', 'p3', 'p4', 'p5', 'completed'] as const;

function getEventPhaseName(id: string, stagesMap: Record<string, string> = {}): string {
  if (stagesMap[id]) return stagesMap[id];
  const pt = phaseTemplate as Record<string, { name: string }>;
  if (pt[id]?.name) return pt[id].name;
  if (id === 'completed') return 'Completed';
  return id;
}

const MarketingDashboard: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const defaultMonth = new Date().toISOString().slice(0, 7);

  const filters = useMemo(
    () => parseMarketingFiltersFromSearchParams(searchParams, defaultMonth),
    [searchParams, defaultMonth]
  );

  const { monthInitiatives, loading: initiativesLoading } = useMarketingInitiatives(filters.month);
  const { formFields, loading: formConfigLoading } = useInitiativeFormConfig();
  const { bundle, generating, generateProgress, error: insightsError, generate } = useMarketingInsights(
    filters.month
  );

  const { showToast } = useToast();
  const [stagesMap, setStagesMap] = useState<Record<string, string>>({});
  const [lumaSyncing, setLumaSyncing] = useState(false);

  useEffect(() => {
    const fetchStages = async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'event_stages'));
        if (snap.exists() && Array.isArray(snap.data().stages)) {
          const map: Record<string, string> = {};
          snap.data().stages.forEach((s: { id: string; name: string }) => {
            map[s.id] = s.name;
          });
          setStagesMap(map);
        }
      } catch (err) {
        console.error('Failed to fetch stages map', err);
      }
    };
    void fetchStages();
  }, []);

  const updateFilters = useCallback(
    (patch: Partial<typeof filters>) => {
      const next = { ...filters, ...patch };
      const params = marketingFiltersToSearchParams(next);
      router.replace(`${pathname}?${params.toString()}`);
    },
    [filters, pathname, router]
  );

  const filtered = useMemo(
    () => filterInitiatives(monthInitiatives, filters),
    [monthInitiatives, filters]
  );

  const monthUnfiltered = useMemo(
    () => filterInitiatives(monthInitiatives, { ...filters, location: 'all', initiativeType: 'all', eventType: 'all', phase: 'all' }),
    [monthInitiatives, filters]
  );

  const luma = useMemo(() => aggregateLuma(filtered), [filtered]);
  const budget = useMemo(() => aggregateBudget(filtered), [filtered]);
  const stages = useMemo(() => aggregateStages(filtered, stagesMap), [filtered, stagesMap]);
  const eventTypes = useMemo(() => aggregateEventTypes(filtered), [filtered]);
  const kpiHealth = useMemo(() => computeKpiHealth(filtered, luma, budget), [filtered, luma, budget]);
  const rankings = useMemo(() => rankLumaEvents(filtered), [filtered]);
  const alerts = useMemo(() => generateMarketingAlerts(filtered, stagesMap), [filtered, stagesMap]);

  const returnPath = useMemo(
    () => currentPathWithQuery(pathname, marketingFiltersToSearchParams(filters)),
    [pathname, filters]
  );

  const nav = useMemo(
    () =>
      attachMarketingReturnTo(returnPath, {
        luma,
        budget,
        stages,
        eventTypes,
        kpiHealth,
        rankings,
        alerts,
        bundle,
      }),
    [returnPath, luma, budget, stages, eventTypes, kpiHealth, rankings, alerts, bundle]
  );

  const locations = useMemo(
    () => getMarketingLocationOptions(formFields, distinctLocations(monthUnfiltered)),
    [formFields, monthUnfiltered]
  );

  const typeOptions = useMemo(
    () => getMarketingEventTypeOptions(formFields, distinctEventTypes(monthUnfiltered)),
    [formFields, monthUnfiltered]
  );

  const stageOptions = useMemo(() => {
    const configured = Object.keys(stagesMap);
    const ids =
      configured.length > 0
        ? configured
        : [...EVENT_PHASE_ORDER];
    return ids.map((id) => ({ id, name: getEventPhaseName(id, stagesMap) }));
  }, [stagesMap]);

  const handlePhaseClick = (phase: string) => {
    updateFilters({ phase: filters.phase === phase ? 'all' : phase });
  };

  const handleTypeClick = (type: string) => {
    updateFilters({ eventType: filters.eventType === type ? 'all' : type });
  };

  const handleLumaSync = useCallback(async () => {
    if (lumaSyncing) return;
    if (process.env.NEXT_PUBLIC_USE_MOCK === 'true' || !process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
      showToast('Demo mode: Luma sync is disabled. Registration counts are from seeded mock data.', 'info', {
        durationMs: 6000,
      });
      return;
    }
    setLumaSyncing(true);
    try {
      const res = await fetch('/api/integrations/luma/sync-month', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: filters.month }),
      });
      const data = (await res.json()) as SyncCurrentMonthLumaResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      showToast(formatLumaSyncToast(data), data.failed > 0 ? 'info' : 'success', { durationMs: 12000 });
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Sync failed', 'error', { durationMs: 8000 });
    } finally {
      setLumaSyncing(false);
    }
  }, [filters.month, lumaSyncing, showToast]);

  const handleGenerateInsights = useCallback(async () => {
    if (generating) return;
    if (process.env.NEXT_PUBLIC_USE_MOCK === 'true' || !process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
      showToast('Demo mode: AI insights generation is disabled. Seeded summaries are already loaded.', 'info', {
        durationMs: 6000,
      });
      return;
    }
    const result = await generate(filters);
    if (result.ok) {
      showToast(formatInsightsToast(result.bundle), 'success', { durationMs: 12000 });
    } else {
      showToast(result.error, 'error', { durationMs: 8000 });
    }
  }, [filters, generate, generating, showToast]);

  useEffect(() => {
    dispatchMarketingActionState({ lumaSyncing, generating, generateProgress });
  }, [lumaSyncing, generating, generateProgress]);

  useEffect(() => {
    const onSync = () => void handleLumaSync();
    const onGenerate = () => void handleGenerateInsights();
    window.addEventListener(MARKETING_LUMA_SYNC_EVENT, onSync);
    window.addEventListener(MARKETING_GENERATE_INSIGHTS_EVENT, onGenerate);
    return () => {
      window.removeEventListener(MARKETING_LUMA_SYNC_EVENT, onSync);
      window.removeEventListener(MARKETING_GENERATE_INSIGHTS_EVENT, onGenerate);
    };
  }, [handleLumaSync, handleGenerateInsights]);

  if (initiativesLoading || formConfigLoading) {
    return (
      <div className={styles.page}>
        <div className={styles.loading}>Loading marketing dashboard…</div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.pageShell}>
      <header className={styles.stickyHeader}>
        <div className={styles.filtersRow}>
          <div className={styles.filtersRowMain}>
            <MarketingFiltersBar
              filters={filters}
              locations={locations}
              eventTypes={typeOptions}
              stages={stageOptions}
              onChange={updateFilters}
            />
          </div>
          <div className={styles.filtersRowEnd}>
            <MarketingPlaybook month={filters.month} collapsible />
          </div>
          {(bundle.generatedAt || insightsError) && (
            <div className={styles.headerMeta}>
              {bundle.generatedAt && (
                <p className={styles.generatedAt}>
                  Insights last generated {new Date(bundle.generatedAt).toLocaleString()}
                </p>
              )}
              {insightsError && <p className={styles.error}>{insightsError}</p>}
            </div>
          )}
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.dashboardGrid}>
          <div className={styles.spanFull}>
            <AtAGlanceSection
              initiativeCount={filtered.length}
              initiativeBreakdown={initiativeCountBreakdown(filtered)}
              luma={nav.luma}
              budget={nav.budget}
              kpiHealthScore={kpiHealth.score}
            />
          </div>

          <div className={styles.spanHalf}>
            <PipelineSection
              stages={nav.stages}
              stagesMap={stagesMap}
              activePhase={filters.phase}
              onPhaseClick={handlePhaseClick}
            />
          </div>

          <div className={styles.spanHalf}>
            <EventTypesSection
              types={nav.eventTypes}
              activeType={filters.eventType}
              onTypeClick={handleTypeClick}
            />
          </div>

          <div className={styles.spanHalf}>
            <LumaSection luma={nav.luma} />
          </div>

          <div className={styles.spanHalf}>
            <BudgetSection budget={nav.budget} />
          </div>

          <KpiAlertsRow
            health={nav.kpiHealth}
            aiSummary={bundle.kpi}
            generating={generating}
            alerts={nav.alerts}
          />

          <div className={styles.spanHalf}>
            <FeedbackSection summary={nav.bundle.feedback} generating={generating} />
          </div>

          <div className={styles.spanHalf}>
            <LearningsSection summary={nav.bundle.learnings} generating={generating} />
          </div>

          <div className={styles.spanFull}>
            <RankingSection rankings={nav.rankings} />
          </div>
        </div>
      </main>
      </div>
    </div>
  );
};

export default MarketingDashboard;
