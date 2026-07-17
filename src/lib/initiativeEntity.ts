export type InitiativeEntityKind = 'event' | 'program' | 'campaign' | 'sales';

export const DEFAULT_CAMPAIGN_STAGES = [
  { id: 'p1', name: 'Planning and setup', icon: '📝' },
  { id: 'p2', name: 'Data collection', icon: '📊' },
  { id: 'p3', name: 'Content writing', icon: '✍️' },
  { id: 'p4', name: 'Review', icon: '👀' },
  { id: 'p5', name: 'Run the campaign', icon: '🚀' },
  { id: 'p6', name: 'Outcome analysis', icon: '📈' },
];

export const DEFAULT_CAMPAIGN_STAGES_LIST = DEFAULT_CAMPAIGN_STAGES.map(({ id, name }) => ({
  id,
  name,
}));

export const DEFAULT_CAMPAIGN_TEMPLATE = [
  { id: 'c1', stageId: 'p1', title: 'Define campaign goals and audience', source: 'Internal', owner: '' },
  { id: 'c2', stageId: 'p1', title: 'Set timeline and owners', source: 'Internal', owner: '' },
  { id: 'c3', stageId: 'p2', title: 'Collect target data and lists', source: 'Internal', owner: '' },
  { id: 'c4', stageId: 'p3', title: 'Draft campaign content', source: 'Internal', owner: '' },
  { id: 'c5', stageId: 'p4', title: 'Internal review and approvals', source: 'Internal', owner: '' },
  { id: 'c6', stageId: 'p5', title: 'Launch and monitor campaign', source: 'Internal', owner: '' },
  { id: 'c7', stageId: 'p6', title: 'Analyze results and document learnings', source: 'Internal', owner: '' },
];

export const DEFAULT_PROGRAM_TEMPLATE = [
  { id: 'p1', stageId: 'p1', title: 'Define target audience', source: 'Internal', owner: '' },
  { id: 'p2', stageId: 'p2', title: 'Monitor session engagement', source: 'Internal', owner: '' },
  { id: 'p3', stageId: 'p3', title: 'Collect testimonials', source: 'Internal', owner: '' },
];

export const DEFAULT_SALES_STAGES = [
  { id: 'p1', name: 'Planning and setup', icon: '📝' },
  { id: 'p2', name: 'Lead research', icon: '🔍' },
  { id: 'p3', name: 'Outreach', icon: '📧' },
  { id: 'p4', name: 'Negotiation', icon: '🤝' },
  { id: 'p5', name: 'Close deal', icon: '✅' },
  { id: 'p6', name: 'Outcome analysis', icon: '📈' },
];

export const DEFAULT_SALES_STAGES_LIST = DEFAULT_SALES_STAGES.map(({ id, name }) => ({
  id,
  name,
}));

export const DEFAULT_SALES_TEMPLATE = [
  { id: 's1', stageId: 'p1', title: 'Define campaign goals and target account', source: 'Internal', owner: '' },
  { id: 's2', stageId: 'p1', title: 'Set timeline and owners', source: 'Internal', owner: '' },
  { id: 's3', stageId: 'p2', title: 'Research leads and stakeholders', source: 'Internal', owner: '' },
  { id: 's4', stageId: 'p3', title: 'Run outreach sequence', source: 'Internal', owner: '' },
  { id: 's5', stageId: 'p4', title: 'Negotiate terms and pricing', source: 'Internal', owner: '' },
  { id: 's6', stageId: 'p5', title: 'Close and hand off', source: 'Internal', owner: '' },
  { id: 's7', stageId: 'p6', title: 'Review win/loss and document learnings', source: 'Internal', owner: '' },
];

