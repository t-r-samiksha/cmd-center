'use client';

import React from 'react';
import BreakdownMetric from './BreakdownMetric';
import shared from './MarketingDashboard.shared.module.css';
import type { LumaAggregate } from '@/lib/marketingAggregations';

interface Props {
  luma: LumaAggregate;
}

export default function LumaSection({ luma }: Props) {
  return (
    <section className={`${shared.section} ${shared.sectionFill}`}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Luma analytics</h2>
          <p className={shared.sectionSub}>
            {luma.lastSyncedAt
              ? `Last sync ${new Date(luma.lastSyncedAt).toLocaleString()}`
              : 'Use Sync Luma in header'}
          </p>
        </div>
      </div>
      <div
        className={`${shared.metricGrid} ${shared.metricGridTight}`}
        style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}
      >
        <BreakdownMetric
          label="Registered"
          value={luma.registered}
          breakdown={luma.breakdownRegistered}
          icon="📝"
        />
        <BreakdownMetric
          label="Checked in"
          value={luma.attended}
          breakdown={luma.breakdownAttended}
          icon="✅"
        />
        <BreakdownMetric
          label="Avg show rate"
          value={luma.avgShowRate != null ? `${luma.avgShowRate}%` : '—'}
          breakdown={luma.breakdownShowRate}
          icon="📊"
        />
        <BreakdownMetric
          label="Pending"
          value={luma.pending}
          icon="⏳"
        />
        <BreakdownMetric
          label="Waitlist"
          value={luma.waitlist}
          icon="📋"
        />
        <BreakdownMetric
          label="Approved"
          value={luma.approved}
          icon="👍"
        />
      </div>
    </section>
  );
}
