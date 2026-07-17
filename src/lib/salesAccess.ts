import { getPrivilegedEmails, hasPrivilegedAccess } from '@/lib/privilegedAccess';

/** Emails with elevated access (monthly burning banner edits, marketing playbook, etc.). */
export const SALES_ALLOWED_EMAILS = getPrivilegedEmails();

export function canAccessSales(email: string | null | undefined): boolean {
  return hasPrivilegedAccess(email);
}

/** Default landing route after sign-in. */
export function getDefaultAppRoute(_email?: string | null): string {
  return '/tasks/dashboard';
}
