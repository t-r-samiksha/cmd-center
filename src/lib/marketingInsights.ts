export interface MarketingKpiSummary {
  bullets: string[];
  atRisk: string[];
  narrative: string;
  generatedAt?: string;
}

export interface MarketingFeedbackSummary {
  loved: string[];
  complaints: string[];
  sources: { eventId: string; name: string; href: string }[];
  generatedAt?: string;
}

export interface MarketingLearningsSummary {
  learnings: string[];
  sources: { eventId: string; name: string; href: string }[];
  generatedAt?: string;
}

export interface MarketingInsightsBundle {
  kpi: MarketingKpiSummary | null;
  feedback: MarketingFeedbackSummary | null;
  learnings: MarketingLearningsSummary | null;
  generatedAt: string | null;
}

export function marketingKpiSummaryDocId(month: string): string {
  return `marketing_kpi_summary_${month}`;
}

export function marketingFeedbackSummaryDocId(month: string): string {
  return `marketing_feedback_summary_${month}`;
}

export function marketingLearningsSummaryDocId(month: string): string {
  return `marketing_learnings_summary_${month}`;
}
