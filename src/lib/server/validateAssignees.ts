import { db } from '@/lib/server/firebase-admin';
import type { ChatMention } from '@/lib/server/extractMentions';

const USERS_COLLECTION = 'users';

export interface ValidatedAssignee {
  displayName: string;
  email: string;
}

export interface ValidateAssigneesResult {
  valid: ValidatedAssignee[];
  invalid: string[];
}

async function findUserByEmail(email: string): Promise<ValidatedAssignee | null> {
  const normalizedEmail = email.toLowerCase().trim();
  console.log('[VALIDATE_ASSIGNEES] Query: users where email ==', normalizedEmail);
  const snap = await db
    .collection(USERS_COLLECTION)
    .where('email', '==', normalizedEmail)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const data = snap.docs[0].data();
  return {
    displayName: (data.displayName as string) || normalizedEmail.split('@')[0],
    email: (data.email as string) || normalizedEmail,
  };
}

async function findUserByDisplayName(name: string): Promise<ValidatedAssignee | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;

  console.log('[VALIDATE_ASSIGNEES] Query: users where displayName ==', trimmed);
  const exactSnap = await db
    .collection(USERS_COLLECTION)
    .where('displayName', '==', trimmed)
    .limit(1)
    .get();
  if (!exactSnap.empty) {
    const data = exactSnap.docs[0].data();
    return {
      displayName: (data.displayName as string) || trimmed,
      email: ((data.email as string) || '').toLowerCase(),
    };
  }

  // Firestore has no case-insensitive query operator, so an exact-match miss
  // falls back to scanning the (small) users collection in memory.
  const needle = trimmed.toLowerCase();
  const allSnap = await db.collection(USERS_COLLECTION).get();
  const match = allSnap.docs.find(
    (docSnap) => ((docSnap.data().displayName as string) || '').toLowerCase() === needle
  );
  if (!match) return null;
  const data = match.data();
  return {
    displayName: (data.displayName as string) || trimmed,
    email: ((data.email as string) || '').toLowerCase(),
  };
}

/**
 * Confirms a list of assignee display names against real users. A name that
 * matches a verified @mention is resolved by that mention's email directly
 * (fast, unambiguous); anything else falls back to a displayName lookup.
 * Returns each confirmed match's email alongside its displayName, since
 * callers ultimately need emails to store on a task.
 */
export async function validateAssignees(
  assigneeNames: string[],
  mentionedUsers: ChatMention[]
): Promise<ValidateAssigneesResult> {
  const valid: ValidatedAssignee[] = [];
  const invalid: string[] = [];

  for (const rawName of assigneeNames) {
    const name = rawName.trim();
    if (!name) continue;

    const mention = mentionedUsers.find(
      (m) => m.displayName.toLowerCase() === name.toLowerCase()
    );

    console.log(
      '[VALIDATE_ASSIGNEES] Looking up assignee:',
      name,
      mention ? `(matched chat mention -> ${mention.email})` : '(no chat mention match)'
    );

    // A mention still has to resolve to a real Command Center user — someone
    // @mentioned in Chat but not registered here (e.g. an external guest)
    // should not be assignable.
    //
    // For everything else, `name` may be either a display name (e.g. "Samiksha",
    // typed by the user) or an already-resolved email (e.g. stored on the draft
    // from a prior answer) — try both lookups rather than assuming the shape.
    const user = mention
      ? await findUserByEmail(mention.email)
      : (await findUserByEmail(name)) || (await findUserByDisplayName(name));

    if (user && user.email) {
      valid.push(user);
    } else {
      invalid.push(name);
    }
  }

  return { valid, invalid };
}
