/** Offline / demo mode — no Firebase, Luma, or prod DB required. */
export function isMockMode(): boolean {
  if (process.env.NEXT_PUBLIC_USE_MOCK === 'true') return true;
  if (process.env.NEXT_PUBLIC_USE_MOCK === 'false') return false;
  return !process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
}

export const MOCK_ALLOWED_EMAILS = [
  'trsamiksha.it2024@citchennai.net',
  'ssreya483@gmail.com',
  'avenger3202@gmail.com',
] as const;

export function isMockAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.toLowerCase().trim();
  return MOCK_ALLOWED_EMAILS.some((e) => e === normalized);
}

export const MOCK_SESSION_KEY = 'hidevs.cc.mock.session';
export const LOCAL_DB_KEY = 'hidevs.cc.v1.db';
export const LOCAL_DB_SEEDED_KEY = 'hidevs.cc.v1.seeded';
