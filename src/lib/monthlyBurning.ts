export interface BurningProblem {
  id: string;
  title: string;
  description: string;
  challenge?: string;
  reward?: string;
}

export interface MonthlyBurningRecord {
  month: string;
  /** @deprecated Legacy plain-text blob — migrated to `problems` on read */
  content?: string;
  problems: BurningProblem[];
  updatedAt?: string;
  updatedBy?: string;
}

export function monthlyBurningDocId(month: string): string {
  return month;
}

export function createBurningProblem(index: number): BurningProblem {
  return {
    id: `problem-${Date.now()}-${index}`,
    title: `Problem ${index + 1}`,
    description: '',
    challenge: '',
    reward: '',
  };
}

function parseProblemBlock(id: string, title: string, body: string): BurningProblem {
  const challengeMatch = body.match(/The Challenge:\s*([\s\S]*?)(?=Reward:|$)/i);
  const rewardMatch = body.match(/Reward:\s*([\s\S]*?)$/i);

  let description = body.trim();
  if (challengeMatch || rewardMatch) {
    description = body
      .replace(/The Challenge:[\s\S]*/i, '')
      .replace(/Reward:[\s\S]*/i, '')
      .trim();
  }

  return {
    id,
    title,
    description,
    challenge: challengeMatch?.[1]?.trim() || '',
    reward: rewardMatch?.[1]?.trim() || '',
  };
}

/** Convert legacy `content` or partial records into structured problems. */
export function normalizeBurningProblems(
  data: Partial<MonthlyBurningRecord>
): BurningProblem[] {
  if (Array.isArray(data.problems) && data.problems.length > 0) {
    return data.problems.map((p, i) => ({
      id: p.id || `problem-${i}`,
      title: (p.title || `Problem ${i + 1}`).trim(),
      description: (p.description || '').trim(),
      challenge: (p.challenge || '').trim(),
      reward: (p.reward || '').trim(),
    }));
  }

  const content = (data.content || '').trim();
  if (!content) return [];

  const parts = content.split(/(?=Problem\s+\d+)/i).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    return parts.map((part, i) => {
      const titleMatch = part.match(/^Problem\s+\d+/i);
      const title = titleMatch ? titleMatch[0] : `Problem ${i + 1}`;
      const body = part.replace(/^Problem\s+\d+\s*/i, '').trim();
      return parseProblemBlock(`legacy-${i}`, title, body);
    });
  }

  return [parseProblemBlock('legacy-0', 'Problem 1', content)];
}

export function hasBurningProblems(problems: BurningProblem[]): boolean {
  return problems.some(
    (p) =>
      p.title.trim() ||
      p.description.trim() ||
      p.challenge?.trim() ||
      p.reward?.trim()
  );
}

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}