export const INITIATIVE_ENTITY_CONFIG = {
  event: {
    collection: 'events' as const,
    stagesSettingsDoc: 'event_stages',
    templateSettingsDoc: 'event_template',
    templateTasksField: 'tasks' as const,
    listRoute: '/events',
    detailRoutePrefix: '/events',
    listViewStorageKey: 'eventListViewMode',
    listViewChangeEvent: 'eventListViewChange',
    dragDataKey: 'eventId',
    deletedTasksCollection: 'events_tasks',
    parentTaskIdField: 'parentEventId',
    usesBundledTemplate: false,
    showLumaAnalytics: true,
    defaultTypeLabel: null,
    loadingDetail: 'Loading marketing initiative...',
    loadingList: 'Loading events...',
    listTitle: 'Event Marketing Initiatives',
    listSubtitle: 'Track progress, update statuses, and edit event data inline',
    entityTag: 'Marketing event',
    detailsTabLabel: 'Event Details',
    budgetTabTitle: 'Event Budget',
    roadmapDateLabel: 'Event Date',
    newTaskTitle: 'New marketing task',
    createToast: 'Marketing initiative created',
    updateToast: 'Marketing updated',
    archiveTitle: 'Archive Marketing',
    archiveMessage: 'Are you ABSOLUTELY sure? This action will archive the initiative.',
    archiveToast: 'Marketing archived',
    columnRenameToast: 'Column renamed',
    lumaSyncEntityType: 'event' as const,
  },
  program: {
    collection: 'programs' as const,
    stagesSettingsDoc: 'program_template',
    templateSettingsDoc: 'program_template',
    templateTasksField: 'template' as const,
    listRoute: '/programs',
    detailRoutePrefix: '/programs',
    listViewStorageKey: 'programListViewMode',
    listViewChangeEvent: 'programListViewChange',
    dragDataKey: 'programId',
    deletedTasksCollection: 'programs_tasks',
    parentTaskIdField: 'parentProgramId',
    usesBundledTemplate: true,
    showLumaAnalytics: false,
    defaultTypeLabel: 'Platform event',
    loadingDetail: 'Loading platform event...',
    loadingList: 'Loading platform events...',
    listTitle: 'Platform Event Initiatives',
    listSubtitle: 'Track progress, update statuses, and edit platform event data inline',
    entityTag: 'Platform event',
    detailsTabLabel: 'Event Details',
    budgetTabTitle: 'Event Budget',
    roadmapDateLabel: 'Event Date',
    newTaskTitle: 'New platform event task',
    createToast: 'Platform event created',
    updateToast: 'Platform event updated',
    archiveTitle: 'Archive platform event',
    archiveMessage: 'Are you ABSOLUTELY sure? This will archive this platform event.',
    archiveToast: 'Platform event archived',
    columnRenameToast: 'Column renamed',
    lumaSyncEntityType: 'program' as const,
  },
  campaign: {
    collection: 'campaigns' as const,
    stagesSettingsDoc: 'campaign_template',
    templateSettingsDoc: 'campaign_template',
    templateTasksField: 'template' as const,
    listRoute: '/campaigns',
    detailRoutePrefix: '/campaigns',
    listViewStorageKey: 'campaignListViewMode',
    listViewChangeEvent: 'campaignListViewChange',
    dragDataKey: 'campaignId',
    deletedTasksCollection: 'campaigns_tasks',
    parentTaskIdField: 'parentCampaignId',
    usesBundledTemplate: true,
    showLumaAnalytics: false,
    defaultTypeLabel: 'Campaign',
    loadingDetail: 'Loading campaign...',
    loadingList: 'Loading campaigns...',
    listTitle: 'Campaign Marketing Initiatives',
    listSubtitle: 'Track planning, content, launch, and outcome analysis for each campaign',
    entityTag: 'Campaign',
    detailsTabLabel: 'Campaign Details',
    budgetTabTitle: 'Campaign Budget',
    roadmapDateLabel: 'Campaign Date',
    newTaskTitle: 'New campaign task',
    createToast: 'Campaign created',
    updateToast: 'Campaign updated',
    archiveTitle: 'Archive campaign',
    archiveMessage: 'Are you ABSOLUTELY sure? This will archive this campaign.',
    archiveToast: 'Campaign archived',
    columnRenameToast: 'Column renamed',
    lumaSyncEntityType: 'campaign' as const,
  },
  sales: {
    collection: 'sales' as const,
    stagesSettingsDoc: 'sales_template',
    templateSettingsDoc: 'sales_template',
    templateTasksField: 'template' as const,
    listRoute: '/tasks',
    detailRoutePrefix: '/tasks',
    listViewStorageKey: 'salesListViewMode',
    listViewChangeEvent: 'salesListViewChange',
    dragDataKey: 'salesId',
    deletedTasksCollection: 'sales_tasks',
    parentTaskIdField: 'parentSalesId',
    usesBundledTemplate: true,
    showLumaAnalytics: false,
    defaultTypeLabel: 'Sales campaign',
    loadingDetail: 'Loading sales campaign...',
    loadingList: 'Loading sales campaigns...',
    listTitle: 'Sales Campaigns',
    listSubtitle: 'Track prospecting, outreach, negotiation, and outcomes for each campaign',
    entityTag: 'Sales campaign',
    detailsTabLabel: 'Campaign Details',
    budgetTabTitle: 'Campaign Budget',
    roadmapDateLabel: 'Target close date',
    newTaskTitle: 'New sales task',
    createToast: 'Sales campaign created',
    updateToast: 'Sales campaign updated',
    archiveTitle: 'Archive sales campaign',
    archiveMessage: 'Are you ABSOLUTELY sure? This will archive this sales campaign.',
    archiveToast: 'Sales campaign archived',
    columnRenameToast: 'Column renamed',
    lumaSyncEntityType: 'sales' as const,
  },
} satisfies Record<
  InitiativeEntityKind,
  {
    collection: 'events' | 'programs' | 'campaigns' | 'sales';
    stagesSettingsDoc: string;
    templateSettingsDoc: string;
    templateTasksField: 'tasks' | 'template';
    listRoute: string;
    detailRoutePrefix: string;
    listViewStorageKey: string;
    listViewChangeEvent: string;
    dragDataKey: string;
    deletedTasksCollection: string;
    parentTaskIdField: string;
    usesBundledTemplate: boolean;
    showLumaAnalytics: boolean;
    defaultTypeLabel: string | null;
    loadingDetail: string;
    loadingList: string;
    listTitle: string;
    listSubtitle: string;
    entityTag: string;
    detailsTabLabel: string;
    budgetTabTitle: string;
    roadmapDateLabel: string;
    newTaskTitle: string;
    createToast: string;
    updateToast: string;
    archiveTitle: string;
    archiveMessage: string;
    archiveToast: string;
    columnRenameToast: string;
    lumaSyncEntityType: 'event' | 'program' | 'campaign' | 'sales';
  }
