import { NextRequest, NextResponse } from 'next/server';
// TODO: re-import { verifyGoogleChat } from '@/lib/server/verifyGoogleChat' when auth is re-enabled below
import { extractMentions, type ChatMention } from '@/lib/server/extractMentions';
import { resolveGoogleChatUser, type ResolvedGoogleChatUser } from '@/lib/server/resolveUser';
import { validateAssignees } from '@/lib/server/validateAssignees';
import { parseIntentWithGemini, type GeminiParsedIntent } from '@/lib/server/gemini-intent';
import {
  getDraft,
  saveDraft,
  deleteDraft,
  applyAnswer,
  type ChatDraft,
  type ChatDraftExtractedFields,
} from '@/lib/server/chatDrafts';
import { createTask } from '@/lib/server/tasks/createTask';
import { readTasks } from '@/lib/server/tasks/readTasks';
import { updateTask } from '@/lib/server/tasks/updateTask';
import { deleteTask } from '@/lib/server/tasks/deleteTask';
import { findTaskByIdentifier } from '@/lib/server/tasks/findTask';
import {
  formatTaskCard,
  formatTaskList,
  formatError,
  formatMissingFieldQuestion,
} from '@/lib/server/chatFormatters';
import type { CommandTask, Department, TaskPriority } from '@/lib/server/tasks/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ChatEventBody = Record<string, any>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOGIN_URL = process.env.COMMAND_CENTER_URL || '';
const CONFIDENCE_THRESHOLD = 0.6;

function welcomeCard(): { text: string } {
  return {
    text:
      "👋 Hi! I'm the Command Center task bot. You can:\n\n" +
      '• Create a task: "@bot create a task to update the landing page for @samiksha by friday, high priority"\n' +
      '• View tasks: "@bot show my tasks" or "@bot show overdue marketing tasks"\n' +
      '• Update a task: "@bot mark the landing page task as done"\n' +
      '• Delete a task: "@bot delete the Q3 report task"\n\n' +
      'Tag teammates with @ so I can match assignees accurately.',
  };
}

// --- Read-intent timeframe helper ---------------------------------------

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function timeframeToDateRange(timeframe?: string): { dueBefore?: string; dueAfter?: string } {
  if (!timeframe) return {};
  const today = new Date().toISOString().slice(0, 10);

  switch (timeframe.toLowerCase()) {
    case 'overdue':
      return { dueBefore: today };
    case 'today':
      return { dueAfter: addDays(today, -1), dueBefore: addDays(today, 1) };
    case 'this week':
    case 'upcoming':
    case 'next 7 days':
      return { dueAfter: addDays(today, -1), dueBefore: addDays(today, 8) };
    default:
      return {};
  }
}

// --- Due-date parsing -------------------------------------------------

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

function isoDateFromParts(year: number, monthIdx: number, day: number): string {
  return new Date(Date.UTC(year, monthIdx, day)).toISOString().slice(0, 10);
}

/**
 * Converts a relative or explicit due-date phrase ("Friday", "tomorrow",
 * "next Monday", "end of week", "July 25", "7/25") into an ISO date, using
 * today (server clock, UTC) as the dynamic reference point. Falls back to
 * the raw trimmed text when nothing matches, so an answer we don't recognize
 * still reaches the draft instead of blocking the flow.
 */
