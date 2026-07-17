'use client';

import React from 'react';
import BreakdownMetric from './BreakdownMetric';
import shared from './MarketingDashboard.shared.module.css';
import type { BudgetAggregate, LumaAggregate } from '@/lib/marketingAggregations';
import type { BreakdownLine } from '@/lib/marketingAggregations';

interface Props {
  initiativeCount: number;
  initiativeBreakdown: BreakdownLine[];
  luma: LumaAggregate;
  budget: BudgetAggregate;
  kpiHealthScore: number;
}

function formatInr(n: number) {
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  return `₹${n.toLocaleString('en-IN')}`;
}

export default function AtAGlanceSection({
  initiativeCount,
  initiativeBreakdown,
  luma,
  budget,
  kpiHealthScore,
}: Props) {
  return (
    <section className={shared.section}>
      <div className={shared.metricGrid} style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
        <BreakdownMetric
          label="Initiatives"
          value={initiativeCount}
          icon="📅"
          breakdown={initiativeBreakdown}
        />
        <BreakdownMetric
          label="Registrations"
          value={luma.registered}
          subValue={luma.eventsWithLuma ? `${luma.eventsWithLuma} events with Luma` : 'No Luma data'}
          icon="👥"
          iconClass={shared.iconGreen}
          breakdown={luma.breakdownRegistered}
        />
        <BreakdownMetric
          label="Attendees"
          value={luma.attended}
          subValue={luma.avgShowRate != null ? `${luma.avgShowRate}% show rate` : undefined}
          icon="✓"
          iconClass={shared.iconPurple}
          breakdown={luma.breakdownAttended}
        />
        <BreakdownMetric
          label="Budget used"
          value={formatInr(budget.totalSpent)}
          subValue={`${budget.utilizationPct}% of ${formatInr(budget.totalBudget)}`}
          icon="💰"
          iconClass={shared.iconAmber}
          breakdown={budget.breakdown}
          formatValue={(v) => (typeof v === 'number' ? formatInr(v) : String(v))}
        />
        <BreakdownMetric
          label="KPI health"
          value={kpiHealthScore}
          subValue={kpiHealthScore >= 70 ? 'Healthy' : kpiHealthScore >= 50 ? 'Needs attention' : 'At risk'}
          icon="❤️"
          iconClass={shared.iconCoral}
        />
      </div>
    </section>
  );
}
