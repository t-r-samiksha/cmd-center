import type { Department, TaskPriority } from '@/types/task';
import { DEPARTMENTS } from '@/types/task';
import type { TeamMember } from './useTeamRoster';
import { findMemberByToken } from './useTeamRoster';

export interface ComposeDraft {
  title: string;
  assignees: string[];
  department: Department | null;
  dueDate: string | null;
  priority: TaskPriority;
}

export type ComposeField = 'title' | 'assignee' | 'department' | 'dueDate';

export interface ParsedCompose {
  draft: ComposeDraft;
  titleText: string;
  missingFields: ComposeField[];
  isComplete: boolean;
}

const EMPTY_DRAFT: ComposeDraft = {
  title: '',
  assignees: [],
  department: null,
  dueDate: null,
  priority: 'medium',
};

function parseDateToken(raw: string): string | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (t === 'today') {
    return formatIso(today);
  }
  if (t === 'tomorrow') {
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return formatIso(d);
  }
  if (t === 'eow' || t === 'end-of-week' || t === 'week') {
    const d = new Date(today);
    const day = d.getDay();
    const diff = day === 0 ? 0 : 7 - day;
    d.setDate(d.getDate() + diff);
    return formatIso(d);
  }
  if (t === 'eom' || t === 'end-of-month' || t === 'month') {
    const d = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    return formatIso(d);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;

  const isoMatch = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const shortMatch = t.match(/^([a-z]{3})-(\d{1,2})$/);
  if (shortMatch) {
    const [, mon, day] = shortMatch;
    const monthIdx = [
      'jan', 'feb', 'mar', 'apr', 'may', 'jun',
      'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
    ].indexOf(mon);
    if (monthIdx >= 0) {
      let year = today.getFullYear();
      const candidate = new Date(year, monthIdx, parseInt(day, 10));
      if (candidate < today) year += 1;
      return formatIso(new Date(year, monthIdx, parseInt(day, 10)));
    }
  }

  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    return formatIso(new Date(parsed));
  }

  return null;
}

function formatIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseDepartmentToken(raw: string): Department | null {
  const t = raw.trim().toLowerCase().replace(/^#/, '');
  const found = DEPARTMENTS.find(
    (d) => d.id === t || d.label.toLowerCase() === t
  );
  return found?.id ?? null;
}

function extractInlineTriggers(
  text: string,
  members: TeamMember[]
): { cleaned: string; draft: Partial<ComposeDraft> } {
  let cleaned = text;
  const draft: Partial<ComposeDraft> = { assignees: [] };

  const assigneeMatches = [...text.matchAll(/@([\w.@+-]+)/gi)];
  for (const m of assigneeMatches) {
    const member = findMemberByToken(m[1], members);
    if (member && !draft.assignees!.includes(member.email)) {
      draft.assignees!.push(member.email);
    }
    cleaned = cleaned.replace(m[0], '').trim();
  }

  const deptMatch = text.match(/#(\w+)/i);
  if (deptMatch) {
    const dept = parseDepartmentToken(deptMatch[1]);
    if (dept) draft.department = dept;
    cleaned = cleaned.replace(deptMatch[0], '').trim();
  }

  const dateMatch = text.match(/!([\w-]+)/i);
  if (dateMatch) {
    const date = parseDateToken(dateMatch[1]);
    if (date) draft.dueDate = date;
    cleaned = cleaned.replace(dateMatch[0], '').trim();
  }

  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return { cleaned, draft };
}

function parseDelimiterForm(
  text: string,
  members: TeamMember[]
): ComposeDraft | null {
  if (!text.includes(' - ')) return null;

  const parts = text.split(' - ');
  const title = parts[0]?.trim() || '';
  if (!title) return null;

  const draft: ComposeDraft = { ...EMPTY_DRAFT, title };

  // Strict order: title - assignee - dept - date (single assignee only)
  const assigneeSeg = parts[1]?.trim();
  if (assigneeSeg) {
    const token = assigneeSeg.replace(/^@/, '');
    const member = findMemberByToken(token, members);
    // Only resolve assignee when @ prefix is present (avoid "dee" → dept jump)
    if (assigneeSeg.startsWith('@') && member) {
      draft.assignees = [member.email];
    }
  }

  const deptSeg = parts[2]?.trim();
  if (deptSeg) {
    const dept = parseDepartmentToken(deptSeg.startsWith('#') ? deptSeg : `#${deptSeg}`);
    if (dept) draft.department = dept;
  }

  const dateSeg = parts[3]?.trim();
  if (dateSeg) {
    const date = parseDateToken(dateSeg.replace(/^!/, ''));
    if (date) draft.dueDate = date;
  }

  return draft;
}

/** Which delimiter field is being edited (0=title, 1=assignee, 2=dept, 3=date). */
export function getDelimiterFieldIndex(text: string): number {
  if (!text.includes(' - ')) return 0;
  const parts = text.split(' - ');
  if (text.endsWith(' - ')) return Math.min(parts.length - 1, 3);
  return Math.min(parts.length - 1, 3);
}

/** Popover field for strict delimiter flow: title - assignee - dept - date. */
export function inferDelimiterPopoverField(text: string): ComposeField | null {
  if (!text.includes(' - ')) return null;
  const idx = getDelimiterFieldIndex(text);
  if (idx === 1) return 'assignee';
  if (idx === 2) return 'department';
  if (idx === 3) return 'dueDate';
  return null;
}

/** Query text for the segment currently being typed in delimiter mode. */
export function getDelimiterSegmentQuery(text: string): string {
  if (!text.includes(' - ')) return '';
  if (text.endsWith(' - ')) return '';
  const idx = text.lastIndexOf(' - ');
  return text.slice(idx + 3);
}

export function parseQuickCompose(
  text: string,
  members: TeamMember[],
  existingDraft?: Partial<ComposeDraft>
): ParsedCompose {
  const base: ComposeDraft = {
    ...EMPTY_DRAFT,
    ...existingDraft,
    assignees: existingDraft?.assignees ? [...existingDraft.assignees] : [],
  };

  let working = text.trim();
  if (working.startsWith('/ai')) {
    working = working.slice(3).trim();
  }

  const delimiterDraft = parseDelimiterForm(working, members);
  if (delimiterDraft) {
    const draft: ComposeDraft = {
      ...base,
      title: delimiterDraft.title || base.title,
      assignees: delimiterDraft.assignees.length
        ? delimiterDraft.assignees
        : base.assignees,
      department: delimiterDraft.department ?? base.department,
      dueDate: delimiterDraft.dueDate ?? base.dueDate,
    };
    return finalize(draft, working);
  }

  const { cleaned, draft: inline } = extractInlineTriggers(working, members);
  const draft: ComposeDraft = {
    ...base,
    title: cleaned || base.title,
    assignees: inline.assignees?.length
      ? [...new Set([...base.assignees, ...inline.assignees])]
      : base.assignees,
    department: inline.department ?? base.department,
    dueDate: inline.dueDate ?? base.dueDate,
  };

  return finalize(draft, cleaned);
}

function finalize(draft: ComposeDraft, titleText: string): ParsedCompose {
  const missingFields: ComposeField[] = [];
  if (!draft.title.trim()) missingFields.push('title');
  if (!draft.assignees.length) missingFields.push('assignee');
  if (!draft.department) missingFields.push('department');
  if (!draft.dueDate) missingFields.push('dueDate');

  return {
    draft,
    titleText,
    missingFields,
    isComplete: missingFields.length === 0,
  };
}

export function nextMissingField(draft: ComposeDraft): ComposeField | null {
  if (!draft.title.trim()) return 'title';
  if (!draft.assignees.length) return 'assignee';
  if (!draft.department) return 'department';
  if (!draft.dueDate) return 'dueDate';
  return null;
}

export function quickDateOptions(): { label: string; value: string }[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const eow = new Date(today);
  const day = eow.getDay();
  eow.setDate(eow.getDate() + (day === 0 ? 0 : 7 - day));
  const eom = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  return [
    { label: 'Today', value: formatIso(today) },
    { label: 'Tomorrow', value: formatIso(tomorrow) },
    { label: 'End of week', value: formatIso(eow) },
    { label: 'End of month', value: formatIso(eom) },
  ];
}

export function shouldOfferAiParse(text: string): boolean {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.length >= 3;
}

export function isAiPrefix(text: string): boolean {
  return text.trim().startsWith('/ai');
}

export type ActiveComposeToken = {
  kind: 'assignee' | 'department' | 'date';
  query: string;
  start: number;
  end: number;
};

/** Plain-text segment after the last ` - ` delimiter (no @/#/! prefix). */
export function detectDelimiterSegment(
  text: string
): { query: string; start: number; end: number } | null {
  if (!text.includes(' - ')) return null;
  const idx = text.lastIndexOf(' - ');
  const segment = text.slice(idx + 3);
  if (/^[@#!]/.test(segment)) return null;
  return { query: segment, start: idx + 3, end: text.length };
}

/** Token being typed at the end of the input (@name, #dept, !date). */
export function detectActiveToken(text: string): ActiveComposeToken | null {
  const assignee = text.match(/@([\w.@+-]*)$/i);
  if (assignee && assignee.index != null) {
    return {
      kind: 'assignee',
      query: assignee[1],
      start: assignee.index,
      end: text.length,
    };
  }

  const dept = text.match(/#([\w]*)$/i);
  if (dept && dept.index != null) {
    return {
      kind: 'department',
      query: dept[1],
      start: dept.index,
      end: text.length,
    };
  }

  const date = text.match(/!([\w-]*)$/i);
  if (date && date.index != null) {
    return {
      kind: 'date',
      query: date[1],
      start: date.index,
      end: text.length,
    };
  }

  return null;
}

export function filterMembers(query: string, members: TeamMember[]): TeamMember[] {
  const q = query.toLowerCase().trim();
  if (!q) return members;
  return members.filter(
    (m) =>
      m.name.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.name.toLowerCase().split(' ')[0].startsWith(q)
  );
}

export function filterDepartments(query: string) {
  const q = query.toLowerCase().trim();
  if (!q) return DEPARTMENTS;
  return DEPARTMENTS.filter(
    (d) => d.id.includes(q) || d.label.toLowerCase().includes(q)
  );
}

export function filterDateOptions(query: string): { label: string; value: string }[] {
  const opts = quickDateOptions();
  const q = query.toLowerCase().trim();
  if (!q) return opts;
  return opts.filter(
    (o) =>
      o.label.toLowerCase().includes(q) ||
      o.value.includes(q) ||
      parseDateToken(q) === o.value
  );
}
