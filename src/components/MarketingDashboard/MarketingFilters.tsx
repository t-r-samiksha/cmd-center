'use client';

import React from 'react';
import type { MarketingFilters as Filters } from '@/lib/marketingAggregations';
import type { InitiativeKind } from '@/lib/marketingInitiatives';
import styles from './MarketingFilters.module.css';

interface Props {
  filters: Filters;
  locations: string[];
  eventTypes: string[];
  stages: { id: string; name: string }[];
  onChange: (patch: Partial<Filters>) => void;
}

export default function MarketingFiltersBar({
  filters,
  locations,
  eventTypes,
  stages,
  onChange,
}: Props) {
  return (
    <div className={styles.bar}>
      <select
        className={styles.select}
        value={filters.initiativeType}
        onChange={(e) => onChange({ initiativeType: e.target.value as InitiativeKind | 'all' })}
        aria-label="Initiative type"
      >
        <option value="all">All types</option>
        <option value="event">Events</option>
        <option value="program">Programs</option>
        <option value="campaign">Campaigns</option>
      </select>

      <select
        className={styles.select}
        value={filters.location}
        onChange={(e) => onChange({ location: e.target.value })}
        aria-label="Location"
      >
        <option value="all">All locations</option>
        {locations.map((loc) => (
          <option key={loc} value={loc}>
            {loc}
          </option>
        ))}
      </select>

      <select
        className={styles.select}
        value={filters.eventType}
        onChange={(e) => onChange({ eventType: e.target.value })}
        aria-label="Event type"
      >
        <option value="all">All event types</option>
        {eventTypes.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>

      <select
        className={styles.select}
        value={filters.phase}
        onChange={(e) => onChange({ phase: e.target.value })}
        aria-label="Stage"
      >
        <option value="all">All stages</option>
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </div>
  );
}
