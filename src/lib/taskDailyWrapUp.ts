import { DAILY_POINTS_GOAL } from '@/lib/taskMomentumStats';
import type {
  DayMomentumStats,
  ImpactGroup,
  MomentumEvent,
} from '@/lib/taskMomentumStats';
import type { UnlockedAchievement } from '@/lib/taskAchievements';

export interface DailyWrapUp {
  headline: string;
  statsLines: string[];
  topProjectLine: string | null;
  topAchievementLine: string | null;
  summary: string;
}

export function buildDailyWrapUp(input: {
  stats: DayMomentumStats;
  impact: ImpactGroup[];
  topCompleted: MomentumEvent | null;
  achievements: UnlockedAchievement[];
  firstName: string;
  goalReached: boolean;
}): DailyWrapUp {
  const { stats, impact, topCompleted, achievements, firstName, goalReached } =
    input;
  const name = firstName || 'yaar';

  const statsLines = [
    `Completed: ${stats.completedCount}`,
    `Started: ${stats.startedCount}`,
    `In review: ${stats.reviewCount}`,
    `Points: ${stats.points}`,
  ];

  const topGroup = impact[0];
  const topProjectLine = topGroup
    ? `Most effort: ${topGroup.label} (${topGroup.pointsEarned} pts)`
    : null;

  const topAchievementLine = topCompleted
    ? `Top win: ${topCompleted.taskTitle}`
    : null;

  let headline = `Your day, ${name}`;
  if (goalReached) {
    headline = `Daily goal done — nice one, ${name}!`;
  } else if (stats.points === 0) {
    headline = `Quiet day so far, ${name}`;
  }

  let summary: string;

  if (stats.points === 0) {
    summary =
      'Aaj abhi tak koi momentum nahi — ek task aage badhao aur points start ho jayenge.';
  } else if (goalReached) {
    summary = `Aaj ${stats.points} pts mile aur daily goal (${DAILY_POINTS_GOAL}) bhi hit ho gaya. ${
      topGroup
        ? `Zyada focus ${topGroup.label} pe tha.`
        : 'Solid pace throughout the day.'
    }`;
  } else if (stats.completedCount >= 3) {
    summary = `${stats.completedCount} tasks complete, ${stats.points} pts — kaafi productive din tha ${name}. ${
      topGroup ? `${topGroup.label} pe sabse zyada kaam hua.` : ''
    }`.trim();
  } else if (stats.completedCount >= 1) {
    summary = `${stats.completedCount} task${stats.completedCount > 1 ? 's' : ''} done, ${stats.points} pts banked. ${
      topCompleted ? `"${topCompleted.taskTitle}" aaj ka highlight lag raha hai.` : 'Keep the flow going.'
    }`;
  } else if (stats.startedCount > 0) {
    summary = `${stats.startedCount} task${stats.startedCount > 1 ? 's' : ''} start kiye — momentum build ho raha hai. Finish karoge to points aur badhenge.`;
  } else {
    summary = `${stats.points} pts aaj — thoda aur push karo to daily goal paas aa jayega.`;
  }

  if (achievements.length > 0 && !goalReached) {
    const latest = achievements[achievements.length - 1];
    summary += ` ${latest.emoji} ${latest.title} bhi unlock hua.`;
  }

  return {
    headline,
    statsLines,
    topProjectLine,
    topAchievementLine,
    summary,
  };
}

export function getImpactSummaryLine(impact: ImpactGroup[]): string | null {
  if (impact.length === 0) return null;
  const top = impact[0];
  if (impact.length === 1) {
    return `Aaj ka zyada kaam "${top.label}" pe gaya.`;
  }
  return `Aaj sabse zyada effort "${top.label}" pe tha (${top.pointsEarned} pts), phir ${impact[1].label}.`;
}
