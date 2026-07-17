import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc } from '@/lib/fs';
import { db } from './firebase';
import { useEvents } from './useEvents';
import { usePrograms } from './usePrograms';
import { useCampaigns } from './useCampaigns';
import { useSales } from './useSales';
import type { CommandTask } from '@/types/task';
import type { TeamMember } from './useTeamRoster';
import {
  flattenMarketingTasks,
  isFullMarketingCommandTask,
  parseMarketingTaskId,
  patchMarketingDetailedTask,
  type MarketingDetailedTask,
  type MarketingParent,
} from './marketingTasks';
import {
  applyCommandPatchToDetailed,
  appendMarketingTaskActivity,
  buildMarketingTaskActivity,
} from './marketingTaskSync';
import {
  isFullMarketingDetailedTask,
  upgradeLegacyMarketingDetailedTask,
  upgradeParentDetailedTasks,
} from './marketingTaskFields';
import {
  loadInitiativeTemplatesAndStages,
  syncParentTaskCategoriesFromTemplate,
  type InitiativeStagesByKind,
  type InitiativeTemplatesByKind,
} from './templateTaskCategories';
import { enrichCommandTaskCategories } from './enrichCommandTaskCategories';
import { useAvengersMode } from './avengers-mode-context';
import { useAuth } from './auth-context';
import { computeInitiativePhase } from './eventStageProgress';

async function loadStagesMap(docId: string): Promise<Record<string, string>> {
  const snap = await getDoc(doc(db, 'settings', docId));
  if (!snap.exists() || !Array.isArray(snap.data().stages)) return {};
  const map: Record<string, string> = {};
  snap.data().stages.forEach((s: { id: string; name: string }) => {
    map[s.id] = s.name;
  });
  return map;
}

function statusActivityText(patch: Partial<CommandTask>, existing: CommandTask): string | null {
  if (patch.status === undefined || patch.status === existing.status) return null;
  return `changed status to ${patch.status}`;
}

