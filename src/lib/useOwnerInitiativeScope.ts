'use client';

import { useEffect, useMemo, useState } from 'react';
import { useEvents } from './useEvents';
import { usePrograms } from './usePrograms';
import { useCampaigns } from './useCampaigns';
import { useSales } from './useSales';
import type { TeamMember } from './teamMemberUtils';
import {
  buildOwnerScopeItems,
  type InitiativeStagesCatalog,
  type OwnerScopeItem,
} from './ownerInitiativeScope';
import {
  loadInitiativeTemplatesAndStages,
  syncParentTaskCategoriesFromTemplate,
} from './templateTaskCategories';
import type { MarketingParent } from './marketingTasks';
import { calendarToday } from './taskDashboard';

export function useOwnerInitiativeScope(
  userEmail: string,
  members: TeamMember[],
  month: string
): { items: OwnerScopeItem[]; loading: boolean } {
  const { events, loading: eventsLoading } = useEvents();
  const { programs, loading: programsLoading } = usePrograms();
  const { campaigns, loading: campaignsLoading } = useCampaigns();
  const { sales, loading: salesLoading } = useSales();
  const [catalog, setCatalog] = useState<InitiativeStagesCatalog | null>(null);
  const [templatesByKind, setTemplatesByKind] = useState<
    Awaited<ReturnType<typeof loadInitiativeTemplatesAndStages>>['templates'] | null
  >(null);
  const [catalogLoading, setCatalogLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    loadInitiativeTemplatesAndStages()
      .then((data) => {
        if (!cancelled) {
          setCatalog(data.stages);
          setTemplatesByKind(data.templates);
        }
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const enrichParent = (
    parent: MarketingParent,
    kind: 'event' | 'program' | 'campaign' | 'sales'
  ): MarketingParent => {
    if (!catalog || !templatesByKind) return parent;
    const synced = syncParentTaskCategoriesFromTemplate(
      parent,
      templatesByKind[kind],
      catalog[kind]
    );
    return synced.changed ? { ...parent, detailedTasks: synced.tasks } : parent;
  };

  const items = useMemo(() => {
    if (!catalog || !templatesByKind || !userEmail) return [];
    const parents = [
      ...events.map((parent) => ({
        kind: 'event' as const,
        entityKind: 'event' as const,
        parent: enrichParent(parent as MarketingParent, 'event'),
      })),
      ...programs.map((parent) => ({
        kind: 'program' as const,
        entityKind: 'program' as const,
        parent: enrichParent(parent as MarketingParent, 'program'),
      })),
      ...campaigns.map((parent) => ({
        kind: 'campaign' as const,
        entityKind: 'campaign' as const,
        parent: enrichParent(parent as MarketingParent, 'campaign'),
      })),
      ...sales.map((parent) => ({
        kind: 'sales' as const,
        entityKind: 'sales' as const,
        parent: enrichParent(parent as MarketingParent, 'sales'),
      })),
    ];
    return buildOwnerScopeItems(
      parents,
      catalog,
      userEmail,
      members,
      month,
      calendarToday()
    );
  }, [
    catalog,
    userEmail,
    members,
    month,
    templatesByKind,
    events,
    programs,
    campaigns,
    sales,
  ]);

  const loading =
    eventsLoading ||
    programsLoading ||
    campaignsLoading ||
    salesLoading ||
    catalogLoading;

  return { items, loading };
}
