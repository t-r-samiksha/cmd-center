import { doc, getDoc, setDoc } from '@/lib/fs';
import { db } from './firebase';

export type RecipientMode = 'all' | 'selected';

export interface EmailDigestSources {
  /** Firestore tasks + marketing tasks (events, programs, campaigns, sales). */
  dashboardTasks: boolean;
}

export interface EmailDigestSections {
  overdue: boolean;
  dueToday: boolean;
  upcoming: boolean;
}

export interface EmailDigestFields {
  showSource: boolean;
  showStatus: boolean;
  showDueDate: boolean;
}

export type EmailDigestRuntimeConfig = Pick<
  EmailDigestSettings,
  'sections' | 'fields' | 'subjectTemplate'
>;

export interface EmailDigestSettings {
  enabled: boolean;
  cronEnabled: boolean;
  recipientMode: RecipientMode;
  selectedEmails: string[];
  excludedEmails: string[];
  sources: EmailDigestSources;
  sections: EmailDigestSections;
  fields: EmailDigestFields;
  subjectTemplate: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_EMAIL_DIGEST_SETTINGS: EmailDigestSettings = {
  enabled: true,
  cronEnabled: true,
  recipientMode: 'all',
  selectedEmails: [],
  excludedEmails: [],
  sources: {
    dashboardTasks: true,
  },
  sections: {
    overdue: true,
    dueToday: true,
    upcoming: true,
  },
  fields: {
    showSource: true,
    showStatus: true,
    showDueDate: true,
  },
  subjectTemplate: 'Your Daily Tasks Summary - {{date}}',
};

const SETTINGS_DOC_ID = 'email_digest';

/** Migrate legacy source flags (ClickUp / velocity / static) to dashboard tasks. */
function mergeDigestSources(
  partial?: Partial<EmailDigestSources> | Record<string, boolean> | null
): EmailDigestSources {
  if (!partial) return { ...DEFAULT_EMAIL_DIGEST_SETTINGS.sources };
  if (typeof partial.dashboardTasks === 'boolean') {
    return { dashboardTasks: partial.dashboardTasks };
  }
  const legacy = partial as Record<string, boolean>;
  const hadLegacy =
    legacy.clickupExport || legacy.velocityJson || legacy.commandCenterTasks;
  return { dashboardTasks: hadLegacy || DEFAULT_EMAIL_DIGEST_SETTINGS.sources.dashboardTasks };
}

function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

export function mergeEmailDigestSettings(
  partial?: Partial<EmailDigestSettings> | null
): EmailDigestSettings {
  if (!partial) return { ...DEFAULT_EMAIL_DIGEST_SETTINGS };
  return {
    ...DEFAULT_EMAIL_DIGEST_SETTINGS,
    ...partial,
    sources: mergeDigestSources(partial.sources),
    sections: { ...DEFAULT_EMAIL_DIGEST_SETTINGS.sections, ...partial.sections },
    fields: { ...DEFAULT_EMAIL_DIGEST_SETTINGS.fields, ...partial.fields },
    selectedEmails: (partial.selectedEmails || []).map(normalizeEmail),
    excludedEmails: (partial.excludedEmails || []).map(normalizeEmail),
  };
}

export async function getEmailDigestSettings(): Promise<EmailDigestSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', SETTINGS_DOC_ID));
    if (!snap.exists()) return { ...DEFAULT_EMAIL_DIGEST_SETTINGS };
    return mergeEmailDigestSettings(snap.data() as Partial<EmailDigestSettings>);
  } catch (e) {
    console.error('Failed to load email digest settings:', e);
    return { ...DEFAULT_EMAIL_DIGEST_SETTINGS };
  }
}

export async function saveEmailDigestSettings(
  settings: EmailDigestSettings,
  updatedBy?: string
): Promise<void> {
  const payload: EmailDigestSettings = {
    ...mergeEmailDigestSettings(settings),
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy || settings.updatedBy || 'admin',
  };
  await setDoc(doc(db, 'settings', SETTINGS_DOC_ID), payload);
}

export function formatDigestSubject(
  name: string,
  config: EmailDigestRuntimeConfig = {
    sections: DEFAULT_EMAIL_DIGEST_SETTINGS.sections,
    fields: DEFAULT_EMAIL_DIGEST_SETTINGS.fields,
    subjectTemplate: DEFAULT_EMAIL_DIGEST_SETTINGS.subjectTemplate,
  }
): string {
  const dateLabel = new Date().toLocaleDateString();
  return (config.subjectTemplate || DEFAULT_EMAIL_DIGEST_SETTINGS.subjectTemplate)
    .replace(/\{\{date\}\}/g, dateLabel)
    .replace(/\{\{name\}\}/g, name);
}

export function filterRecipientsBySettings(
  teamMap: Map<string, { name: string; email: string }>,
  settings: EmailDigestSettings
): Map<string, { name: string; email: string }> {
  const filtered = new Map<string, { name: string; email: string }>();

  for (const [email, member] of teamMap.entries()) {
    const normalized = normalizeEmail(email);
    if (settings.excludedEmails.includes(normalized)) continue;
    if (settings.recipientMode === 'selected') {
      if (!settings.selectedEmails.includes(normalized)) continue;
    }
    filtered.set(normalized, { ...member, email: normalized });
  }

  return filtered;
}
