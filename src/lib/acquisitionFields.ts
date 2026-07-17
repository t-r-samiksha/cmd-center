import {
  findFormField,
  getMarketingEventTypeOptions,
  normalizeFormFieldOptions,
  resolveConfiguredOptions,
  type FormConfigField,
} from '@/lib/eventFormConfig';
import { eventModeLabel, resolveEventMode } from '@/lib/eventMode';
import type { MarketingInitiative } from '@/lib/marketingInitiatives';
import type { InitiativeEntityKind } from '@/lib/initiativeEntity';

export const DEFAULT_FUNDING = 'Self-funded';
export const DEFAULT_AUDIENCE = 'Open';
export const DEFAULT_CHANNEL = 'Offline';
export const UNCATEGORIZED_FORMAT = 'Uncategorized';

export type AcquisitionStage = 'funding' | 'channel' | 'audience' | 'format';

export interface AcquisitionEnrichedInitiative extends MarketingInitiative {
  funding: string;
  audience: string;
  channel: string;
  formatLabel: string;
}

function getFieldValue(raw: Record<string, unknown>, fieldId: string | null): string {
  if (!fieldId) return '';
  const v = raw[fieldId];
  return v != null ? String(v).trim() : '';
}

function normalizeAgainstOptions(value: string, options: string[], fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const match = options.find((o) => o.toLowerCase() === trimmed.toLowerCase());
  return match ?? trimmed;
}

export function getFundingOptions(
  formFields: FormConfigField[],
  initiatives: MarketingInitiative[] = []
): string[] {
  const legacy = initiatives
    .map((i) => getFieldValue(i.raw, 'funding'))
    .filter(Boolean);
  const options = resolveConfiguredOptions(formFields, 'funding', ['funding', 'funded', 'funding status', 'funding type'], legacy);
  return options.length > 0 ? options : ['Self-funded', 'Sponsored'];
}

export function getAudienceOptions(
  formFields: FormConfigField[],
  initiatives: MarketingInitiative[] = []
): string[] {
  const legacy = initiatives
    .map((i) => getFieldValue(i.raw, 'audience'))
    .filter(Boolean);
  const options = resolveConfiguredOptions(formFields, 'audience', ['audience', 'target audience', 'audiences', 'audience type'], legacy);
  return options.length > 0 ? options : ['Open', 'College', 'Community'];
}

export function getChannelOptions(
  formFields: FormConfigField[] = [],
  initiatives: MarketingInitiative[] = []
): string[] {
  const configOptions = resolveConfiguredOptions(
    formFields,
    'eventMode',
    ['channel (online/offline)', 'online/offline', 'channel'],
    ['Offline', 'Online']
  );
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };
  configOptions.forEach(add);
  initiatives.forEach((item) => {
    add(eventModeLabel(resolveEventMode(item.raw)));
  });
  return out;
}

export function getFormatOptions(
  formFields: FormConfigField[],
  initiatives: MarketingInitiative[] = []
): string[] {
  const legacy = initiatives
    .map((i) => (typeof i.eventType === 'string' ? i.eventType.trim() : ''))
    .filter(Boolean);
  const options = getMarketingEventTypeOptions(formFields, legacy);
  const hasUncategorized = initiatives.some(
    (i) => !(typeof i.eventType === 'string' && i.eventType.trim())
  );
  if (hasUncategorized && !options.some((o) => o.toLowerCase() === UNCATEGORIZED_FORMAT.toLowerCase())) {
    return [...options, UNCATEGORIZED_FORMAT];
  }
  return options;
}

export function getStageOptionsFromConfig(
  stage: AcquisitionStage,
  formFields: FormConfigField[],
  initiatives: MarketingInitiative[] = []
): string[] {
  switch (stage) {
    case 'funding':
      return getFundingOptions(formFields, initiatives);
    case 'channel':
      return getChannelOptions(formFields, initiatives);
    case 'audience':
      return getAudienceOptions(formFields, initiatives);
    case 'format':
      return getFormatOptions(formFields, initiatives);
    default:
      return [];
  }
}

