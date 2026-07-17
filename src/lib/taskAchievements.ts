import type { CommandTask } from '@/types/task';
import {
  DAILY_POINTS_GOAL,
  getAssigneeMomentumEvents,
  getMomentumStreak,
  getMomentumTransitionDelta,
  normalizeMomentumStatus,
  type MomentumEvent,
} from '@/lib/taskMomentumStats';
import {
  calendarToday,
  toLocalCalendarDateString,
} from '@/lib/taskDashboard';

export type BadgeStatus = 'earned' | 'next' | 'locked';

export interface BadgeTierDef {
  id: string;
  title: string;
  target: number;
  emoji: string;
  /** When true, the badge can be earned again on future days (e.g. daily goals). */
  repeatable?: boolean;
}

export interface BadgeTrackDef {
  id: string;
  label: string;
  emoji: string;
  unit: string;
  tiers: BadgeTierDef[];
}

export interface BadgeView {
  id: string;
  trackId: string;
  trackLabel: string;
  title: string;
  description: string;
  emoji: string;
  target: number;
  currentValue: number;
  status: BadgeStatus;
  progressPercent: number;
  statusLabel: string;
  isDaily: boolean;
  repeatable: boolean;
  /** Times earned in total (1 for one-time badges when unlocked; day count for repeatable). */
  earnCount: number;
}

/** @deprecated Use BadgeView with status earned */
export interface UnlockedAchievement {
  id: string;
  emoji: string;
  title: string;
  description: string;
  unlockedToday: boolean;
}

export const BADGE_TRACKS: BadgeTrackDef[] = [
  {
    id: 'lifetime_points',
    label: 'Momentum points',
    emoji: '⚡',
    unit: 'pts',
    tiers: [
      { id: 'pts_100', title: 'Spark', target: 100, emoji: '✨' },
      { id: 'pts_250', title: 'Surge', target: 250, emoji: '🔥' },
      { id: 'pts_500', title: 'Powerhouse', target: 500, emoji: '💪' },
      { id: 'pts_1000', title: 'Legend', target: 1000, emoji: '👑' },
    ],
  },
  {
    id: 'lifetime_completions',
    label: 'Tasks completed',
    emoji: '✅',
    unit: 'tasks',
    tiers: [
      { id: 'done_10', title: 'Getting started', target: 10, emoji: '🌱' },
      { id: 'done_50', title: 'Steady shipper', target: 50, emoji: '🚢' },
      { id: 'done_100', title: 'Century club', target: 100, emoji: '💯' },
    ],
  },
  {
    id: 'medium_priority_completions',
    label: 'Medium priority done',
    emoji: '🎯',
    unit: 'tasks',
    tiers: [
      { id: 'med_10', title: 'Balanced focus', target: 10, emoji: '⚖️' },
      { id: 'med_25', title: 'Priority pro', target: 25, emoji: '🎖️' },
      { id: 'med_50', title: 'Medium master', target: 50, emoji: '🏅' },
      { id: 'med_100', title: 'Medium centurion', target: 100, emoji: '🥇' },
    ],
  },
  {
    id: 'streak',
    label: 'Momentum streak',
    emoji: '📅',
    unit: 'days',
    tiers: [
      { id: 'streak_3', title: 'Warm-up', target: 3, emoji: '🔥' },
      { id: 'streak_7', title: 'Week warrior', target: 7, emoji: '⚡' },
      { id: 'streak_14', title: 'Fortnight force', target: 14, emoji: '🌟' },
      { id: 'streak_30', title: 'Monthly machine', target: 30, emoji: '🏆' },
    ],
  },
];

export const DAILY_BADGE_DEFS: BadgeTierDef[] = [
  {
    id: 'daily_first_move',
    title: 'First push',
    target: 1,
    emoji: '🎯',
    repeatable: true,
  },
  {
    id: 'daily_first_win',
    title: 'First win',
    target: 1,
    emoji: '🏁',
    repeatable: true,
  },
  {
    id: 'daily_goal',
    title: 'Daily goal',
    target: DAILY_POINTS_GOAL,
    emoji: '🏆',
    repeatable: true,
  },
];

export interface LifetimeStats {
  lifetimePoints: number;
  lifetimeCompletions: number;
  mediumPriorityCompletions: number;
  streak: number;
  pointsToday: number;
  completedToday: number;
  hasMovedToday: boolean;
}

function assigneeTasks(tasks: CommandTask[], userEmail: string): CommandTask[] {
  const email = userEmail.toLowerCase();
  return tasks.filter((t) =>
    t.assignees.some((a) => a.toLowerCase() === email)
  );
}

