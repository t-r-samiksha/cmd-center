import { Timestamp } from 'firebase-admin/firestore';
import { db } from '@/lib/server/firebase-admin';

const DRAFTS_COLLECTION = 'chatDrafts';
const DRAFT_TTL_MS = 10 * 60 * 1000;

export type ChatDraftIntent = 'create' | 'read' | 'update' | 'delete';

export interface ChatDraftExtractedFields {
  title?: string;
  description?: string;
  priority?: string;
  assignees?: string[];
  department?: string;
  dueDate?: string;
  tags?: string[];
  subtasks?: string[];
  [key: string]: unknown;
}

export interface ChatDraft {
  intent: ChatDraftIntent;
  extractedFields: ChatDraftExtractedFields;
  pendingField?: string;
  createdAt: string;
}

interface StoredChatDraft extends ChatDraft {
  /**
   * Mirrors createdAt + 10min as a Firestore Timestamp so a TTL policy can be
   * configured on this field in the console for automatic cleanup. getDraft
   * also enforces the 10-minute expiry itself, so drafts expire correctly
   * even without that policy set up.
   */
  expiresAt: Timestamp;
}

const REQUIRED_CREATE_FIELDS: string[] = ['title', 'assignees', 'dueDate', 'priority', 'department'];

/** Firestore doc IDs can't contain "/" — threadId is a resource name like "spaces/x/threads/y". */
function sanitizeForDocId(value: string): string {
  return value.replace(/\//g, '_');
}

function draftDocId(userEmail: string, threadId: string): string {
  const email = sanitizeForDocId(userEmail.toLowerCase().trim());
  const thread = sanitizeForDocId(threadId);
  return `${email}_${thread}`;
}

function isExpired(draft: ChatDraft): boolean {
  const createdAtMs = new Date(draft.createdAt).getTime();
  if (Number.isNaN(createdAtMs)) return true;
  return Date.now() - createdAtMs > DRAFT_TTL_MS;
}

function isFieldFilled(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function nextMissingField(draft: ChatDraft): string | undefined {
  if (draft.intent !== 'create') return undefined;
  return REQUIRED_CREATE_FIELDS.find(
    (field) => !isFieldFilled(draft.extractedFields[field])
  );
}

/** Saves a pending draft at doc ID `{userEmail}_{threadId}` with a 10-minute TTL. */
export async function saveDraft(
  userEmail: string,
  threadId: string,
  draft: Omit<ChatDraft, 'createdAt'> & { createdAt?: string }
): Promise<void> {
  const createdAt = draft.createdAt || new Date().toISOString();
  const payload: StoredChatDraft = {
    intent: draft.intent,
    extractedFields: draft.extractedFields,
    pendingField: draft.pendingField,
    createdAt,
    expiresAt: Timestamp.fromMillis(new Date(createdAt).getTime() + DRAFT_TTL_MS),
  };

  await db.collection(DRAFTS_COLLECTION).doc(draftDocId(userEmail, threadId)).set(payload);
}

/** Returns the draft if present and unexpired; deletes and returns null if expired. */
export async function getDraft(userEmail: string, threadId: string): Promise<ChatDraft | null> {
  const ref = db.collection(DRAFTS_COLLECTION).doc(draftDocId(userEmail, threadId));
  const snap = await ref.get();
  if (!snap.exists) return null;

  const draft = snap.data() as StoredChatDraft;
  if (isExpired(draft)) {
    await ref.delete();
    return null;
  }

  const { intent, extractedFields, pendingField, createdAt } = draft;
  return { intent, extractedFields, pendingField, createdAt };
}

/** Removes a draft once its task has been finalized (created/updated/cancelled). */
export async function deleteDraft(userEmail: string, threadId: string): Promise<void> {
  await db.collection(DRAFTS_COLLECTION).doc(draftDocId(userEmail, threadId)).delete();
}

export interface ApplyAnswerResult {
  draft: ChatDraft;
  /** Name of the next required field still missing, or null once everything is filled. */
  missingRequired: string | null;
}

/** Merges a user's answer into the draft and computes the next missing required field. */
export function applyAnswer(
  draft: ChatDraft,
  fieldName: string,
  answer: unknown
): ApplyAnswerResult {
  const extractedFields: ChatDraftExtractedFields = {
    ...draft.extractedFields,
    [fieldName]: answer,
  };

  const merged: ChatDraft = { ...draft, extractedFields };
  const missingRequired = nextMissingField(merged) ?? null;
  merged.pendingField = missingRequired ?? undefined;

  return { draft: merged, missingRequired };
}
