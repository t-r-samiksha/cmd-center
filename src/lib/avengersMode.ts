export const AVENGERS_MODE_STORAGE_KEY = 'hidevs-avengers-mode';

export type AvengersModePreference = 'on' | 'off';

export function getStoredAvengersMode(): AvengersModePreference | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(AVENGERS_MODE_STORAGE_KEY);
    return stored === 'on' || stored === 'off' ? stored : null;
  } catch {
    return null;
  }
}

export function storeAvengersMode(mode: AvengersModePreference) {
  try {
    localStorage.setItem(AVENGERS_MODE_STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

/** First name for parentheses — "Punit Jain" → Punit; "S Srivarun" → Srivarun. */
export function realNameShortLabel(realName: string): string {
  const parts = realName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return realName;
  if (parts.length === 1) return parts[0];
  const first = parts[0];
  if (/^[A-Z]\.?$/i.test(first)) {
    return parts[1] || first;
  }
  return first;
}

/**
 * When Avengers mode is on and member has a codename: "Iron Man (Punit)".
 * Otherwise returns the real display name.
 */
export function formatAvengerDisplay(
  realName: string,
  avengerName: string | undefined,
  avengersEnabled: boolean
): string {
  const real = realName.trim() || realName;
  if (!avengersEnabled || !avengerName?.trim()) return real;
  const short = realNameShortLabel(real);
  return `${avengerName.trim()} (${short})`;
}
