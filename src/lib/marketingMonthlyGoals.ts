export interface MarketingMonthlyGoalsRecord {
  month: string;
  items: string[];
  updatedAt?: string;
  updatedBy?: string;
}

export function marketingMonthlyGoalsDocId(month: string): string {
  return month;
}

export function hasMarketingMonthlyGoals(items: string[]): boolean {
  return items.some((s) => s.trim());
}

/** @deprecated Legacy settings doc — migrated on read for current month only */
export const LEGACY_MARKETING_REMINDERS_DOC = 'marketing_reminders';
