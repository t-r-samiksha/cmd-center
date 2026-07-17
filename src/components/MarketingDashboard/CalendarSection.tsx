'use client';

import React, { useMemo } from 'react';
import InteractiveCalendar from '@/views/MarketingDashboard/components/InteractiveCalendar';
import shared from './MarketingDashboard.shared.module.css';
import type { MarketingInitiative } from '@/lib/useMarketingInitiatives';
import { resolveEventMode } from '@/lib/eventMode';

interface Props {
  initiatives: MarketingInitiative[];
  selectedMonth: string;
}

export default function CalendarSection({ initiatives, selectedMonth }: Props) {
  const calendarEvents = useMemo(
    () =>
      initiatives
        .filter((i) => i.kind === 'event' && i.date)
        .map((e) => ({
          id: e.id,
          name: e.name,
          date: e.date!.split('T')[0],
          location: e.city || e.location || 'TBA',
          collaborators: e.collaborations || 'None',
          type: e.eventType || resolveEventMode(e.raw),
          lumaLink: (e.raw.eventLink as string) || (e.raw.if6 as string) || '',
          phase: e.phase,
        })),
    [initiatives]
  );

  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Calendar</h2>
          <p className={shared.sectionSub}>Events in filtered month</p>
        </div>
      </div>
      <InteractiveCalendar events={calendarEvents} selectedMonth={selectedMonth} />
    </section>
  );
}
