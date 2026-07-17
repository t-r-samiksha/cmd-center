'use client';

import { useMemo } from 'react';
import { useEvents } from '@/lib/useEvents';
import { usePrograms } from '@/lib/usePrograms';
import { useCampaigns } from '@/lib/useCampaigns';
import { itemsInMonth } from '@/lib/commandAggregations';
import {
  normalizeMarketingRow,
  type InitiativeKind,
  type MarketingInitiative,
} from '@/lib/marketingInitiatives';

export type { InitiativeKind, MarketingInitiative };
export { toCommandEvent } from '@/lib/marketingInitiatives';

export function useMarketingInitiatives(month: string) {
  const { events, loading: eventsLoading } = useEvents();
  const { programs, loading: programsLoading } = usePrograms();
  const { campaigns, loading: campaignsLoading } = useCampaigns();

  const allInitiatives = useMemo(() => {
    const normalized: MarketingInitiative[] = [
      ...events.map((e) => normalizeMarketingRow(e as Record<string, unknown>, 'event')),
      ...programs.map((p) => normalizeMarketingRow(p as Record<string, unknown>, 'program')),
      ...campaigns.map((c) => normalizeMarketingRow(c as Record<string, unknown>, 'campaign')),
    ];
    return normalized;
  }, [events, programs, campaigns]);

  const monthInitiatives = useMemo(
    () =>
      allInitiatives.filter((item) =>
        itemsInMonth([{ date: item.date, createdAt: item.createdAt }], month).length > 0
      ),
    [allInitiatives, month]
  );

  const eventInitiatives = useMemo(
    () => monthInitiatives.filter((i) => i.kind === 'event'),
    [monthInitiatives]
  );

  return {
    allInitiatives,
    monthInitiatives,
    eventInitiatives,
    events,
    loading: eventsLoading || programsLoading || campaignsLoading,
    refetchEvents: () => {},
  };
}
