export type MarketingEntityType = 'event' | 'program' | 'campaign';

export const CSV_HEADERS = [
  'entity_type',
  'name',
  'date',
  'city',
  'collaborations',
  'event_mode',
  'funding',
  'audience',
  'speakers',
  'event_type',
  'event_link',
  'luma_event_id',
  'owner',
  'others',
  'target_kpi',
  'achieved_kpi',
  'description',
  'google_feedback',
  'event_learnings',
  'resources',
] as const;

const FUNDING_ALIASES: Record<string, string> = {
  '-': 'Collaboration',
  '—': 'Collaboration',
  'n/a': '',
  na: '',
  none: '',
  'self funded': 'Self-funded',
  'self-funded': 'Self-funded',
  selffunded: 'Self-funded',
  sponsored: 'Sponsored',
  partial: 'Partial',
  collaboration: 'Collaboration',
  collaborative: 'Collaboration',
};

const AUDIENCE_ALIASES: Record<string, string> = {
  open: 'Open',
  college: 'College',
  community: 'Community',
  professionals: 'Professionals',
  professional: 'Professionals',
};

const EVENT_MODE_ALIASES: Record<string, string> = {
  offline: 'offline',
  online: 'online',
  inperson: 'offline',
  'in-person': 'offline',
  virtual: 'online',
};

const EVENT_TYPE_ALIASES: Record<string, string> = {
  workshop: 'Workshop',
  meetup: 'Meetup',
  hackathon: 'Hackathon',
  talk: 'Talk',
};

const ENTITY_TYPE_ALIASES: Record<string, MarketingEntityType> = {
  event: 'event',
  'event(luma)': 'event',
  'event (luma)': 'event',
  program: 'program',
  'program(platform)': 'program',
  'program (platform)': 'program',
  campaign: 'campaign',
};

