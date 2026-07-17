import type {
  EventReview,
  EventReviewClient,
  EventReviewDefaults,
  EventReviewFeedback,
  CommandEvent,
  CommandEventDoc,
  EventReviewData,
  UiDeliverableStatus,
} from '@/types/eventReview';

export const DEFAULT_DELIVERABLES: EventReviewClient['deliverables'] = [
  {
    id: 'blog',
    label: 'Experiential blog content',
    description: 'Overall experience, challenges, solutions — taggable on website',
    status: 'pending',
    category: 'content',
  },
  {
    id: 'stars',
    label: 'Star rating from attendees',
    description: 'Post-event form — shared with client',
    status: 'pending',
    category: 'feedback',
  },
  {
    id: 'feedback_share',
    label: 'Attendee feedback shared with client',
    status: 'pending',
    category: 'feedback',
  },
  {
    id: 'utm',
    label: 'UTM-tracked registration links',
    status: 'pending',
    category: 'tracking',
  },
  {
    id: 'client_regs',
    label: 'Registrations on client platform',
    status: 'pending',
    category: 'funnel',
  },
  {
    id: 'social',
    label: 'Social tags / co-brand posts',
    status: 'pending',
    category: 'marketing',
  },
  {
    id: 'report',
    label: 'Post-event client report',
    status: 'pending',
    category: 'report',
  },
];

export const DEFAULT_FEEDBACK_DIMENSIONS: EventReviewFeedback['dimensions'] = [
  { id: 'content', label: 'Content quality', maxScore: 5 },
  { id: 'logistics', label: 'Logistics & venue', maxScore: 5 },
  { id: 'engagement', label: 'Audience engagement', maxScore: 5 },
  { id: 'partner', label: 'Partner collaboration', maxScore: 5 },
];

export const DEFAULT_KPI_TEMPLATES: EventReview['kpis'] = [
  { id: 'attendance', label: 'Attendance', target: '', actual: '', hit: null },
  { id: 'registrations', label: 'Registrations', target: '', actual: '', hit: null },
  { id: 'nps', label: 'NPS / satisfaction', target: '', actual: '', hit: null },
  { id: 'crm_touched', label: 'CRM leads touched', target: '', actual: '', hit: null },
];

export function createEmptyReview(partnerName = ''): EventReview {
  return {
    client: {
      partnerName,
      deliverables: DEFAULT_DELIVERABLES.map((d) => ({ ...d })),
      utmLinks: [],
      contentPieces: [],
      clientPlatform: {},
    },
    kpis: DEFAULT_KPI_TEMPLATES.map((k) => ({ ...k })),
    funnel: {},
    crmLeads: [],
    floorGaps: [],
    feedback: {
      dimensions: DEFAULT_FEEDBACK_DIMENSIONS.map((d) => ({ ...d })),
      themes: [],
    },
    retro: [],
    improvements: [],
    actionItems: [],
    weeklySnapshots: [],
  };
}

export function mergeReviewDefaults(
  review: EventReview | undefined,
  defaults: EventReviewDefaults | null,
  partnerFallback: string
): EventReview {
  const base = createEmptyReview(partnerFallback);
  if (!review) {
    if (defaults?.client) {
      base.client = { ...base.client, ...defaults.client, deliverables: base.client.deliverables };
    }
    if (defaults?.kpis?.length) {
      base.kpis = defaults.kpis.map((k) => ({ ...k }));
    }
    if (defaults?.feedback?.dimensions?.length) {
      base.feedback.dimensions = defaults.feedback.dimensions.map((d) => ({ ...d }));
    }
    return base;
  }

  const merged: EventReview = {
    ...base,
    ...review,
    client: {
      ...base.client,
      ...review.client,
      deliverables:
        review.client?.deliverables?.length > 0
          ? review.client.deliverables
          : base.client.deliverables,
      utmLinks: review.client?.utmLinks ?? [],
      contentPieces: review.client?.contentPieces ?? [],
    },
    kpis: review.kpis?.length ? review.kpis : base.kpis,
    funnel: { ...base.funnel, ...review.funnel },
    crmLeads: review.crmLeads ?? [],
    floorGaps: review.floorGaps ?? [],
    feedback: {
      dimensions:
        review.feedback?.dimensions?.length > 0
          ? review.feedback.dimensions
          : base.feedback.dimensions,
      themes: review.feedback?.themes ?? [],
      summary: review.feedback?.summary,
    },
    retro: review.retro ?? [],
    improvements: review.improvements ?? [],
    actionItems: review.actionItems ?? [],
    weeklySnapshots: review.weeklySnapshots ?? [],
  };

  if (!merged.client.partnerName && partnerFallback) {
    merged.client.partnerName = partnerFallback;
  }

  return merged;
}

