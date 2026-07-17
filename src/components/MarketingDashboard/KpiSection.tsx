'use client';

import React, { forwardRef, useState } from 'react';
import Link from 'next/link';
import shared from './MarketingDashboard.shared.module.css';
import type { KpiHealthResult } from '@/lib/marketingAggregations';
import type { MarketingKpiSummary } from '@/lib/marketingInsights';

interface Props {
  health: KpiHealthResult;
  aiSummary: MarketingKpiSummary | null;
  generating: boolean;
}

const KpiSection = forwardRef<HTMLElement, Props>(function KpiSection(
  { health, aiSummary, generating },
  ref
) {
  const [expanded, setExpanded] = useState(false);

  const bars = [
    { label: 'KPI hit rate', pct: health.kpiHitPct },
    { label: 'Deliverables', pct: health.deliverablesPct },
    { label: 'Show rate', pct: health.showRatePct ?? 0 },
    { label: 'Budget efficiency', pct: health.budgetEfficiencyPct },
  ];

  return (
    <section ref={ref} className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>KPI intelligence</h2>
        </div>
        <button type="button" className={shared.linkBtn} onClick={() => setExpanded((e) => !e)}>
          {expanded ? 'Hide events' : 'Per-event KPIs'}
        </button>
      </div>

      <div className={shared.kpiTopRow}>
        <div className={shared.kpiScoreChip}>
          <span className={shared.kpiScoreIcon}>❤️</span>
          <span className={shared.kpiScoreValue}>{health.score}</span>
          <span className={shared.kpiScoreLabel}>/100</span>
        </div>
        <div className={shared.kpiBars}>
          {bars.map((b) => (
            <div key={b.label} className={shared.kpiBarRow}>
              <div className={shared.kpiBarMeta}>
                <span>{b.label}</span>
                <span>{b.pct}%</span>
              </div>
              <div className={shared.progressTrack}>
                <div className={shared.progressFill} style={{ width: `${b.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {expanded && (
        <table className={shared.table} style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th>Event</th>
              <th>KPI / Deliverables</th>
            </tr>
          </thead>
          <tbody>
            {health.perEvent.map((row) => (
              <tr key={row.eventId}>
                <td>{row.href ? <Link href={row.href}>{row.label}</Link> : row.label}</td>
                <td>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className={shared.aiBlock}>
        <div className={shared.aiBlockTitle}>AI narrative</div>
        {generating ? (
          <p style={{ color: 'var(--text2)', fontSize: 14 }}>Generating insights…</p>
        ) : aiSummary?.narrative || aiSummary?.bullets?.length ? (
          <>
            {aiSummary.narrative && <p style={{ marginBottom: 12, color: 'var(--text2)' }}>{aiSummary.narrative}</p>}
            {aiSummary.bullets?.length > 0 && (
              <ul className={shared.aiList}>
                {aiSummary.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            )}
            {aiSummary.atRisk?.length > 0 && (
              <>
                <div className={shared.aiBlockTitle} style={{ marginTop: 16 }}>
                  At risk
                </div>
                <ul className={shared.aiList}>
                  {aiSummary.atRisk.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <p style={{ color: 'var(--text3)', fontSize: 14 }}>
            Click &quot;Generate AI insights&quot; in the header to create a KPI narrative for this month.
          </p>
        )}
      </div>
    </section>
  );
});

export default KpiSection;
