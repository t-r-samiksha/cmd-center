'use client';

import React from 'react';
import Link from 'next/link';
import shared from './MarketingDashboard.shared.module.css';
import { RANKING_WEIGHTS, type RankedEvent } from '@/lib/marketingAggregations';

interface Props {
  rankings: RankedEvent[];
}

export default function RankingSection({ rankings }: Props) {
  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Event performance ranking</h2>
          <p className={shared.sectionSub}>Events with Luma data only, sorted by composite score</p>
        </div>
      </div>

      {rankings.length === 0 ? (
        <div className={shared.emptyState}>
          No events with Luma data in this month. Link Luma IDs and sync to enable ranking.
        </div>
      ) : (
        <table className={shared.table}>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Event</th>
              <th>Score</th>
              <th>Registrations</th>
              <th>Attendance</th>
              <th>Show rate</th>
              <th>Feedback</th>
            </tr>
          </thead>
          <tbody>
            {rankings.map((row) => (
              <tr key={row.eventId}>
                <td>{row.rank}</td>
                <td>
                  <Link href={row.href}>{row.name}</Link>
                </td>
                <td>
                  <strong>{row.score}</strong>
                </td>
                <td>{row.registrations}</td>
                <td>{row.attendance}</td>
                <td>{row.showRate}%</td>
                <td style={{ maxWidth: 200 }}>{row.feedbackSnippet || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className={shared.formulaFooter}>
        Ranking formula: Show rate {RANKING_WEIGHTS.showRate * 100}% · KPI hit {RANKING_WEIGHTS.kpi * 100}% ·
        Registrations (normalized) {RANKING_WEIGHTS.registrations * 100}% · Deliverables{' '}
        {RANKING_WEIGHTS.deliverables * 100}%
      </div>
    </section>
  );
}
