export interface LumaBreakdownItem {
  label: string;
  count: number;
  pct: number;
}

export interface LumaRecentGuest {
  name: string;
  approvalStatus: string;
  registeredAt?: string;
  utmSource?: string;
  checkedIn: boolean;
}

export interface LumaEventMeta {
  id: string;
  name: string;
  startAt?: string;
  endAt?: string;
  url?: string;
  location?: string;
  timezone?: string;
}

export interface LumaRegistrationQuestion {
  label: string;
  answerCount: number;
  sensitive: boolean;
}

export interface LumaRegistrationSummary {
  narrative: string;
  bullets: string[];
  generatedAt: string;
  respondentCount: number;
  selectedQuestionLabels: string[];
}

/** Luma sync snapshot on events/{eventId} */
export interface EventLuma {
  lumaEventId?: string;
  lumaEventName?: string;
  registeredCount?: number;
  totalRegistrationCount?: number;
  attendedCount?: number;
  approvedCount?: number;
  pendingApprovalCount?: number;
  waitlistCount?: number;
  lastSyncedAt?: string;
  syncError?: string;
  eventMeta?: LumaEventMeta;
  statusBreakdown?: LumaBreakdownItem[];
  utmBreakdown?: LumaBreakdownItem[];
  recentGuests?: LumaRecentGuest[];
  registrationQuestions?: LumaRegistrationQuestion[];
  registrationQuestionsLoadedAt?: string;
  registrationQuestionSelection?: string[];
  registrationSummary?: LumaRegistrationSummary;
}

export type UiDeliverableStatus =
  | 'not_started'
  | 'in_progress'
  | 'partial'
  | 'done'
  | 'not_tracked'
  | 'blocked'
  | 'pending'
  | 'na';

export type DeliverableStatus = UiDeliverableStatus;

export interface ClientDeliverable {
  id: string;
  label: string;
  description?: string;
  status: DeliverableStatus;
  category?: string;
}

export interface UtmLink {
  id: string;
  label: string;
  url: string;
  notes?: string;
}

export interface ContentPiece {
  id: string;
  title: string;
  status: DeliverableStatus;
  notes?: string;
}

export interface ClientPlatformFunnel {
  registeredOnClientPlatform?: number;
  notes?: string;
}

export interface EventReviewClient {
  partnerName?: string;
  partnerSubtitle?: string;
  deliverables: ClientDeliverable[];
  starRating?: number;
  starNotes?: string;
  utmLinks: UtmLink[];
  utmConvention?: string;
  contentPieces: ContentPiece[];
  blogExperience?: string;
  blogChallenges?: string;
  blogSolutions?: string;
  clientPlatform?: ClientPlatformFunnel;
}

export interface ReviewKpi {
  id: string;
  label: string;
  target?: string;
  actual?: string;
  unit?: string;
  hit?: boolean | null;
  notes?: string;
}

export interface ReviewFunnel {
  crmInvited?: number;
  lumaRegistered?: number;
  attended?: number;
  clientPlatform?: number;
  notes?: string;
}

export interface CrmLeadRow {
  id: string;
  name: string;
  company?: string;
  invited?: boolean;
  attended?: boolean;
  pipelineBefore?: string;
  pipelineAfter?: string;
  notes?: string;
  /** agentDb `leads` document id when linked from Sales */
  salesLeadId?: string;
  /** `sales` = linked from pipeline; `manual` or unset = custom row */
  source?: 'manual' | 'sales';
}

export interface FloorGap {
  id: string;
  type: 'miss' | 'planned_failure' | 'surprise';
  description: string;
  impact?: string;
}

export interface FeedbackDimension {
  id: string;
  label: string;
  score?: number;
  maxScore?: number;
}

export interface FeedbackTheme {
  id: string;
  theme: string;
  sentiment?: 'positive' | 'neutral' | 'negative';
  notes?: string;
}

export interface EventReviewFeedback {
  dimensions: FeedbackDimension[];
  themes: FeedbackTheme[];
  summary?: string;
}

export interface RetroItem {
  id: string;
  category: 'worked' | 'failed';
  text: string;
}

export interface ImprovementFix {
  id: string;
  rootCause: string;
  fix: string;
  owner?: string;
}

export interface ActionItem {
  id: string;
  text: string;
  owner?: string;
  dueDate?: string;
  done?: boolean;
}

export interface WeeklySnapshot {
  id: string;
  weekLabel: string;
  notes: string;
  createdAt?: string;
}

export interface EventReview {
  client: EventReviewClient;
  kpis: ReviewKpi[];
  funnel: ReviewFunnel;
  crmLeads: CrmLeadRow[];
  floorGaps: FloorGap[];
  feedback: EventReviewFeedback;
  retro: RetroItem[];
  improvements: ImprovementFix[];
  actionItems: ActionItem[];
  weeklySnapshots: WeeklySnapshot[];
}

export interface EventReviewDefaults {
  client: Partial<EventReviewClient>;
  kpis: ReviewKpi[];
  feedback: Partial<EventReviewFeedback>;
}

/** Firestore event doc shape (subset) */
export interface CommandEvent {
  id: string;
  name?: string;
  date?: string;
  createdAt?: string;
  phase?: string;
  skippedStages?: string[];
  collaborations?: string;
  if1?: string;
  partneredLocations?: string;
  if3?: string;
  targetKpi?: string;
  achievedKpi?: string;
  detailedTasks?: Array<{
    id?: string;
    title?: string;
    status?: string;
    stageId?: string;
  }>;
  luma?: EventLuma;
  lumaEventId?: string;
  review?: EventReview;
  funding?: string;
  audience?: string;
  channel?: string;
  eventMode?: string;
}

export interface CommandSummaryDoc {
  summaryText: string;
  updatedAt?: string;
}

/** UI review shape (stored on events.review) */
export interface EventReviewData {
  client: {
    partnerName?: string;
    partnerSubtitle?: string;
    deliverables: Array<{
      id: string;
      title: string;
      label?: string;
      description?: string;
      status: UiDeliverableStatus;
      category?: string;
    }>;
    starRating: { average?: number; clientQuote?: string };
    utmLinks: Array<{ id: string; label: string; url: string; status?: string; notes?: string }>;
    utmConvention?: string;
    contentPieces: ContentPiece[];
    blog: { experience?: string; challenges?: string; solutions?: string; built?: string };
    blogExperience?: string;
    blogChallenges?: string;
    blogSolutions?: string;
    clientPlatform: ClientPlatformFunnel & { notTracked?: boolean };
  };
  kpis: Array<{
    id: string;
    label: string;
    target: number;
    actual: number;
    unit?: string;
    hit?: boolean | null;
    status?: 'hit' | 'near' | 'missed' | 'pending';
    notes?: string;
  }>;
  funnel: ReviewFunnel & {
    crmLeadsInvited?: number;
    clientPlatformConverted?: number;
  };
  crmLeads: CrmLeadRow[];
  floorGaps: {
    onFloorMissed: string[];
    plannedButFailed: string[];
    wentWell: string[];
  };
  feedback: {
    dimensions: FeedbackDimension[];
    themes: Array<{ text: string; count: number } | FeedbackTheme>;
    summary?: string;
    responseCount?: number;
  };
  retro: {
    worked: string[];
    failed: string[];
    rootCauses: string[];
  };
  improvements: Array<{ id: string; problem: string; fix: string; owner?: string }>;
  actionItems: ActionItem[];
  weeklySnapshots: Record<string, { notes: string; updatedAt?: string }>;
}

export type CommandEventDoc = CommandEvent & { attendees?: string; city?: string };