export function partnerNameFromEvent(event: CommandEvent): string {
  const collab = event.collaborations || event.if1 || '';
  return String(collab).trim();
}

/** Ensure event has review + luma; merge Firestore defaults when review empty */
export function ensureReviewOnEvent(
  event: CommandEvent,
  defaults: EventReviewDefaults | null
): { review: EventReview; luma: NonNullable<CommandEvent['luma']> } {
  const partner = partnerNameFromEvent(event);
  const review = mergeReviewDefaults(event.review, defaults, partner);

  const luma: NonNullable<CommandEvent['luma']> = {
    ...(event.luma || {}),
    lumaEventId: event.luma?.lumaEventId || event.lumaEventId || '',
  };

  if (luma.registeredCount == null && review.funnel.lumaRegistered != null) {
    luma.registeredCount = review.funnel.lumaRegistered;
  }
  if (luma.attendedCount == null && review.funnel.attended != null) {
    luma.attendedCount = review.funnel.attended;
  }

  return { review, luma };
}

export function commandSummaryDocId(month: string): string {
  return `command_summary_${month}`;
}

export function parseLegacyKpiNumber(val?: string): number {
  if (!val) return 0;
  return parseFloat(String(val).replace(/[^0-9.]/g, '')) || 0;
}

export function computeKpiStatus(
  target: number | string,
  actual: number | string,
  unit?: string
): 'hit' | 'near' | 'missed' | 'pending' {
  const t = typeof target === 'number' ? target : parseFloat(String(target)) || 0;
  const a = typeof actual === 'number' ? actual : parseFloat(String(actual)) || 0;
  if (t <= 0) return 'pending';
  const ratio = a / t;
  if (ratio >= 1) return 'hit';
  if (unit === '%' && ratio >= 0.9) return 'near';
  if (ratio >= 0.85) return 'near';
  return 'missed';
}