>;

const DEFAULT_EVENT_STAGES_LIST = [
  { id: 'p1', name: 'Panning & Setup' },
  { id: 'p2', name: 'Initial Promotions' },
  { id: 'p3', name: 'Final Reminders' },
  { id: 'p4', name: 'During Event' },
  { id: 'p5', name: 'Post-Event' },
  { id: 'completed', name: 'Completed' },
];

const DEFAULT_PROGRAM_STAGES_LIST = [
  { id: 'p1', name: 'Pre-Marketing' },
  { id: 'p2', name: 'During platform event' },
  { id: 'p3', name: 'Post-Marketing' },
  { id: 'completed', name: 'Completed' },
];

const DEFAULT_EVENT_STAGES_BOARD = [
  { id: 'p1', name: 'Panning & Setup', icon: '📝' },
  { id: 'p2', name: 'Initial Promotions', icon: '📢' },
  { id: 'p3', name: 'Final Reminders', icon: '⏰' },
  { id: 'p4', name: 'During Event', icon: '🚀' },
  { id: 'p5', name: 'Post-Event', icon: '📊' },
  { id: 'p6', name: 'Post Marketing', icon: '📱' },
];

const DEFAULT_PROGRAM_STAGES_BOARD = [
  { id: 'p1', name: 'Pre-Marketing', icon: '📣' },
  { id: 'p2', name: 'During platform event', icon: '🎓' },
  { id: 'p3', name: 'Post-Marketing', icon: '📝' },
];

export function getInitiativeConfig(kind: InitiativeEntityKind = 'event') {
  return INITIATIVE_ENTITY_CONFIG[kind];
}

export function getDefaultStagesList(kind: InitiativeEntityKind) {
  if (kind === 'program') return DEFAULT_PROGRAM_STAGES_LIST;
  if (kind === 'campaign') return [...DEFAULT_CAMPAIGN_STAGES_LIST, { id: 'completed', name: 'Completed' }];
  if (kind === 'sales') return [...DEFAULT_SALES_STAGES_LIST, { id: 'completed', name: 'Completed' }];
  return DEFAULT_EVENT_STAGES_LIST;
}

export function getDefaultStagesBoard(kind: InitiativeEntityKind) {
  if (kind === 'program') return DEFAULT_PROGRAM_STAGES_BOARD;
  if (kind === 'campaign') return DEFAULT_CAMPAIGN_STAGES;
  if (kind === 'sales') return DEFAULT_SALES_STAGES;
  return DEFAULT_EVENT_STAGES_BOARD;
}

export function getDefaultBundledTemplate(kind: InitiativeEntityKind) {
  if (kind === 'campaign') return DEFAULT_CAMPAIGN_TEMPLATE;
  if (kind === 'sales') return DEFAULT_SALES_TEMPLATE;
  if (kind === 'program') return DEFAULT_PROGRAM_TEMPLATE;
  return [];
}

export function withCompletedStage(stages: { id: string; name: string }[]) {
  if (stages.some((s) => s.id === 'completed')) return stages;
  return [...stages, { id: 'completed', name: 'Completed' }];
}
