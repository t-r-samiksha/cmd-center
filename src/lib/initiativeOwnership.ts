/** Normalize legacy comma-separated owner into single owner + others[]. */
export function parseInitiativeOwnership(
  owner: string | undefined,
  existingOthers?: string[] | null
): { owner: string; others: string[] } {
  if (Array.isArray(existingOthers) && existingOthers.length > 0) {
    const primary = (owner || '').includes(',')
      ? (owner || '').split(',')[0]?.trim() || ''
      : (owner || '').trim();
    return { owner: primary, others: [...existingOthers] };
  }
  if (!owner?.trim()) return { owner: '', others: [] };
  const parts = owner.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length <= 1) return { owner: parts[0] || '', others: [] };
  return { owner: parts[0], others: parts.slice(1) };
}

export function normalizeInitiativeRecord<T extends Record<string, unknown>>(record: T): T & {
  owner: string;
  others: string[];
} {
  const parsed = parseInitiativeOwnership(
    typeof record.owner === 'string' ? record.owner : undefined,
    Array.isArray(record.others) ? (record.others as string[]) : undefined
  );
  return { ...record, owner: parsed.owner, others: parsed.others };
}

export function formatOthersLabel(others: string[] | undefined): string {
  if (!others?.length) return '';
  if (others.length === 1) return others[0];
  return `${others[0]} +${others.length - 1}`;
}