export function deliverableCompletion(review: EventReviewData | EventReview) {
  const items = review.client.deliverables || [];
  const countable = items.filter((d) => {
    const s = String(d.status);
    return s !== 'na';
  });
  const done = countable.filter((d) => d.status === 'done').length;
  const total = countable.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

function mapDeliverableStatus(status: string): UiDeliverableStatus {
  if (
    status === 'not_started' ||
    status === 'in_progress' ||
    status === 'partial' ||
    status === 'done' ||
    status === 'not_tracked' ||
    status === 'blocked' ||
    status === 'pending' ||
    status === 'na'
  ) {
    return status;
  }
  if (status === 'done') return 'done';
  return 'not_started';
}

/** Normalize Firestore / defaults review for UI */
export function ensureReview(event: CommandEventDoc | CommandEvent): EventReviewData {
  const raw = event.review as EventReviewData | EventReview | undefined;
  const { review: merged } = ensureReviewOnEvent(event, null);

  const stored = raw as EventReviewData | undefined;
  if (stored?.client?.deliverables?.[0]?.title) {
    return {
      ...stored,
      client: {
        ...stored.client,
        starRating: stored.client.starRating || { average: 0, clientQuote: '' },
        blog: stored.client.blog || {
          experience: stored.client.blogExperience,
          challenges: stored.client.blogChallenges,
          solutions: stored.client.blogSolutions,
        },
        clientPlatform: stored.client.clientPlatform || {},
      },
      floorGaps: stored.floorGaps || { onFloorMissed: [], plannedButFailed: [], wentWell: [] },
      retro: stored.retro || { worked: [], failed: [], rootCauses: [] },
      weeklySnapshots: stored.weeklySnapshots || {},
    };
  }

  const deliverables = (merged.client.deliverables || []).map((d) => ({
    id: d.id,
    title: (d as { title?: string }).title || d.label,
    label: d.label,
    description: d.description,
    status: mapDeliverableStatus(String(d.status)),
  }));

  const kpis = (merged.kpis || []).map((k) => {
    const raw = k as { target?: number | string; actual?: number | string };
    const target =
      typeof raw.target === 'number' ? raw.target : parseFloat(String(raw.target ?? k.target)) || 0;
    const actual =
      typeof raw.actual === 'number' ? raw.actual : parseFloat(String(raw.actual ?? k.actual)) || 0;
    return {
      id: k.id,
      label: k.label,
      target,
      actual,
      unit: k.unit,
      hit: k.hit,
      status: computeKpiStatus(target, actual, k.unit),
    };
  });

  const luma = event.luma;
  const funnel = {
    ...merged.funnel,
    crmLeadsInvited:
      (merged.funnel as { crmLeadsInvited?: number }).crmLeadsInvited ?? merged.funnel.crmInvited,
    lumaRegistered: luma?.registeredCount ?? merged.funnel.lumaRegistered,
    attended: luma?.attendedCount ?? merged.funnel.attended,
    clientPlatformConverted:
      (merged.funnel as { clientPlatformConverted?: number }).clientPlatformConverted ??
      merged.funnel.clientPlatform,
  };

  return {
    client: {
      partnerName: merged.client.partnerName || partnerNameFromEvent(event),
      deliverables,
      starRating:
        typeof merged.client.starRating === 'object' && merged.client.starRating !== null
          ? (merged.client.starRating as { average?: number; clientQuote?: string })
          : {
              average: typeof merged.client.starRating === 'number' ? merged.client.starRating : 0,
              clientQuote: merged.client.starNotes || '',
            },
      utmLinks: merged.client.utmLinks || [],
      contentPieces: merged.client.contentPieces || [],
      blog: {
        experience: merged.client.blogExperience || '',
        challenges: merged.client.blogChallenges || '',
        solutions: merged.client.blogSolutions || '',
        built: '',
      },
      blogExperience: merged.client.blogExperience,
      blogChallenges: merged.client.blogChallenges,
      blogSolutions: merged.client.blogSolutions,
      clientPlatform: {
        ...merged.client.clientPlatform,
        notTracked: (merged.client.clientPlatform as { notTracked?: boolean })?.notTracked,
      },
    },
    kpis,
    funnel,
    crmLeads: merged.crmLeads || [],
    floorGaps: { onFloorMissed: [], plannedButFailed: [], wentWell: [] },
    feedback: {
      dimensions: merged.feedback?.dimensions || [],
      themes: (merged.feedback?.themes || []).map((t) => {
        const row = t as { text?: string; count?: number; theme?: string };
        if (row.text != null) return { text: row.text, count: row.count ?? 1 };
        return { text: row.theme || 'Theme', count: 1 };
      }),
      summary: merged.feedback?.summary,
      responseCount: (merged.feedback as { responseCount?: number })?.responseCount,
    },
    retro: { worked: [], failed: [], rootCauses: [] },
    improvements: (merged.improvements || []).map((imp) => ({
      id: imp.id,
      problem: (imp as { problem?: string }).problem || imp.rootCause || '',
      fix: imp.fix,
      owner: imp.owner,
    })),
    actionItems: merged.actionItems || [],
    weeklySnapshots: {},
  };
}

