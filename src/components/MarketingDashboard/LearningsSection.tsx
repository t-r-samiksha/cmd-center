'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import shared from './MarketingDashboard.shared.module.css';
import type { MarketingLearningsSummary } from '@/lib/marketingInsights';

interface Props {
  summary: MarketingLearningsSummary | null;
  generating: boolean;
}

export default function LearningsSection({ summary, generating }: Props) {
  const [showSources, setShowSources] = useState(false);

  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Key learnings</h2>
          <p className={shared.sectionSub}>AI-extracted insights from retrospectives</p>
        </div>
        {summary?.sources?.length ? (
          <button type="button" className={shared.linkBtn} onClick={() => setShowSources((s) => !s)}>
            {showSources ? 'Hide sources' : 'View sources'}
          </button>
        ) : null}
      </div>

      {generating ? (
        <div className={shared.emptyState}>Generating learnings…</div>
      ) : summary?.learnings?.length ? (
        <ul className={shared.aiList}>
          {summary.learnings.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      ) : (
        <div className={shared.emptyState}>
          No cached learnings. Add event learnings in Event Board, then generate AI insights.
        </div>
      )}

      {showSources && summary?.sources?.length ? (
        <ul className={shared.aiList} style={{ marginTop: 16 }}>
          {summary.sources.map((s) => (
            <li key={s.eventId}>
              <Link href={s.href}>{s.name}</Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
