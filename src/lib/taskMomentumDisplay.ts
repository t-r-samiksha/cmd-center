import type { MomentumEvent } from '@/lib/taskMomentumStats';

export interface EventDisplay {
  emoji: string;
  label: string;
}

export function getEventDisplay(event: MomentumEvent): EventDisplay {
  if (event.points < 0) {
    return {
      emoji: '↩',
      label: event.label,
    };
  }

  switch (event.toStatus) {
    case 'progress':
      return { emoji: '🚀', label: 'Work started' };
    case 'review':
      return { emoji: '🔥', label: 'Sent for review' };
    case 'done':
      return { emoji: '🎉', label: 'Task completed' };
    default:
      return { emoji: '•', label: event.label };
  }
}

export function getTransitionToastPhrase(toStatus: string): string | null {
  switch (toStatus) {
    case 'progress':
      return 'Work started';
    case 'review':
      return 'Ready for review';
    case 'done':
      return 'Task completed';
    default:
      return null;
  }
}