function clean(value: unknown): string {
  return String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .trim();
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function normalizeFunding(value: string): string {
  const raw = clean(value);
  if (!raw) return '';
  const key = normalizeKey(raw);
  if (key in FUNDING_ALIASES) return FUNDING_ALIASES[key];
  if (/^self[\s-]?funded$/i.test(raw)) return 'Self-funded';
  if (/^sponsor/i.test(raw)) return 'Sponsored';
  if (/^partial/i.test(raw)) return 'Partial';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function normalizeAudience(value: string): string {
  const raw = clean(value);
  if (!raw) return 'Open';
  const key = normalizeKey(raw);
  return AUDIENCE_ALIASES[key] ?? raw;
}

function normalizeEventMode(value: string, city: string): 'online' | 'offline' {
  const raw = clean(value);
  const key = normalizeKey(raw);
  if (key && key in EVENT_MODE_ALIASES) {
    return EVENT_MODE_ALIASES[key] as 'online' | 'offline';
  }
  if (normalizeKey(city) === 'online') return 'online';
  return 'offline';
}

function normalizeEventType(value: string): string {
  const raw = clean(value);
  if (!raw) return '';
  const key = normalizeKey(raw);
  return EVENT_TYPE_ALIASES[key] ?? raw;
}

function normalizeEntityType(value: string): MarketingEntityType | null {
  const key = normalizeKey(value);
  return ENTITY_TYPE_ALIASES[key] ?? null;
}

/** Fix "50attendees" → "50 attendees", "150attendees" → "150 attendees". */
function normalizeKpiText(value: string): string {
  const raw = clean(value);
  if (!raw) return '';
  return raw.replace(/(\d)(attendees?)/gi, '$1 $2');
}

function parseOthers(value: string): string[] {
  const raw = clean(value);
  if (!raw) return [];
  if (raw.includes('|')) {
    return raw.split('|').map((s) => s.trim()).filter(Boolean);
  }
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function parseResources(value: string): Array<{ id: string; name: string; url: string }> {
  const raw = clean(value);
  if (!raw) return [];
  return raw
    .split(';')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk, index) => {
      const pipe = chunk.indexOf('|');
      if (pipe === -1) return null;
      const name = chunk.slice(0, pipe).trim();
      const url = chunk.slice(pipe + 1).trim();
      if (!name || !url) return null;
      return {
        id: `res-${index}-${Math.random().toString(36).slice(2, 9)}`,
        name,
        url: url.startsWith('http') ? url : `https://${url}`,
      };
    })
    .filter((r): r is { id: string; name: string; url: string } => r !== null);
}

function normalizeDate(value: string): string {
  const raw = clean(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return '';
  return raw;
}

export interface NormalizedMarketingRow {
  entityType: MarketingEntityType;
  name: string;
  date: string;
  month: number;
  year: number;
  city: string;
  collaborations: string;
  eventMode: 'online' | 'offline';
  funding: string;
  audience: string;
  speakers: string;
  eventType: string;
  eventLink: string;
  lumaEventId: string;
  owner: string;
  others: string[];
  targetKpi: string;
  achievedKpi: string;
  description: string;
  googleFeedback: string;
  eventLearnings: string;
  resources: Array<{ id: string; name: string; url: string }>;
  skippedReason?: string;
}

export interface NormalizeOptions {
  /** Inclusive month numbers to keep, e.g. [1, 2, 3, 4] for Jan–Apr */
  months?: number[];
  /** If set, only rows matching this year are kept */
  year?: number;
}

export function normalizeCsvRow(
  row: Record<string, string>,
  options: NormalizeOptions = {}
): NormalizedMarketingRow | null {
  const entityType = normalizeEntityType(row.entity_type);
  const name = clean(row.name);
  const date = normalizeDate(row.date);

  if (!entityType) {
    return null;
  }
  if (!name || !date) {
    return null;
  }

  const [yearStr, monthStr] = date.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  if (options.year != null && year !== options.year) {
    return null;
  }
  if (options.months?.length && !options.months.includes(month)) {
    return null;
  }

  const city = clean(row.city);
  const collaborations = clean(row.collaborations);

  /**
   * CSV `funding` = collaboration funding model (Self-funded / Sponsored / Partial).
   * CSV `collaborations` = partner / community names (Qdrant, AI House, etc.).
   */
  const funding = normalizeFunding(row.funding);

  return {
    entityType,
    name,
    date,
    month,
    year,
    city,
    collaborations,
    eventMode: normalizeEventMode(row.event_mode, city),
    funding,
    audience: normalizeAudience(row.audience),
    speakers: clean(row.speakers),
    eventType: normalizeEventType(row.event_type),
    eventLink: clean(row.event_link),
    lumaEventId: clean(row.luma_event_id),
    owner: clean(row.owner),
    others: parseOthers(row.others),
    targetKpi: normalizeKpiText(row.target_kpi),
    achievedKpi: normalizeKpiText(row.achieved_kpi),
    description: clean(row.description),
    googleFeedback: clean(row.google_feedback),
    eventLearnings: clean(row.event_learnings),
    resources: parseResources(row.resources),
  };
}

export function normalizedRowToCsvRecord(row: NormalizedMarketingRow): Record<string, string> {
  return {
    entity_type: row.entityType,
    name: row.name,
    date: row.date,
    city: row.city,
    collaborations: row.collaborations,
    event_mode: row.eventMode,
    funding: row.funding,
    audience: row.audience,
    speakers: row.speakers,
    event_type: row.eventType,
    event_link: row.eventLink,
    luma_event_id: row.lumaEventId,
    owner: row.owner,
    others: row.others.join(', '),
    target_kpi: row.targetKpi,
    achieved_kpi: row.achievedKpi,
    description: row.description,
    google_feedback: row.googleFeedback,
    event_learnings: row.eventLearnings,
    resources: row.resources.map((r) => `${r.name}|${r.url}`).join(';'),
  };
}

const COLLECTION_BY_TYPE: Record<MarketingEntityType, string> = {
  event: 'events',
  program: 'programs',
  campaign: 'campaigns',
};

const TYPE_LABEL_BY_KIND: Record<MarketingEntityType, string> = {
  event: '',
  program: 'Platform event',
  campaign: 'Campaign',
};

/** Default task templates — all seeded as Done for completed initiatives. */
const COMPLETED_TASK_TEMPLATES: Record<MarketingEntityType, Array<Record<string, string>>> = {
  event: [
    { id: '1', stageId: 'p1', title: 'Define event name and goals', source: 'Internal', owner: '' },
    { id: '2', stageId: 'p1', title: 'Create Luma event page + registration link', source: 'Luma', owner: '' },
    { id: '3', stageId: 'p1', title: 'Confirm speakers, volunteers, photos team', source: 'Internal', owner: '' },
    { id: '4', stageId: 'p1', title: 'Design banners, posters, digital creatives', source: 'Internal', owner: '' },
    { id: '5', stageId: 'p1', title: 'Confirm venue / online platform', source: 'Internal', owner: '' },
    { id: '6', stageId: 'p1', title: 'Prepare code / PPT / workflow content', source: 'Internal', owner: '' },
    { id: '7', stageId: 'p2', title: 'WhatsApp groups promotion', source: 'WhatsApp', owner: '' },
    { id: '8', stageId: 'p2', title: 'LinkedIn announcement', source: 'LinkedIn', owner: '' },
    { id: '14', stageId: 'p3', title: 'Final event day reminders', source: 'WhatsApp', owner: '' },
    { id: '19', stageId: 'p4', title: 'Speaker introduction', source: 'Internal', owner: '' },
    { id: '22', stageId: 'p5', title: 'Send thank you emails', source: 'Email', owner: '' },
  ],
  program: [
    { id: 'p1', stageId: 'p1', title: 'Define target audience', source: 'Internal', owner: '' },
    { id: 'p2', stageId: 'p2', title: 'Monitor session engagement', source: 'Internal', owner: '' },
    { id: 'p3', stageId: 'p3', title: 'Collect testimonials', source: 'Internal', owner: '' },
  ],
  campaign: [
    { id: 'c1', stageId: 'p1', title: 'Define campaign goals and audience', source: 'Internal', owner: '' },
    { id: 'c2', stageId: 'p1', title: 'Set timeline and owners', source: 'Internal', owner: '' },
    { id: 'c3', stageId: 'p2', title: 'Collect target data and lists', source: 'Internal', owner: '' },
    { id: 'c4', stageId: 'p3', title: 'Draft campaign content', source: 'Internal', owner: '' },
    { id: 'c5', stageId: 'p4', title: 'Internal review and approvals', source: 'Internal', owner: '' },
    { id: 'c6', stageId: 'p5', title: 'Launch and monitor campaign', source: 'Internal', owner: '' },
    { id: 'c7', stageId: 'p6', title: 'Analyze results and document learnings', source: 'Internal', owner: '' },
  ],
};

function buildCompletedTasks(entityType: MarketingEntityType, owner: string) {
  return COMPLETED_TASK_TEMPLATES[entityType].map((task) => ({
    ...task,
    owner: owner || task.owner,
    status: 'Done',
  }));
}

export function toFirestoreDoc(row: NormalizedMarketingRow): Record<string, unknown> {
  const doc: Record<string, unknown> = {
    name: row.name,
    date: row.date,
    city: row.city,
    if4: row.city,
    collaborations: row.collaborations,
    if1: row.collaborations,
    owner: row.owner,
    if8: row.owner,
    others: row.others,
    targetKpi: row.targetKpi,
    achievedKpi: row.achievedKpi,
    description: row.description,
    if7: row.description,
    googleFeedback: row.googleFeedback,
    eventLearnings: row.eventLearnings,
    phase: 'completed',
    status: 'completed',
    detailedTasks: buildCompletedTasks(row.entityType, row.owner),
    spent: 0,
    expenses: [],
    governanceStatus: 'approved',
    createdAt: new Date().toISOString(),
  };

  if (row.funding) doc.funding = row.funding;
  if (row.audience) doc.audience = row.audience;
  if (row.speakers) doc.speakers = row.speakers;
  if (row.eventType) doc.eventType = row.eventType;
  if (row.resources.length) doc.resources = row.resources;

  if (row.entityType === 'event') {
    doc.eventMode = row.eventMode;
    if (row.eventLink) {
      doc.eventLink = row.eventLink;
      doc.if6 = row.eventLink;
    }
    if (row.lumaEventId) {
      doc.lumaEventId = row.lumaEventId;
      doc.luma = { lumaEventId: row.lumaEventId };
    }
  } else {
    doc.type = TYPE_LABEL_BY_KIND[row.entityType];
    doc.funding = row.funding || 'Self-funded';
    doc.audience = row.audience || 'Open';
  }

  return doc;
}

export function collectionForEntityType(entityType: MarketingEntityType): string {
  return COLLECTION_BY_TYPE[entityType];
}
