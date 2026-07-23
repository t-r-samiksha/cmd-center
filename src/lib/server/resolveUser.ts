import { db } from '@/lib/server/firebase-admin';

const USERS_COLLECTION = 'users';
const WHITELIST_COLLECTION = 'whitelist';

export interface ResolvedGoogleChatUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'employee';
  department?: string;
  team?: string;
  status: string;
}

/**
 * `found: false` carries a `reason` instead of a bare null so the caller can
 * message "you're not whitelisted" differently from "you're whitelisted but
 * haven't signed into the dashboard yet" differently from "your access was
 * revoked" — collapsing all three into `null` would lose that distinction.
 */
export type ResolveUserOutcome =
  | { found: true; user: ResolvedGoogleChatUser }
  | { found: false; reason: 'not_registered' | 'former_employee' | 'whitelisted_pending' };

/** Resolves a Google Chat sender's email against `users`, falling back to `whitelist`. */
export async function resolveGoogleChatUser(senderEmail: string): Promise<ResolveUserOutcome> {
  const email = senderEmail.toLowerCase().trim();

  const usersSnap = await db
    .collection(USERS_COLLECTION)
    .where('email', '==', email)
    .limit(1)
    .get();

  if (!usersSnap.empty) {
    const docSnap = usersSnap.docs[0];
    const data = docSnap.data();

    if (data.status === 'former') {
      return { found: false, reason: 'former_employee' };
    }

    return {
      found: true,
      user: {
        uid: docSnap.id,
        email: (data.email as string) || email,
        displayName: (data.displayName as string) || email.split('@')[0],
        role: (data.role as 'admin' | 'employee') || 'employee',
        department: data.department as string | undefined,
        team: data.team as string | undefined,
        status: (data.status as string) || 'active',
      },
    };
  }

  const whitelistSnap = await db.collection(WHITELIST_COLLECTION).doc(email).get();
  if (whitelistSnap.exists) {
    return { found: false, reason: 'whitelisted_pending' };
  }

  return { found: false, reason: 'not_registered' };
}
