'use client';

import React, { useLayoutEffect, useRef, useState } from 'react';
import rowStyles from '@/views/MarketingDashboard/MarketingDashboard.module.css';
import KpiSection from './KpiSection';
import AlertsSection from './AlertsSection';
import type { KpiHealthResult, MarketingAlert } from '@/lib/marketingAggregations';
import type { MarketingKpiSummary } from '@/lib/marketingInsights';

interface Props {
  health: KpiHealthResult;
  aiSummary: MarketingKpiSummary | null;
  generating: boolean;
  alerts: MarketingAlert[];
}

export default function KpiAlertsRow({ health, aiSummary, generating, alerts }: Props) {
  const kpiRef = useRef<HTMLElement>(null);
  const [alertsHeight, setAlertsHeight] = useState<number>();

  useLayoutEffect(() => {
    const node = kpiRef.current;
    if (!node) return;

    const sync = () => {
      const next = Math.round(node.getBoundingClientRect().height);
      setAlertsHeight((prev) => (prev === next ? prev : next));
    };

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    window.addEventListener('resize', sync);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [health, aiSummary, generating, alerts]);

  return (
    <div className={rowStyles.pairedRow}>
      <KpiSection ref={kpiRef} health={health} aiSummary={aiSummary} generating={generating} />
      <AlertsSection alerts={alerts} matchHeight={alertsHeight} />
    </div>
  );
}
