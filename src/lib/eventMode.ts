export type EventMode = string;

const MODE_VALUES = new Set<string>(['online', 'offline', 'both']);

export function isOnlineOfflineValue(value: string): boolean {
  return MODE_VALUES.has(value.trim().toLowerCase());
}

/** Resolve online/offline without conflating legacy `type` values (e.g. Hackathon). */
export function resolveEventMode(ev: Record<string, unknown>): string {
  const explicit = ev.eventMode;
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim().toLowerCase();
  }

  const legacyType = typeof ev.type === 'string' ? ev.type.trim().toLowerCase() : '';
  if (legacyType === 'online' || legacyType === 'offline' || legacyType === 'both') {
    return legacyType;
  }

  const city = String(ev.city ?? ev.if4 ?? '').toLowerCase();
  const partnered = String(
    ev.partneredLocations ?? ev.if3 ?? ev.location ?? ''
  ).toLowerCase();
  const locCombined = `${city} ${partnered}`;
  if (locCombined.includes('online')) return 'online';
  if (city || partnered) return 'offline';
  return 'offline';
}

export function eventModeLabel(mode: string): string {
  if (!mode) return '—';
  return mode.charAt(0).toUpperCase() + mode.slice(1);
}
