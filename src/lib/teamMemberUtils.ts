import { realNameShortLabel } from './avengersMode';

export interface TeamMember {
  id?: string;
  name: string;
  email: string;
  role: string;
  status?: string;
  avengerName?: string;
  av?: string;
  avBg?: string;
}

export function assigneeEmailMatches(
  assignees: string[],
  email: string
): boolean {
  const target = email.toLowerCase().trim();
  return assignees.some((a) => a.toLowerCase().trim() === target);
}

/** Resolve roster emails from stored assignee tokens (emails or display names). */
export function normalizeAssigneeEmails(
  tokens: string[],
  members: TeamMember[]
): string[] {
  const out: string[] = [];
  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    if (trimmed.includes('@')) {
      const email = trimmed.toLowerCase();
      if (!assigneeEmailMatches(out, email)) out.push(email);
      continue;
    }
    const member = findMemberByToken(trimmed, members);
    if (member) {
      const email = member.email.toLowerCase();
      if (!assigneeEmailMatches(out, email)) out.push(email);
      continue;
    }
    if (!assigneeEmailMatches(out, trimmed)) out.push(trimmed);
  }
  return out;
}

export function findMemberByToken(
  token: string,
  members: TeamMember[]
): TeamMember | null {
  const search = token.toLowerCase().trim();
  if (!search) return null;

  const avengerMatch = search.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (avengerMatch) {
    const codename = avengerMatch[1].trim();
    const shortLabel = avengerMatch[2].trim();
    const byCodename = members.find((m) => {
      if (m.avengerName?.toLowerCase().trim() !== codename) return false;
      const short = realNameShortLabel(m.name).toLowerCase();
      return (
        short === shortLabel ||
        m.name.toLowerCase().includes(shortLabel) ||
        m.name.toLowerCase().split(/\s+/)[0] === shortLabel
      );
    });
    if (byCodename) return byCodename;
  }

  const exact = members.find(
    (m) =>
      m.email.toLowerCase() === search ||
      m.name.toLowerCase() === search ||
      m.email.split('@')[0].toLowerCase() === search
  );
  if (exact) return exact;

  const firstName = members.find(
    (m) => m.name.toLowerCase().split(' ')[0] === search
  );
  if (firstName) return firstName;

  const prefixMatches = members.filter(
    (m) =>
      m.name.toLowerCase().includes(search) ||
      m.email.toLowerCase().includes(search) ||
      m.name.toLowerCase().split(' ')[0].startsWith(search)
  );
  if (prefixMatches.length === 1) return prefixMatches[0];

  return null;
}

export function memberDisplayName(emailOrName: string, members: TeamMember[]): string {
  const search = emailOrName.toLowerCase().trim();
  const m = members.find(
    (u) =>
      u.email.toLowerCase() === search ||
      u.name.toLowerCase() === search
  );
  return m?.name || emailOrName;
}

export function memberInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
