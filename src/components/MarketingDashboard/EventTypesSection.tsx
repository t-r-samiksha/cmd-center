'use client';

import React from 'react';
import shared from './MarketingDashboard.shared.module.css';
import type { EventTypeAggregate } from '@/lib/marketingAggregations';

interface Props {
  types: EventTypeAggregate[];
  activeType: string;
  onTypeClick: (type: string) => void;
}

export default function EventTypesSection({ types, activeType, onTypeClick }: Props) {
  const max = Math.max(...types.map((t) => t.count), 1);
  const total = types.reduce((s, t) => s + t.count, 0);

  return (
    <section className={`${shared.section} ${shared.sectionFill}`}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Event types</h2>
          <p className={shared.sectionSub}>{total} initiatives by type</p>
        </div>
      </div>
      {types.length === 0 ? (
        <div className={`${shared.sectionBody} ${shared.emptyState}`}>No event types in filtered set.</div>
      ) : (
        <div className={`${shared.sectionBody} ${shared.typeBars}`}>
          {types.map((t) => (
            <button
              key={t.type}
              type="button"
              className={shared.typeBarRow}
              style={{
                opacity: activeType === 'all' || activeType === t.type ? 1 : 0.5,
              }}
              onClick={() => onTypeClick(t.type)}
            >
              <span className={shared.typeBarLabel}>{t.type}</span>
              <div className={shared.typeBarTrack}>
                <div
                  className={shared.typeBarFill}
                  style={{ width: `${Math.round((t.count / max) * 100)}%` }}
                />
              </div>
              <span className={shared.typeBarCount}>{t.count}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