/** Calendar days where the assignee has any recorded task status activity. */
export function getAssigneeActivityDays(
  tasks: CommandTask[],
  userEmail: string
): string[] {
  const days = new Set<string>();
  for (const task of assigneeTasks(tasks, userEmail)) {
    for (const entry of task.statusHistory || []) {
      const at = entry.at?.trim();
      if (!at) continue;
      const d = new Date(at);
      if (Number.isNaN(d.getTime())) continue;
      days.add(toLocalCalendarDateString(d));
    }
  }
  return [...days].sort();
}

function wasDailyBadgeEarnedOnDay(
  allTasks: CommandTask[],
  userEmail: string,
  badgeId: string,
  day: string
): boolean {
  const stats = getLifetimeStats(allTasks, userEmail, day);
  switch (badgeId) {
    case 'daily_first_move':
      return stats.hasMovedToday;
    case 'daily_first_win':
      return stats.completedToday >= 1;
    case 'daily_goal':
      return stats.pointsToday >= DAILY_POINTS_GOAL;
    default:
      return false;
  }
}

export function countRepeatableBadgeEarns(
  allTasks: CommandTask[],
  userEmail: string,
  badgeId: string
): number {
  let count = 0;
  for (const day of getAssigneeActivityDays(allTasks, userEmail)) {
    if (wasDailyBadgeEarnedOnDay(allTasks, userEmail, badgeId, day)) {
      count += 1;
    }
  }
  return count;
}

function getMomentumEventsForTaskAllTime(task: CommandTask): MomentumEvent[] {
  const history = [...(task.statusHistory || [])].sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()
  );
  if (history.length < 2) return [];

  const events: MomentumEvent[] = [];
  let prevStatus = history[0].status;

  for (let index = 1; index < history.length; index += 1) {
    const entry = history[index];
    const at = entry.at?.trim();
    if (!at) {
      prevStatus = entry.status;
      continue;
    }

    const delta = getMomentumTransitionDelta(prevStatus, entry.status, {
      dueDate: task.dueDate,
      at,
    });

    if (delta !== 0) {
      const forwardStatus = normalizeStatus(entry.status);
      const backwardStatus = normalizeStatus(prevStatus);
      const status =
        (delta > 0 ? forwardStatus : backwardStatus) ?? 'progress';

      events.push({
        id: `${task.id}:${at}:${index}`,
        taskId: task.id,
        taskTitle: task.title,
        status,
        fromStatus: prevStatus,
        toStatus: entry.status,
        label: '',
        at,
        points: delta,
        assignees: task.assignees,
      });
    }

    prevStatus = entry.status;
  }

  return events;
}

function normalizeStatus(
  status: string
): 'progress' | 'review' | 'done' | null {
  const key = normalizeMomentumStatus(status);
  if (key === 'progress' || key === 'review' || key === 'done') {
    return key;
  }
  return null;
}

export function getLifetimeStats(
  allTasks: CommandTask[],
  userEmail: string,
  today: string = calendarToday()
): LifetimeStats {
  const mine = assigneeTasks(allTasks, userEmail);
  let lifetimePoints = 0;
  let lifetimeCompletions = 0;
  let mediumPriorityCompletions = 0;

  for (const task of mine) {
    const events = getMomentumEventsForTaskAllTime(task);
    for (const event of events) {
      if (event.points > 0) {
        lifetimePoints += event.points;
      }
      if (event.points > 0 && event.toStatus === 'done') {
        lifetimeCompletions += 1;
        if (task.priority === 'medium') {
          mediumPriorityCompletions += 1;
        }
      }
    }
  }

  const todayEvents = getAssigneeMomentumEvents(allTasks, userEmail, today);
  const pointsToday = todayEvents.reduce((sum, e) => sum + e.points, 0);
  const completedToday = todayEvents.filter(
    (e) => e.points > 0 && e.toStatus === 'done'
  ).length;
  const hasMovedToday = todayEvents.some((e) => e.points > 0);
  const streak = getMomentumStreak(allTasks, userEmail, today);

  return {
    lifetimePoints,
    lifetimeCompletions,
    mediumPriorityCompletions,
    streak,
    pointsToday,
    completedToday,
    hasMovedToday,
  };
}

function trackCurrentValue(trackId: string, stats: LifetimeStats): number {
  switch (trackId) {
    case 'lifetime_points':
      return stats.lifetimePoints;
    case 'lifetime_completions':
      return stats.lifetimeCompletions;
    case 'medium_priority_completions':
      return stats.mediumPriorityCompletions;
    case 'streak':
      return stats.streak;
    default:
      return 0;
  }
}

