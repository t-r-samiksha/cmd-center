import { isMockMode, MOCK_ALLOWED_EMAILS } from '@/lib/mockMode';

/**
 * Comma-separated emails in NEXT_PUBLIC_PRIVILEGED_EMAILS.
 * Used for monthly burning banner edits, marketing playbook, and other privileged features.
 * In mock mode, the demo allowlist emails are always privileged.
 */
function parsePrivilegedEmails(): readonly string[] {
  const raw = process.env.NEXT_PUBLIC_PRIVILEGED_EMAILS ?? '';
  const fromEnv = raw
    .split(',')
    .map((e) => e.toLowerCase().trim())
    .filter(Boolean);

  if (isMockMode()) {
    const merged = new Set<string>([
      ...MOCK_ALLOWED_EMAILS.map((e) => e.toLowerCase()),
      ...fromEnv,
    ]);
    return [...merged];
  }

  return fromEnv;
}

let cached: readonly string[] | null = null;

export function getPrivilegedEmails(): readonly string[] {
  if (cached === null) {
    cached = parsePrivilegedEmails();
  }
  return cached;
}

export function hasPrivilegedAccess(email: string | null | undefined): boolean {
  if (!email) return false;
  return getPrivilegedEmails().includes(email.toLowerCase().trim());
}
