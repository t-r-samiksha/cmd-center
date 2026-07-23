export interface ChatMention {
  displayName: string;
  email: string;
  googleChatId: string;
}

interface ChatAnnotationUser {
  name?: string;
  displayName?: string;
  email?: string;
  type?: string;
}

interface ChatAnnotation {
  type?: string;
  userMention?: {
    user?: ChatAnnotationUser;
    type?: string;
  };
}

/**
 * Extracts @mentioned users from a Google Chat message's `annotations` array,
 * excluding the bot itself. Emails are normalized to lowercase.
 */
export function extractMentions(
  annotations: ChatAnnotation[] | undefined | null,
  botEmail: string = process.env.BOT_EMAIL || ''
): ChatMention[] {
  if (!Array.isArray(annotations)) return [];

  const normalizedBotEmail = botEmail.toLowerCase().trim();
  const seen = new Set<string>();
  const mentions: ChatMention[] = [];

  for (const annotation of annotations) {
    if (annotation?.type !== 'USER_MENTION') continue;

    const user = annotation.userMention?.user;
    if (!user) continue;

    const email = (user.email || '').toLowerCase().trim();
    if (!email) continue;
    if (normalizedBotEmail && email === normalizedBotEmail) continue;
    if (seen.has(email)) continue;
    seen.add(email);

    mentions.push({
      displayName: user.displayName || email.split('@')[0],
      email,
      googleChatId: user.name || '',
    });
  }

  return mentions;
}