function buildTrackBadges(
  track: BadgeTrackDef,
  stats: LifetimeStats
): BadgeView[] {
  const currentValue = trackCurrentValue(track.id, stats);
  let nextAssigned = false;

  return track.tiers.map((tier) => {
    const earned = currentValue >= tier.target;
    let status: BadgeStatus;
    let progressPercent = 100;

    if (earned) {
      status = 'earned';
    } else if (!nextAssigned) {
      status = 'next';
      nextAssigned = true;
      progressPercent = Math.min(
        100,
        Math.round((currentValue / tier.target) * 100)
      );
    } else {
      status = 'locked';
      progressPercent = Math.min(
        100,
        Math.round((currentValue / tier.target) * 100)
      );
    }

    return {
      id: tier.id,
      trackId: track.id,
      trackLabel: track.label,
      title: tier.title,
      description: `${tier.target} ${track.unit}`,
      emoji: tier.emoji,
      target: tier.target,
      currentValue,
      status,
      progressPercent,
      statusLabel: statusLabelFor(status, earned, tier.target, track.unit),
      isDaily: false,
      repeatable: tier.repeatable === true,
      earnCount: earned ? 1 : 0,
    };
  });
}

function buildDailyBadges(
  stats: LifetimeStats,
  allTasks: CommandTask[],
  userEmail: string
): BadgeView[] {
  const checks: Record<string, boolean> = {
    daily_first_move: stats.hasMovedToday,
    daily_first_win: stats.completedToday >= 1,
    daily_goal: stats.pointsToday >= DAILY_POINTS_GOAL,
  };

  return DAILY_BADGE_DEFS.map((def) => {
    const earned = checks[def.id] ?? false;
    const earnCount = countRepeatableBadgeEarns(allTasks, userEmail, def.id);
    const currentValue =
      def.id === 'daily_first_move'
        ? stats.hasMovedToday
          ? 1
          : 0
        : def.id === 'daily_first_win'
          ? stats.completedToday
          : stats.pointsToday;

    const target =
      def.id === 'daily_goal' ? DAILY_POINTS_GOAL : 1;

    return {
      id: def.id,
      trackId: 'daily',
      trackLabel: 'Today',
      title: def.title,
      description:
        def.id === 'daily_goal'
          ? `${DAILY_POINTS_GOAL} pts today`
          : def.id === 'daily_first_win'
            ? 'Complete 1 task today'
            : 'Move 1 task forward today',
      emoji: def.emoji,
      target,
      currentValue,
      status: earned ? 'earned' : 'next',
      progressPercent: earned
        ? 100
        : Math.min(100, Math.round((currentValue / target) * 100)),
      statusLabel: earned ? 'Achieved today' : 'Still available today',
      isDaily: true,
      repeatable: def.repeatable === true,
      earnCount,
    };
  });
}

function statusLabelFor(
  status: BadgeStatus,
  earned: boolean,
  target: number,
  unit: string
): string {
  if (earned || status === 'earned') return 'Achieved';
  if (status === 'next') return `Next · ${target} ${unit}`;
  return `Locked · ${target} ${unit}`;
}

export function getBadgeBoard(
  allTasks: CommandTask[],
  userEmail: string,
  today: string = calendarToday()
): BadgeView[] {
  const stats = getLifetimeStats(allTasks, userEmail, today);
  const trackBadges = BADGE_TRACKS.flatMap((track) =>
    buildTrackBadges(track, stats)
  );
  const dailyBadges = buildDailyBadges(stats, allTasks, userEmail);
  return [...dailyBadges, ...trackBadges];
}

/** Total badge instances earned (repeatable badges count once per day earned). */
export function countEarnedBadges(
  allTasks: CommandTask[],
  userEmail: string,
  today: string = calendarToday()
): number {
  return getBadgeBoard(allTasks, userEmail, today).reduce(
    (sum, b) => sum + b.earnCount,
    0
  );
}

/** Unique badge slots currently unlocked (ignores repeat history). */
export function countUnlockedBadgeSlots(
  allTasks: CommandTask[],
  userEmail: string,
  today: string = calendarToday()
): number {
  return getBadgeBoard(allTasks, userEmail, today).filter(
    (b) => b.earnCount > 0
  ).length;
}

export function getEarnedBadgesToday(
  allTasks: CommandTask[],
  userEmail: string,
  today: string = calendarToday()
): BadgeView[] {
  return getBadgeBoard(allTasks, userEmail, today).filter(
    (b) => b.status === 'earned' && b.isDaily
  );
}

/** @deprecated Use getBadgeBoard / getEarnedBadgesToday */
export function getUnlockedAchievements(
  allTasks: CommandTask[],
  userEmail: string,
  today: string = calendarToday()
): UnlockedAchievement[] {
  return getBadgeBoard(allTasks, userEmail, today)
    .filter((b) => b.status === 'earned')
    .map((b) => ({
      id: b.id,
      emoji: b.emoji,
      title: b.title,
      description: b.description,
      unlockedToday: b.isDaily,
    }));
}
