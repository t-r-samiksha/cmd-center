import { fetchLumaGuestEntries } from '@/lib/lumaClient';
import type { LumaRegistrationQuestion } from '@/types/eventReview';

type GuestEntry = Record<string, unknown>;

function parseAnswerValue(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (raw == null || raw === '') return '';
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean).join(', ');
  return String(raw).trim();
}

function questionLabelFromAnswer(ans: Record<string, unknown>): string {
  const qObj = ans.question as Record<string, unknown> | undefined;
  return String(ans.label || qObj?.label || '').trim();
}

function guestHasAnswerData(entry: GuestEntry): boolean {
  const answers = entry.registration_answers;
  if (!Array.isArray(answers) || answers.length === 0) return false;
  return answers.some((raw) => {
    const ans = raw as Record<string, unknown>;
    const label = questionLabelFromAnswer(ans);
    const value = parseAnswerValue(ans.answer);
    return Boolean(label && value);
  });
}

/** Heuristic: contact / identity fields — excluded from AI by default. */
export function isSensitiveRegistrationQuestion(label: string): boolean {
  const l = label.toLowerCase();

  if (/\bcompany\b/.test(l)) return false;
  if (/\b(why|motivat|interest|attend|goal|expect|skill|experience level|role|job title|profession|background|heard about|referr|utm)\b/.test(l)) {
    return false;
  }

  const sensitive =
    /\b(e-?mail|email address)\b/.test(l) ||
    /\b(phone|mobile|whatsapp|contact number|tel)\b/.test(l) ||
    /\b(linkedin|instagram|twitter|telegram|x\.com|social profile|github profile)\b/.test(l) ||
    /\b(home address|street address|postal|zip code|pincode)\b/.test(l) ||
    /\b(passport|aadhaar|pan card|date of birth|\bdob\b)\b/.test(l) ||
    /\b(full name|your name|first name|last name)\b/.test(l) ||
    (/\bname\b/.test(l) && !/\bcompany\b/.test(l)) ||
    /\b(profile url|portfolio url|your website)\b/.test(l);

  return sensitive;
}

export function defaultQuestionSelection(questions: LumaRegistrationQuestion[]): string[] {
  return questions.filter((q) => !q.sensitive).map((q) => q.label);
}

export async function discoverRegistrationQuestions(
  lumaEventId: string
): Promise<{ questions: LumaRegistrationQuestion[]; guestsWithAnswers: number }> {
  const entries = await fetchLumaGuestEntries(lumaEventId);
  const answerCounts = new Map<string, number>();
  let guestsWithAnswers = 0;

  for (const entry of entries) {
    if (!guestHasAnswerData(entry)) continue;
    guestsWithAnswers++;

    const answers = entry.registration_answers as unknown[];
    for (const raw of answers) {
      const ans = raw as Record<string, unknown>;
      const label = questionLabelFromAnswer(ans);
      const value = parseAnswerValue(ans.answer);
      if (!label || !value) continue;
      answerCounts.set(label, (answerCounts.get(label) || 0) + 1);
    }
  }

  const questions: LumaRegistrationQuestion[] = Array.from(answerCounts.entries())
    .map(([label, answerCount]) => ({
      label,
      answerCount,
      sensitive: isSensitiveRegistrationQuestion(label),
    }))
    .sort((a, b) => b.answerCount - a.answerCount);

  return { questions, guestsWithAnswers };
}

export interface RegistrationAnswerDistribution {
  label: string;
  totalAnswers: number;
  distribution: { answer: string; count: number; pct: number }[];
}

export function aggregateRegistrationAnswers(
  entries: GuestEntry[],
  selectedLabels: string[]
): { respondentCount: number; questions: RegistrationAnswerDistribution[] } {
  const selected = new Set(selectedLabels);
  const questionMaps = new Map<string, Map<string, number>>();
  const respondents = new Set<number>();

  entries.forEach((entry, index) => {
    const answers = entry.registration_answers;
    if (!Array.isArray(answers)) return;

    let contributed = false;
    for (const raw of answers) {
      const ans = raw as Record<string, unknown>;
      const label = questionLabelFromAnswer(ans);
      const value = parseAnswerValue(ans.answer);
      if (!label || !value || !selected.has(label)) continue;

      contributed = true;
      let ansMap = questionMaps.get(label);
      if (!ansMap) {
        ansMap = new Map<string, number>();
        questionMaps.set(label, ansMap);
      }
      const truncated = value.length > 500 ? `${value.slice(0, 497)}…` : value;
      ansMap.set(truncated, (ansMap.get(truncated) || 0) + 1);
    }
    if (contributed) respondents.add(index);
  });

  const questions: RegistrationAnswerDistribution[] = selectedLabels
    .filter((label) => questionMaps.has(label))
    .map((label) => {
      const ansMap = questionMaps.get(label)!;
      const totalAnswers = Array.from(ansMap.values()).reduce((s, n) => s + n, 0);
      const distribution = Array.from(ansMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 50)
        .map(([answer, count]) => ({
          answer,
          count,
          pct: totalAnswers > 0 ? Math.round((count / totalAnswers) * 100) : 0,
        }));
      return { label, totalAnswers, distribution };
    });

  return { respondentCount: respondents.size, questions };
}

export async function buildRegistrationSummaryPayload(
  lumaEventId: string,
  selectedLabels: string[]
): Promise<{ respondentCount: number; questions: RegistrationAnswerDistribution[] }> {
  const entries = await fetchLumaGuestEntries(lumaEventId);
  return aggregateRegistrationAnswers(entries, selectedLabels);
}
