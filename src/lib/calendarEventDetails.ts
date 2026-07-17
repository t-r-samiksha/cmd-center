import { firstNonEmptyStr } from '@/lib/marketingInitiatives';
import { resolveEventMode, eventModeLabel } from '@/lib/eventMode';

export interface CalendarItemDetails {
  name: string;
  mode: string;
  venue: string;
  eventType: string;
  eventLink: string;
  isProgram: boolean;
}

export function formatEventHref(link: string): string {
  if (!link.trim()) return '';
  return link.startsWith('http') ? link : `https://${link}`;
}

export function getCalendarItemDetails(
  item: Record<string, unknown>,
  calendarType: 'event' | 'program'
): CalendarItemDetails {
  const isProgram = calendarType === 'program';
  const name = firstNonEmptyStr(item, ['name', 'title', 'f1']) || 'Untitled';

  const city = firstNonEmptyStr(item, ['city', 'if4']);
  const partnered = firstNonEmptyStr(item, ['partneredLocations', 'if3', 'location']);
  const venue =
    city && partnered ? `${city} · ${partnered}` : city || partnered || 'TBA';

  const mode = eventModeLabel(resolveEventMode(item));

  const eventType = isProgram
    ? 'Platform event'
    : (typeof item.eventType === 'string' && item.eventType.trim()) ||
      firstNonEmptyStr(item, ['f3']) ||
      'General';

  const eventLink = firstNonEmptyStr(item, ['eventLink', 'if6']);
  const luma = item.luma as
    | { eventMeta?: { url?: string }; lumaEventId?: string }
    | undefined;
  const lumaUrl =
    luma?.eventMeta?.url ||
    (luma?.lumaEventId ? `https://lu.ma/${luma.lumaEventId}` : '');

  return {
    name,
    mode,
    venue,
    eventType,
    eventLink: eventLink || lumaUrl,
    isProgram,
  };
}
