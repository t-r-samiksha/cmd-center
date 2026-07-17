import { getTransitionToastPhrase } from '@/lib/taskMomentumDisplay';
import {
  getMomentumTransitionDelta,
  MOMENTUM_POINTS,
  normalizeMomentumStatus,
  type MomentumTransitionContext,
  type ScoredMomentumStatus,
} from '@/lib/taskMomentumStats';

export type MomentumBurstVariant = ScoredMomentumStatus | 'back';

export interface MomentumFeedback {
  delta: number;
  burstVariant: MomentumBurstVariant;
  toastMessage: string;
}

function normalizeScoredStatus(status: string): ScoredMomentumStatus | null {
  const key = normalizeMomentumStatus(status);
  if (key === 'progress' || key === 'review' || key === 'done') {
    return key;
  }
  return null;
}

function formatFriendlyToast(
  delta: number,
  totalAfter: number,
  toStatus?: string
): string {
  const total = Math.max(0, totalAfter);
  let line1: string;

  if (delta > 0) {
    if (delta >= 3) {
      line1 = `+${delta} · ab ${total} pts aaj — shaandar!`;
    } else if (delta === 2) {
      line1 = `+${delta} · ab ${total} pts aaj`;
    } else {
      line1 = `+${delta} · ab ${total} pts aaj`;
    }
    const phrase = toStatus ? getTransitionToastPhrase(toStatus) : null;
    return phrase ? `${line1}\n${phrase}` : line1;
  }

  return `−${Math.abs(delta)} · ab ${total} pts rah gaye`;
}

export function buildMomentumFeedback(
  oldStatus: string,
  newStatus: string,
  pointsTodayBefore?: number,
  context?: MomentumTransitionContext
): MomentumFeedback | null {
  const from = normalizeMomentumStatus(oldStatus);
  const to = normalizeMomentumStatus(newStatus);
  const delta = getMomentumTransitionDelta(from, to, context);
  if (delta === 0) return null;

  const totalAfter =
    pointsTodayBefore !== undefined
      ? pointsTodayBefore + delta
      : undefined;

  if (delta > 0) {
    const scored = normalizeScoredStatus(to);
    if (!scored) return null;
    return {
      delta,
      burstVariant: scored,
      toastMessage:
        totalAfter !== undefined
          ? formatFriendlyToast(delta, totalAfter, to)
          : `+${delta} pts`,
    };
  }

  const scored = normalizeScoredStatus(from);
  if (!scored) return null;
  return {
    delta,
    burstVariant: 'back',
    toastMessage:
      totalAfter !== undefined
        ? formatFriendlyToast(delta, totalAfter)
        : `−${Math.abs(delta)} pts`,
  };
}

export function burstGlyphs(variant: MomentumBurstVariant): string[] {
  switch (variant) {
    case 'done':
      return ['✓', '★', '✦', '●'];
    case 'review':
      return ['◎', '●', '✦'];
    case 'progress':
      return ['▶', '●', '✦'];
    case 'back':
    default:
      return ['↩', '●'];
  }
}

export function burstTone(variant: MomentumBurstVariant): {
  primary: string;
  secondary: string;
} {
  switch (variant) {
    case 'done':
      return { primary: '#0e8a62', secondary: '#34d399' };
    case 'review':
      return { primary: '#7c5cbf', secondary: '#a78bfa' };
    case 'progress':
      return { primary: '#b86e00', secondary: '#fbbf24' };
    case 'back':
    default:
      return { primary: '#64748b', secondary: '#94a3b8' };
  }
}

/** @deprecated Use buildMomentumFeedback */
export function buildMomentumCelebration(
  oldStatus: string,
  newStatus: string
) {
  const feedback = buildMomentumFeedback(oldStatus, newStatus);
  if (!feedback || feedback.delta <= 0) return null;
  const scored = normalizeScoredStatus(newStatus);
  if (!scored) return null;
  return {
    status: scored,
    points: MOMENTUM_POINTS[scored],
    headline: String(feedback.delta),
    subline: feedback.toastMessage,
    emoji: '•',
  };
}