function parseDueDateAnswer(text: string): string {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  if (!lower) return trimmed;

  const today = new Date().toISOString().slice(0, 10);
  if (lower === 'today') return today;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const todayDow = new Date(`${today}T00:00:00Z`).getUTCDay();

  if (lower === 'tomorrow') return addDays(today, 1);

  if (lower === 'end of week' || lower === 'eow') {
    const diff = (5 - todayDow + 7) % 7; // nearest Friday, including today
    return addDays(today, diff);
  }

  const dayMatch = lower.match(
    /^(?:(this|next)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/
  );
  if (dayMatch) {
    const [, qualifier, dayName] = dayMatch;
    const targetDow = DAY_NAMES.indexOf(dayName);
    let diff = (targetDow - todayDow + 7) % 7; // 0 = today, else days until next occurrence
    if (qualifier === 'next') diff = diff === 0 ? 7 : diff + 7;
    return addDays(today, diff);
  }

  const monthDayMatch = lower.match(
    /^(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?$/
  );
  if (monthDayMatch) {
    const [, monthName, dayStr] = monthDayMatch;
    const monthIdx = MONTH_NAMES.indexOf(monthName);
    const day = parseInt(dayStr, 10);
    const year = new Date(`${today}T00:00:00Z`).getUTCFullYear();
    let candidate = isoDateFromParts(year, monthIdx, day);
    if (candidate < today) candidate = isoDateFromParts(year + 1, monthIdx, day);
    return candidate;
  }

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (slashMatch) {
    const [, monthStr, dayStr, yearStr] = slashMatch;
    const monthIdx = parseInt(monthStr, 10) - 1;
    const day = parseInt(dayStr, 10);
    const explicitYear = yearStr
      ? (yearStr.length === 2 ? 2000 + parseInt(yearStr, 10) : parseInt(yearStr, 10))
      : undefined;
    const year = explicitYear ?? new Date(`${today}T00:00:00Z`).getUTCFullYear();
    let candidate = isoDateFromParts(year, monthIdx, day);
    if (!explicitYear && candidate < today) candidate = isoDateFromParts(year + 1, monthIdx, day);
    return candidate;
  }

  return trimmed;
}

// --- Draft answer parsing -------------------------------------------------

const FRESH_COMMAND_VERBS = ['create', 'show', 'view', 'mark', 'update', 'delete', 'list'];
const FRESH_COMMAND_MAX_WORDS = 8;

/**
 * A pending draft's pendingField is the strongest signal we have: if a draft is
 * waiting on an answer, assume the incoming message is that answer — even if
 * it's a bare word like "high" or "Friday" that happens to look command-like
 * out of context. Only override this when the message unmistakably opens with
 * a new intent verb as its very first word, or is long enough to clearly be a
 * whole new sentence rather than a short answer.
 */
function looksLikeFreshCommand(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  const words = trimmed.split(/\s+/);
  if (words.length > FRESH_COMMAND_MAX_WORDS) return true;

  const firstWord = words[0]?.toLowerCase().replace(/[^a-z]/g, '') || '';
  return FRESH_COMMAND_VERBS.includes(firstWord);
}

/** Gemini's missingRequired uses "assignee" (singular); the draft schema stores "assignees". */
function normalizeMissingFieldName(field: string): string {
  return field === 'assignee' ? 'assignees' : field;
}

async function parseAnswerForField(fieldName: string, answerText: string): Promise<unknown> {
  const trimmed = answerText.trim();

  if (fieldName === 'priority') {
    const normalized = trimmed.toLowerCase();
    return ['urgent', 'high', 'medium', 'low'].includes(normalized) ? normalized : trimmed;
  }

  if (fieldName === 'department') {
    const normalized = trimmed.toLowerCase();
    return ['product', 'sales', 'marketing'].includes(normalized) ? normalized : trimmed;
  }

  if (fieldName === 'dueDate') {
    return parseDueDateAnswer(trimmed);
  }

  return trimmed;
}

// --- Create finalization ---------------------------------------------------

async function finalizeCreate(
  senderEmail: string,
  threadId: string,
  fields: ChatDraftExtractedFields,
  mentionedUsers: ChatMention[]
): Promise<NextResponse> {
  const rawAssignees = (fields.assignees || []).map(String);
  console.log('[WEBHOOK] Finalizing create — draft assignees value:', JSON.stringify(rawAssignees));
  const { valid, invalid } = await validateAssignees(rawAssignees, mentionedUsers);
  const uniqueAssignees = Array.from(new Map(valid.map((v) => [v.email, v])).values());
  const emails = uniqueAssignees.map((v) => v.email);
  const displayNames = uniqueAssignees.map((v) => v.displayName);

  if (!emails.length) {
    return NextResponse.json(
      formatError(
        invalid.length
          ? `I couldn't match ${invalid.join(', ')} to anyone on the team. Try @mentioning them.`
          : 'Who should this be assigned to? Use @mentions for accuracy.'
      )
    );
  }

  try {
    const taskId = await createTask({
      title: fields.title || 'Untitled task',
      description: fields.description,
      priority: (fields.priority as TaskPriority) || 'medium',
      assignees: emails,
      department: fields.department as Department,
      dueDate: fields.dueDate || new Date().toISOString().slice(0, 10),
      tags: fields.tags,
      createdBy: senderEmail,
    });

    await deleteDraft(senderEmail, threadId);

    return NextResponse.json(
      formatTaskCard('create', taskId, {
        title: fields.title || 'Untitled task',
        assignees: displayNames,
        dueDate: fields.dueDate,
        priority: fields.priority,
        status: 'todo',
      })
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create task';
    return NextResponse.json(formatError(message));
  }
}

// --- Intent handlers ---------------------------------------------------

async function handleCreateIntent(
  senderEmail: string,
  threadId: string,
  parsed: GeminiParsedIntent,
  mentionedUsers: ChatMention[]
): Promise<NextResponse> {
  const extractedFields: ChatDraftExtractedFields = {
    title: parsed.create?.title,
    description: parsed.create?.description,
    priority: parsed.create?.priority,
    assignees: parsed.create?.assignees,
    department: parsed.create?.department,
    dueDate: parsed.create?.dueDate,
    tags: parsed.create?.tags,
  };

  const missing = (parsed.missingRequired || []).map(normalizeMissingFieldName);

  if (missing.length > 0) {
    const draft: ChatDraft = {
      intent: 'create',
      extractedFields,
      pendingField: missing[0],
      createdAt: new Date().toISOString(),
    };
    await saveDraft(senderEmail, threadId, draft);
    return NextResponse.json(formatMissingFieldQuestion(missing[0], draft));
  }

  return finalizeCreate(senderEmail, threadId, extractedFields, mentionedUsers);
}

async function handleReadIntent(
  parsed: GeminiParsedIntent,
  mentionedUsers: ChatMention[]
): Promise<NextResponse> {
  const readParams = parsed.read || {};

  let assigneeEmail: string | undefined;
  if (readParams.assignee) {
    if (EMAIL_REGEX.test(readParams.assignee)) {
      assigneeEmail = readParams.assignee.toLowerCase();
    } else {
      const mention = mentionedUsers.find(
        (m) => m.displayName.toLowerCase() === readParams.assignee!.toLowerCase()
      );
      assigneeEmail = mention?.email;
    }
  }

  const { dueBefore, dueAfter } = timeframeToDateRange(readParams.timeframe);
  const limit = 10;

  const tasks = await readTasks({
    assignee: assigneeEmail,
    status: readParams.status,
    department: readParams.department,
    priority: readParams.priority,
    searchText: readParams.keyword,
    dueBefore,
    dueAfter,
    limit,
  });

  return NextResponse.json(formatTaskList(tasks, tasks.length === limit ? undefined : tasks.length));
}

function multiMatchResponse(identifier: string, matches: CommandTask[]): NextResponse {
  const list = matches.map((t, i) => `${i + 1}. ${t.title}`).join('\n');
  return NextResponse.json({
    text: `I found multiple tasks matching "${identifier}":\n${list}\n\nCould you be more specific?`,
  });
}

async function handleUpdateIntent(
  parsed: GeminiParsedIntent,
  user: ResolvedGoogleChatUser
): Promise<NextResponse> {
  const update = parsed.update;
  if (!update?.taskIdentifier) {
    return NextResponse.json(formatError('Which task would you like to update?'));
  }

  const found = await findTaskByIdentifier(update.taskIdentifier);
  if (!found) {
    return NextResponse.json(formatError(`I couldn't find a task matching "${update.taskIdentifier}".`));
  }
  if (Array.isArray(found)) {
    return multiMatchResponse(update.taskIdentifier, found);
  }

  const ok = await updateTask(found.id, update.changes as Partial<CommandTask>, user.displayName);
  if (!ok) {
    return NextResponse.json(formatError('That task no longer exists.'));
  }

  const updated = { ...found, ...update.changes } as CommandTask;
  return NextResponse.json(
    formatTaskCard('update', found.id, {
      title: updated.title,
      assignees: updated.assignees,
      dueDate: updated.dueDate,
      priority: updated.priority,
      status: updated.status,
    })
  );
}

async function handleDeleteIntent(
  parsed: GeminiParsedIntent,
  user: ResolvedGoogleChatUser
): Promise<NextResponse> {
  const del = parsed.delete;
  if (!del?.taskIdentifier) {
    return NextResponse.json(formatError('Which task would you like to delete?'));
  }

  const found = await findTaskByIdentifier(del.taskIdentifier);
  if (!found) {
    return NextResponse.json(formatError(`I couldn't find a task matching "${del.taskIdentifier}".`));
  }
  if (Array.isArray(found)) {
    return multiMatchResponse(del.taskIdentifier, found);
  }

  const ok = await deleteTask(found.id, user.email);
  if (!ok) {
    return NextResponse.json(formatError('That task no longer exists.'));
  }

  return NextResponse.json(
    formatTaskCard('delete', found.id, {
      title: found.title,
      assignees: found.assignees,
      dueDate: found.dueDate,
      priority: found.priority,
      status: found.status,
    })
  );
}

async function handleDraftAnswer(
  senderEmail: string,
  threadId: string,
  draft: ChatDraft,
  answerText: string,
  mentionedUsers: ChatMention[]
): Promise<NextResponse> {
  const fieldName = draft.pendingField;
  if (!fieldName) {
    await deleteDraft(senderEmail, threadId);
    return NextResponse.json(formatError('Something went wrong with that draft — please start over.'));
  }

  if (fieldName === 'assignees') {
    const names = answerText
      .trim()
      .split(/,| and /i)
      .map((s) => s.trim())
      .filter(Boolean);

    console.log('[WEBHOOK] Assignee answer:', answerText);
    const result = await validateAssignees(names, mentionedUsers);
    console.log('[WEBHOOK] Validation result:', JSON.stringify(result));

    if (result.invalid.length > 0) {
      return NextResponse.json(
        formatError(
          `${result.invalid.join(', ')} not found in Command Center. Use @mentions for accuracy, or try a different name.`
        )
      );
    }

    const { draft: updatedDraft, missingRequired } = applyAnswer(
      draft,
      'assignees',
      result.valid.map((v) => v.email)
    );

    if (missingRequired) {
      await saveDraft(senderEmail, threadId, updatedDraft);
      return NextResponse.json(formatMissingFieldQuestion(missingRequired, updatedDraft));
    }

    return finalizeCreate(senderEmail, threadId, updatedDraft.extractedFields, mentionedUsers);
  }

  const parsedAnswer = await parseAnswerForField(fieldName, answerText);
  const { draft: updatedDraft, missingRequired } = applyAnswer(draft, fieldName, parsedAnswer);

  if (missingRequired) {
    await saveDraft(senderEmail, threadId, updatedDraft);
    return NextResponse.json(formatMissingFieldQuestion(missingRequired, updatedDraft));
  }

  return finalizeCreate(senderEmail, threadId, updatedDraft.extractedFields, mentionedUsers);
}

// --- Message handling -------------------------------------------------

async function handleMessage(body: ChatEventBody): Promise<NextResponse> {
  const senderEmail: string | undefined = body?.message?.sender?.email || body?.user?.email;
  if (!senderEmail) {
    return NextResponse.json(formatError('Could not identify your account from this message.'));
  }

  const outcome = await resolveGoogleChatUser(senderEmail);
  if (!outcome.found) {
    const loginHint = LOGIN_URL ? ` at ${LOGIN_URL}` : '';
    const messages: Record<typeof outcome.reason, string> = {
      not_registered: `You're not registered in Command Center. Please log in${loginHint} first.`,
      former_employee: 'Your Command Center access has been revoked.',
      whitelisted_pending: `You're whitelisted but haven't logged in to Command Center yet. Please log in${loginHint} first to activate your account.`,
    };
    return NextResponse.json(formatError(messages[outcome.reason]));
  }
  const user = outcome.user;

  const mentionedUsers = extractMentions(body?.message?.annotations, process.env.BOT_EMAIL || '');

  const argumentText: string = String(
    body?.message?.argumentText ?? body?.message?.text ?? ''
  ).trim();

  if (!argumentText) {
    return NextResponse.json(welcomeCard());
  }

  const threadId: string =
    body?.message?.thread?.name || body?.message?.name || `${senderEmail}:no-thread`;

  console.log('[WEBHOOK] Checking draft for:', senderEmail, threadId);
  const existingDraft = await getDraft(senderEmail, threadId);
  console.log('[WEBHOOK] Draft found:', existingDraft ? JSON.stringify(existingDraft) : 'null');

  const isFreshCommand = looksLikeFreshCommand(argumentText);
  console.log('[WEBHOOK] Fresh-command decision:', {
    text: argumentText,
    draftFound: !!existingDraft,
    pendingField: existingDraft?.pendingField ?? null,
    classification: isFreshCommand ? 'fresh' : 'draft answer',
  });

  if (existingDraft) {
    if (isFreshCommand) {
      console.log('[WEBHOOK] Message looks like a fresh command — discarding stale draft.');
      await deleteDraft(senderEmail, threadId);
    } else {
      return handleDraftAnswer(senderEmail, threadId, existingDraft, argumentText, mentionedUsers);
    }
  }

  const parsed = await parseIntentWithGemini(argumentText, mentionedUsers);
  console.log('[WEBHOOK] Gemini parsed result:', JSON.stringify(parsed));

  if (parsed.confidence < CONFIDENCE_THRESHOLD || parsed.clarificationNeeded) {
    return NextResponse.json(
      formatError(parsed.clarificationNeeded || "I'm not confident I understood that — could you rephrase?")
    );
  }

  switch (parsed.intent) {
    case 'create':
      return handleCreateIntent(senderEmail, threadId, parsed, mentionedUsers);
    case 'read':
      return handleReadIntent(parsed, mentionedUsers);
    case 'update':
      return handleUpdateIntent(parsed, user);
    case 'delete':
      return handleDeleteIntent(parsed, user);
    default:
      return NextResponse.json(formatError("I'm not sure what you'd like me to do."));
  }
}

// --- Route entrypoint -------------------------------------------------

export async function POST(req: NextRequest): Promise<NextResponse> {
  // TODO: Re-enable auth verification after testing
  // const isValid = await verifyGoogleChat(req);
  // if (!isValid) {
  //   return NextResponse.json({ text: 'Unauthorized' }, { status: 401 });
  // }
  console.log('[WEBHOOK] Request received:', new Date().toISOString());

  try {
    let body: ChatEventBody;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ text: '⚠️ Invalid request body.' }, { status: 400 });
    }

    console.log('[WEBHOOK] Body:', JSON.stringify(body, null, 2));

    if (body.type === 'ADDED_TO_SPACE') {
      return NextResponse.json(welcomeCard());
    }

    if (body.type === 'REMOVED_FROM_SPACE') {
      return NextResponse.json({ text: '' });
    }

    if (body.type !== 'MESSAGE') {
      return NextResponse.json({ text: '' });
    }

    return await handleMessage(body);
  } catch (error) {
    console.error('[WEBHOOK] Error:', error);
    return NextResponse.json(
      formatError('Something went wrong handling that request. Please try again.')
    );
  }
}