export function useMarketingTasks(teamMembers: TeamMember[]) {
  const { user } = useAuth();
  const { displayMemberName } = useAvengersMode();
  const { events, loading: eventsLoading, updateEvent } = useEvents();
  const { programs, loading: programsLoading, updateProgram } = usePrograms();
  const { campaigns, loading: campaignsLoading, updateCampaign } = useCampaigns();
  const { sales, loading: salesLoading, updateSale } = useSales();
  const [stagesMap, setStagesMap] = useState<Record<string, string>>({});
  const [templatesByKind, setTemplatesByKind] =
    useState<InitiativeTemplatesByKind | null>(null);
  const [stagesByKind, setStagesByKind] =
    useState<InitiativeStagesByKind | null>(null);
  const migratedParentsRef = useRef(new Set<string>());
  const categorySyncedParentsRef = useRef(new Set<string>());

  useEffect(() => {
    Promise.all([
      loadStagesMap('event_stages'),
      loadStagesMap('program_template'),
      loadStagesMap('campaign_template'),
      loadStagesMap('sales_template'),
    ])
      .then(([eventStages, programStages, campaignStages, salesStages]) => {
        setStagesMap({ ...eventStages, ...programStages, ...campaignStages, ...salesStages });
      })
      .catch(console.error);

    loadInitiativeTemplatesAndStages()
      .then(({ templates, stages }) => {
        setTemplatesByKind(templates);
        setStagesByKind(stages);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (eventsLoading || programsLoading || campaignsLoading || salesLoading) {
      return;
    }

    const parents: Array<{
      key: string;
      parent: MarketingParent;
      update: (id: string, data: { detailedTasks: MarketingDetailedTask[] }) => Promise<void>;
    }> = [
      ...events.map((e) => ({
        key: `event:${e.id}`,
        parent: e as MarketingParent,
        update: updateEvent,
      })),
      ...programs.map((p) => ({
        key: `program:${p.id}`,
        parent: p as MarketingParent,
        update: updateProgram,
      })),
      ...campaigns.map((c) => ({
        key: `campaign:${c.id}`,
        parent: c as MarketingParent,
        update: updateCampaign,
      })),
      ...sales.map((s) => ({
        key: `sales:${s.id}`,
        parent: s as MarketingParent,
        update: updateSale,
      })),
    ];

    void (async () => {
      for (const entry of parents) {
        if (migratedParentsRef.current.has(entry.key)) continue;
        const tasks = entry.parent.detailedTasks || [];
        if (!tasks.some((t) => !isFullMarketingDetailedTask(t))) continue;

        const upgraded = upgradeParentDetailedTasks(entry.parent);
        await entry.update(entry.parent.id, { detailedTasks: upgraded });
        migratedParentsRef.current.add(entry.key);
      }
    })().catch(console.error);
  }, [
    events,
    programs,
    campaigns,
    sales,
    eventsLoading,
    programsLoading,
    campaignsLoading,
    salesLoading,
    updateEvent,
    updateProgram,
    updateCampaign,
    updateSale,
  ]);

  useEffect(() => {
    if (
      eventsLoading ||
      programsLoading ||
      campaignsLoading ||
      salesLoading ||
      !templatesByKind ||
      !stagesByKind
    ) {
      return;
    }

    const parents: Array<{
      key: string;
      kind: 'event' | 'program' | 'campaign' | 'sales';
      parent: MarketingParent;
      update: (id: string, data: { detailedTasks: MarketingDetailedTask[] }) => Promise<void>;
    }> = [
      ...events.map((e) => ({
        key: `event:${e.id}`,
        kind: 'event' as const,
        parent: e as MarketingParent,
        update: updateEvent,
      })),
      ...programs.map((p) => ({
        key: `program:${p.id}`,
        kind: 'program' as const,
        parent: p as MarketingParent,
        update: updateProgram,
      })),
      ...campaigns.map((c) => ({
        key: `campaign:${c.id}`,
        kind: 'campaign' as const,
        parent: c as MarketingParent,
        update: updateCampaign,
      })),
      ...sales.map((s) => ({
        key: `sales:${s.id}`,
        kind: 'sales' as const,
        parent: s as MarketingParent,
        update: updateSale,
      })),
    ];

    void (async () => {
      for (const entry of parents) {
        if (categorySyncedParentsRef.current.has(entry.key)) continue;
        const synced = syncParentTaskCategoriesFromTemplate(
          entry.parent,
          templatesByKind[entry.kind],
          stagesByKind[entry.kind]
        );
        if (!synced.changed) {
          categorySyncedParentsRef.current.add(entry.key);
          continue;
        }
        await entry.update(entry.parent.id, { detailedTasks: synced.tasks });
        categorySyncedParentsRef.current.add(entry.key);
      }
    })().catch(console.error);
  }, [
    events,
    programs,
    campaigns,
    sales,
    eventsLoading,
    programsLoading,
    campaignsLoading,
    salesLoading,
    templatesByKind,
    stagesByKind,
    updateEvent,
    updateProgram,
    updateCampaign,
    updateSale,
  ]);

  const enrichedParents = useMemo(() => {
    if (!templatesByKind || !stagesByKind) {
      return {
        events: events as MarketingParent[],
        programs: programs as MarketingParent[],
        campaigns: campaigns as MarketingParent[],
        sales: sales as MarketingParent[],
      };
    }
    const enrich = (
      list: MarketingParent[],
      kind: 'event' | 'program' | 'campaign' | 'sales'
    ) =>
      list.map((parent) => {
        const synced = syncParentTaskCategoriesFromTemplate(
          parent,
          templatesByKind[kind],
          stagesByKind[kind]
        );
        return synced.changed ? { ...parent, detailedTasks: synced.tasks } : parent;
      });
    return {
      events: enrich(events as MarketingParent[], 'event'),
      programs: enrich(programs as MarketingParent[], 'program'),
      campaigns: enrich(campaigns as MarketingParent[], 'campaign'),
      sales: enrich(sales as MarketingParent[], 'sales'),
    };
  }, [events, programs, campaigns, sales, templatesByKind, stagesByKind]);

  const marketingTasks = useMemo(() => {
    const flattened = flattenMarketingTasks(
      enrichedParents.events,
      enrichedParents.programs,
      enrichedParents.campaigns,
      enrichedParents.sales,
      teamMembers,
      stagesMap
    );
    return enrichCommandTaskCategories(flattened, stagesByKind);
  }, [enrichedParents, teamMembers, stagesMap, stagesByKind]);

  const findParent = useCallback(
    (parsed: NonNullable<ReturnType<typeof parseMarketingTaskId>>) => {
      if (parsed.type === 'event') {
        return events.find((e) => e.id === parsed.parentId) as MarketingParent | undefined;
      }
      if (parsed.type === 'program') {
        return programs.find((p) => p.id === parsed.parentId) as MarketingParent | undefined;
      }
      if (parsed.type === 'campaign') {
        return campaigns.find((c) => c.id === parsed.parentId) as MarketingParent | undefined;
      }
      if (parsed.type === 'sales') {
        return sales.find((s) => s.id === parsed.parentId) as MarketingParent | undefined;
      }
      return undefined;
    },
    [events, programs, campaigns, sales]
  );

  const persistDetailedTasks = useCallback(
    async (
      parsed: NonNullable<ReturnType<typeof parseMarketingTaskId>>,
      updatedTasks: MarketingDetailedTask[],
      options?: { syncPhase?: boolean }
    ) => {
      const parent = findParent(parsed);
      const payload: {
        detailedTasks: MarketingDetailedTask[];
        phase?: string;
      } = { detailedTasks: updatedTasks };

      if (options?.syncPhase && parent && stagesByKind) {
        const stages = stagesByKind[parsed.type] || [];
        const nextPhase = computeInitiativePhase(
          parent as { skippedStages?: string[]; phase?: string },
          stages,
          updatedTasks
        );
        const currentPhase = String((parent as { phase?: string }).phase || 'p1');
        if (nextPhase !== currentPhase) {
          payload.phase = nextPhase;
        }
      }

      if (parsed.type === 'event') {
        await updateEvent(parsed.parentId, payload);
      } else if (parsed.type === 'program') {
        await updateProgram(parsed.parentId, payload);
      } else if (parsed.type === 'campaign') {
        await updateCampaign(parsed.parentId, payload);
      } else if (parsed.type === 'sales') {
        await updateSale(parsed.parentId, payload);
      }
    },
    [findParent, stagesByKind, updateCampaign, updateEvent, updateProgram, updateSale]
  );

  const updateMarketingTask = useCallback(
    async (taskId: string, patch: Partial<CommandTask>, actorName?: string) => {
      const parsed = parseMarketingTaskId(taskId);
      if (!parsed) throw new Error('Not a marketing task');

      const parent = findParent(parsed);
      if (!parent) throw new Error('Source parent not found');

      const existing = (parent.detailedTasks || []).find(
        (t) => t.id === parsed.taskId
      ) as MarketingDetailedTask | undefined;
      if (!existing) throw new Error('Marketing task not found');

      const upgradedExisting = upgradeLegacyMarketingDetailedTask(existing, parent);
      const flattened = marketingTasks.find((t) => t.id === taskId);
      const actor = actorName || user?.displayName || user?.email || 'System';

      const detailedPatch = applyCommandPatchToDetailed(
        upgradedExisting,
        patch,
        parent,
        teamMembers,
        displayMemberName
      );

      if (flattened) {
        const activityEntries = [];
        const statusText = statusActivityText(patch, flattened);
        if (statusText) activityEntries.push(buildMarketingTaskActivity(statusText, actor));
        if (patch.title !== undefined && patch.title !== flattened.title) {
          activityEntries.push(buildMarketingTaskActivity('updated title', actor));
        }
        if (
          patch.comments !== undefined &&
          patch.comments.length > (flattened.comments?.length || 0)
        ) {
          activityEntries.push(buildMarketingTaskActivity('added comment', actor));
        }
        if (activityEntries.length) {
          detailedPatch.activity = appendMarketingTaskActivity(upgradedExisting, activityEntries);
        }
      }

      const updatedTasks = patchMarketingDetailedTask(parent, parsed.taskId, {
        ...upgradedExisting,
        ...detailedPatch,
        taskVersion: upgradedExisting.taskVersion,
      });

      await persistDetailedTasks(parsed, updatedTasks, {
        syncPhase: patch.status !== undefined,
      });
    },
    [
      findParent,
      teamMembers,
      displayMemberName,
      marketingTasks,
      user,
      persistDetailedTasks,
    ]
  );

  const moveMarketingTask = useCallback(
    async (taskId: string, columnId: string) => {
      await updateMarketingTask(taskId, { status: columnId });
    },
    [updateMarketingTask]
  );

  const addMarketingComment = useCallback(
    async (taskId: string, text: string, author: string) => {
      const task = marketingTasks.find((t) => t.id === taskId);
      if (!task || !isFullMarketingCommandTask(task)) {
        throw new Error('Comments are only available on new marketing tasks');
      }
      const comment = {
        id: Math.random().toString(36).slice(2, 11),
        author,
        text: text.trim(),
        at: new Date().toISOString(),
      };
      await updateMarketingTask(
        taskId,
        { comments: [...(task.comments || []), comment] },
        author
      );
    },
    [marketingTasks, updateMarketingTask]
  );

  return {
    marketingTasks,
    loading: eventsLoading || programsLoading || campaignsLoading || salesLoading,
    updateMarketingTask,
    moveMarketingTask,
    addMarketingComment,
  };
}
