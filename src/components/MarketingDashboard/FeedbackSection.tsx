'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import shared from './MarketingDashboard.shared.module.css';
import type { MarketingFeedbackSummary } from '@/lib/marketingInsights';

interface Props {
  summary: MarketingFeedbackSummary | null;
  generating: boolean;
}

export default function FeedbackSection({ summary, generating }: Props) {
  const [showSources, setShowSources] = useState(false);

  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Feedback summary</h2>
          <p className={shared.sectionSub}>AI synthesis of attendee feedback</p>
        </div>
        {summary?.sources?.length ? (
          <button type="button" className={shared.linkBtn} onClick={() => setShowSources((s) => !s)}>
            {showSources ? 'Hide sources' : 'View sources'}
          </button>
        ) : null}
      </div>

      {generating ? (
        <div className={shared.emptyState}>Generating feedback summary…</div>
      ) : summary?.loved?.length || summary?.complaints?.length ? (
        <div className={shared.aiColumns}>
          <div>
            <div className={shared.aiBlockTitle}>What people loved ❤️</div>
            <ul className={shared.aiList}>
              {(summary.loved || []).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className={shared.aiBlockTitle}>Common complaints ⚠️</div>
            <ul className={shared.aiList}>
              {(summary.complaints || []).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className={shared.emptyState}>
          No cached feedback summary. Use &quot;Generate AI insights&quot; after events have feedback text.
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