export function resolveFunding(
  raw: Record<string, unknown>,
  formFields: FormConfigField[] = [],
  initiatives: MarketingInitiative[] = []
): string {
  const options = getFundingOptions(formFields, initiatives);
  const explicit = getFieldValue(raw, 'funding');
  return normalizeAgainstOptions(explicit, options, DEFAULT_FUNDING);
}

export function resolveAudience(
  raw: Record<string, unknown>,
  formFields: FormConfigField[] = [],
  initiatives: MarketingInitiative[] = []
): string {
  const options = getAudienceOptions(formFields, initiatives);
  const explicit = getFieldValue(raw, 'audience');
  return normalizeAgainstOptions(explicit, options, DEFAULT_AUDIENCE);
}

export function resolveChannel(
  raw: Record<string, unknown>,
  formFields: FormConfigField[] = [],
  initiatives: MarketingInitiative[] = []
): string {
  const options = getChannelOptions(formFields, initiatives);
  const explicit = getFieldValue(raw, 'eventMode');
  const label = eventModeLabel(resolveEventMode(raw));
  return normalizeAgainstOptions(explicit, options, label || DEFAULT_CHANNEL);
}

/** Format tier = event `eventType` from configuration. */
export function resolveFormat(
  raw: Record<string, unknown>,
  formFields: FormConfigField[] = [],
  initiatives: MarketingInitiative[] = []
): string {
  const options = getFormatOptions(formFields, initiatives);
  const explicit = typeof raw.eventType === 'string' ? raw.eventType.trim() : '';
  return normalizeAgainstOptions(explicit, options, UNCATEGORIZED_FORMAT);
}

export function enrichAcquisitionInitiative(
  item: MarketingInitiative,
  formFields: FormConfigField[] = [],
  allInitiatives: MarketingInitiative[] = []
): AcquisitionEnrichedInitiative {
  const pool = allInitiatives.length ? allInitiatives : [item];
  const raw = item.raw;
  return {
    ...item,
    funding: resolveFunding(raw, formFields, pool),
    audience: resolveAudience(raw, formFields, pool),
    channel: resolveChannel(raw, formFields, pool),
    formatLabel: resolveFormat(raw, formFields, pool),
  };
}

export function enrichAcquisitionInitiatives(
  items: MarketingInitiative[],
  formFields: FormConfigField[] = []
): AcquisitionEnrichedInitiative[] {
  return items.map((item) => enrichAcquisitionInitiative(item, formFields, items));
}

/** Stage label from config field label when available. */
export function getStageDisplayLabel(
  stage: AcquisitionStage,
  formFields: FormConfigField[]
): string {
  switch (stage) {
    case 'funding':
      return findFormField(formFields, 'funding', ['funding', 'funded', 'funding status', 'funding type'])?.label || 'Funding';
    case 'channel':
      return (
        findFormField(formFields, 'eventMode', [
          'channel (online/offline)',
          'online/offline',
          'channel',
        ])?.label || 'Channel (Online/Offline)'
      );
    case 'audience':
      return findFormField(formFields, 'audience', ['audience', 'target audience', 'audiences', 'audience type'])?.label || 'Audience';
    case 'format':
      return findFormField(formFields, 'eventType', ['type of event'])?.label || 'Format';
    default:
      return stage;
  }
}

/** Short tier labels for the flowchart (avoids overlap with wide node rows). */
export function getStageTierLabel(stage: AcquisitionStage): string {
  switch (stage) {
    case 'funding':
      return 'Funding';
    case 'channel':
      return 'Channel';
    case 'audience':
      return 'Audience';
    case 'format':
      return 'Format';
    default:
      return stage;
  }
}

export { normalizeFormFieldOptions };
