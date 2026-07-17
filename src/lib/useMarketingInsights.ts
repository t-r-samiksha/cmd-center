'use client';

import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot } from '@/lib/fs';
import { db } from '@/lib/firebase';
import {
  marketingFeedbackSummaryDocId,
  marketingKpiSummaryDocId,
  marketingLearningsSummaryDocId,
  type MarketingInsightsBundle,
} from '@/lib/marketingInsights';
import type { MarketingFilters } from '@/lib/marketingAggregations';

export function useMarketingInsights(month: string) {
  const [bundle, setBundle] = useState<MarketingInsightsBundle>({
    kpi: null,
    feedback: null,
    learnings: null,
    generatedAt: null,
  });
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generateProgress, setGenerateProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!month) {
      setBundle({ kpi: null, feedback: null, learnings: null, generatedAt: null });
      setLoading(false);
      return;
    }

    setLoading(true);
    const kpiRef = doc(db, 'settings', marketingKpiSummaryDocId(month));
    const feedbackRef = doc(db, 'settings', marketingFeedbackSummaryDocId(month));
    const learningsRef = doc(db, 'settings', marketingLearningsSummaryDocId(month));

    let kpiData: MarketingInsightsBundle['kpi'] = null;
    let feedbackData: MarketingInsightsBundle['feedback'] = null;
    let learningsData: MarketingInsightsBundle['learnings'] = null;

    const update = () => {
      const generatedAt =
        kpiData?.generatedAt || feedbackData?.generatedAt || learningsData?.generatedAt || null;
      setBundle({ kpi: kpiData, feedback: feedbackData, learnings: learningsData, generatedAt });
      setLoading(false);
    };

    const unsubKpi = onSnapshot(kpiRef, (snap: any) => {
      kpiData = snap.exists() ? (snap.data() as MarketingInsightsBundle['kpi']) : null;
      update();
    });
    const unsubFeedback = onSnapshot(feedbackRef, (snap: any) => {
      feedbackData = snap.exists() ? (snap.data() as MarketingInsightsBundle['feedback']) : null;
      update();
    });
    const unsubLearnings = onSnapshot(learningsRef, (snap: any) => {
      learningsData = snap.exists() ? (snap.data() as MarketingInsightsBundle['learnings']) : null;
      update();
    });

    return () => {
      unsubKpi();
      unsubFeedback();
      unsubLearnings();
    };
  }, [month]);

  const generate = useCallback(
    async (
      filters: MarketingFilters
    ): Promise<{ ok: true; bundle: MarketingInsightsBundle } | { ok: false; error: string }> => {
      setGenerating(true);
      setError(null);
      setGenerateProgress('Generating AI insights (1/3)…');
      try {
        const res = await fetch('/api/marketing/insights/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ month, filters }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Generation failed');
        setGenerateProgress('Done');
        const next: MarketingInsightsBundle = {
          kpi: data.kpi,
          feedback: data.feedback,
          learnings: data.learnings,
          generatedAt: data.generatedAt,
        };
        setBundle(next);
        return { ok: true, bundle: next };
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Generation failed';
        setError(message);
        return { ok: false, error: message };
      } finally {
        setGenerating(false);
        setTimeout(() => setGenerateProgress(null), 2000);
      }
    },
    [month]
  );

  return { bundle, loading, generating, generateProgress, error, generate };
}
