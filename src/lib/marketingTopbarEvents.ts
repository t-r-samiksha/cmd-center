export const MARKETING_LUMA_SYNC_EVENT = 'hidevs:marketing-luma-sync';
export const MARKETING_GENERATE_INSIGHTS_EVENT = 'hidevs:marketing-generate-insights';
export const MARKETING_ACTION_STATE_EVENT = 'hidevs:marketing-action-state';

export interface MarketingActionState {
  lumaSyncing: boolean;
  generating: boolean;
  generateProgress: string | null;
}

export function dispatchMarketingActionState(state: MarketingActionState) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(MARKETING_ACTION_STATE_EVENT, { detail: state }));
}
