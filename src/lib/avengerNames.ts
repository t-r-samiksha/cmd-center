/** MCU-style codenames available for admin assignment (one per person). */
export const AVENGER_CODENAMES = [
  'Ant-Man',
  'Black Panther',
  'Black Widow',
  'Captain America',
  'Captain Marvel',
  'Doctor Strange',
  'Falcon',
  'Gamora',
  'Groot',
  'Hawkeye',
  'Hulk',
  'Iron Man',
  'Kate Bishop',
  'Loki',
  'Moon Knight',
  'Ms. Marvel',
  'Nick Fury',
  'Okoye',
  'Rocket',
  'Scarlet Witch',
  'Shang-Chi',
  'She-Hulk',
  'Spider-Man',
  'Star-Lord',
  'Thor',
  'Vision',
  'War Machine',
  'Wasp',
  'Winter Soldier',
] as const;

export type AvengerCodename = (typeof AVENGER_CODENAMES)[number];

export function isAvengerCodename(value: string): value is AvengerCodename {
  return (AVENGER_CODENAMES as readonly string[]).includes(value);
}

/** Codenames already taken by other users (excludes `excludeEmail`). */
export function getTakenAvengerNames(
  users: { email?: string; avengerName?: string }[],
  excludeEmail?: string
): Set<string> {
  const exclude = excludeEmail?.toLowerCase().trim();
  const taken = new Set<string>();
  for (const u of users) {
    const email = u.email?.toLowerCase().trim();
    if (!u.avengerName?.trim()) continue;
    if (exclude && email === exclude) continue;
    taken.add(u.avengerName.trim());
  }
  return taken;
}

/** Options for a dropdown: all codenames minus taken, always including current assignment. */
export function getAvailableAvengerOptions(
  users: { email?: string; avengerName?: string }[],
  forEmail?: string,
  currentValue?: string
): string[] {
  const taken = getTakenAvengerNames(users, forEmail);
  const options = AVENGER_CODENAMES.filter((name) => !taken.has(name));
  const current = currentValue?.trim();
  if (current && !options.includes(current as AvengerCodename)) {
    return [current, ...options].sort((a, b) => a.localeCompare(b));
  }
  return [...options];
}
