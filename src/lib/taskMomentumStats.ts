import type { CommandTask } from '@/types/task';
import { normalizeTaskStatus } from '@/types/task';
import {
  addCalendarDays,
  calendarToday,
  toLocalCalendarDateString,
} from '@/lib/taskDashboard';
import { formatCompletionTime } from '@/lib/taskCompletionStats';
import { getDeadlinePointsMultiplier } from '@/lib/taskDueDatePolicy';

export const DAILY_POINTS_GOAL = 10;

/** Completed > In Review > In Progress (finishing implies the full journey). */
export const MOMENTUM_POINTS = {
  progress: 1,
  review: 2,
  done: 3,
} as const;

export type ScoredMomentumStatus = keyof typeof MOMENTUM_POINTS;

const STATUS_PIPELINE_ORDER: Record<string, number> = {
  todo: 0,
  progress: 1,
  review: 2,
  done: 3,
};

/** Normalize dashboard + marketing status labels to pipeline column ids. */
export function normalizeMomentumStatus(status: string): string {
  const normalized = normalizeTaskStatus(status);
  if (STATUS_PIPELINE_ORDER[normalized] !== undefined) {
    return normalized;
  }

  const s = (status || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (s === 'skipped') return 'skipped';
  if (s === 'done' || s === 'completed') return 'done';
  if (s === 'in review') return 'review';
  if (s === 'in progress') return 'progress';
  if (s === 'to do' || s === 'todo') return 'todo';
  return normalized;
}

function statusPipelineOrder(status: string): number {
  const key = normalizeMomentumStatus(status);
  return STATUS_PIPELINE_ORDER[key] ?? -1;
}

function orderToScoredStatus(order: number): ScoredMomentumStatus | null {
  if (order === 1) return 'progress';
  if (order === 2) return 'review';
  if (order === 3) return 'done';
  return null;
}

function scoredStatusesForward(fromOrder: number, toOrder: number): ScoredMomentumStatus[] {
  const out: ScoredMomentumStatus[] = [];
  for (let order = fromOrder + 1; order <= toOrder; order += 1) {
    const scored = orderToScoredStatus(order);
    if (scored) out.push(scored);
  }
  return out;
}

function scoredStatusesBackward(fromOrder: number, toOrder: number): ScoredMomentumStatus[] {
  const out: ScoredMomentumStatus[] = [];
  for (let order = fromOrder; order > toOrder; order -= 1) {
    const scored = orderToScoredStatus(order);
    if (scored) out.push(scored);
  }
  return out;
}

export interface MomentumTransitionContext {
  dueDate?: string;
  /** ISO timestamp of the status change. */
  at?: string;
}

/**
 * Points earned or lost on a status transition.
 * Forward moves credit every pipeline stage crossed (e.g. todo → done = 1+2+3).
 * Backward moves debit each stage left.
 * Late work earns fewer points based on how far past the deadline it is.
 */
export function getMomentumTransitionDelta(
  oldStatus: string,
  newStatus: string,
  context?: MomentumTransitionContext
): number {
  if (normalizeMomentumStatus(oldStatus) === normalizeMomentumStatus(newStatus)) {
    return 0;
  }

  const oldOrder = statusPipelineOrder(oldStatus);
  const newOrder = statusPipelineOrder(newStatus);

  if (oldOrder < 0 || newOrder < 0) return 0;

  let rawDelta = 0;

  if (newOrder > oldOrder) {
    rawDelta = scoredStatusesForward(oldOrder, newOrder).reduce(
      (sum, stage) => sum + MOMENTUM_POINTS[stage],
      0
    );
  } else if (newOrder < oldOrder) {
    rawDelta = scoredStatusesBackward(oldOrder, newOrder).reduce(
      (sum, stage) => sum - MOMENTUM_POINTS[stage],
      0
    );
  }

  if (rawDelta <= 0 || !context?.dueDate?.trim()) {
    return rawDelta;
  }

  const at = context.at || new Date().toISOString();
  const multiplier = getDeadlinePointsMultiplier(context.dueDate, at);
  if (multiplier === 0) return 0;
  const adjusted = Math.round(rawDelta * multiplier);
  return multiplier < 0 ? Math.min(-1, adjusted) : adjusted;
}

export interface MomentumEvent {
  id: string;
  taskId: string;
  taskTitle: string;
  status: ScoredMomentumStatus;
  fromStatus: string;
  toStatus: string;
  label: string;
  at: string;
  points: number;
  assignees: string[];
}

export interface DayMomentumStats {
  points: number;
  startedCount: number;
  reviewCount: number;
  completedCount: number;
  totalMoves: number;
}

export interface ImpactGroup {
  key: string;
  label: string;
  completedCount: number;
  pointsEarned: number;
}

export interface LeaderboardEntry {
  email: string;
  points: number;
}

function isOnCalendarDay(isoAt: string, day: string): boolean {
  const d = new Date(isoAt);
  if (Number.isNaN(d.getTime())) return false;
  return toLocalCalendarDateString(d) === day;
}

function forwardLabel(status: ScoredMomentumStatus): string {
  switch (status) {
    case 'progress':
      return 'Moved to In Progress';
    case 'review':
      return 'Moved to In Review';
    case 'done':
      return 'Completed';
    default:
      return status;
  }
}

function backwardLabel(status: ScoredMomentumStatus): string {
  switch (status) {
    case 'progress':
      return 'Moved back from In Progress';
    case 'review':
      return 'Moved back from In Review';
    case 'done':
      return 'Moved back from Done';
    default:
      return 'Moved back';
  }
}

function normalizeScoredStatus(status: string): ScoredMomentumStatus | null {
  const key = normalizeMomentumStatus(status);
  if (key === 'progress' || key === 'review' || key === 'done') {
    return key;
  }
  return null;
}

function primaryScoredStatusForDelta(
  delta: number,
  fromStatus: string,
  toStatus: string
): ScoredMomentumStatus {
  if (delta > 0) {
    const forward = normalizeScoredStatus(toStatus);
    if (forward) return forward;
  } else {
    const backward = normalizeScoredStatus(fromStatus);
    if (backward) return backward;
  }
  return 'progress';
}

/** Net momentum transitions on a calendar day (forward adds, backward subtracts). */
export function getMomentumEventsForTask(
  task: CommandTask,
  today: string = calendarToday()
): MomentumEvent[] {
  const history = [...(task.statusHistory || [])].sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()
  );
  if (history.length < 2) return [];

  const events: MomentumEvent[] = [];
  let prevStatus = history[0].status;

  for (let index = 1; index < history.length; index += 1) {
    const entry = history[index];
    const at = entry.at?.trim();
    const delta = getMomentumTransitionDelta(prevStatus, entry.status, {
      dueDate: task.dueDate,
      at,
    });

    if (delta !== 0 && at && isOnCalendarDay(at, today)) {
      const status = primaryScoredStatusForDelta(delta, prevStatus, entry.status);

      events.push({
        id: `${task.id}:${at}:${index}`,
        taskId: task.id,
        taskTitle: task.title,
        status,
        fromStatus: normalizeMomentumStatus(prevStatus),
        toStatus: normalizeMomentumStatus(entry.status),
        label:
          delta > 0
            ? forwardLabel(status)
            : backwardLabel(status),
        at,
        points: delta,
        assignees: task.assignees,
      });
    }

    prevStatus = entry.status;
  }

  return events.sort(
    (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()
  );
}

export function getAllMomentumEvents(
  tasks: CommandTask[],
  today: string = calendarToday()
): MomentumEvent[] {
  return tasks
    .flatMap((task) => getMomentumEventsForTask(task, today))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

export function getAssigneeMomentumEvents(
  tasks: CommandTask[],
  assigneeEmail: string,
  today: string = calendarToday()
): MomentumEvent[] {
  const email = assigneeEmail.toLowerCase();
  return getAllMomentumEvents(tasks, today).filter((e) =>
    e.assignees.some((a) => a.toLowerCase() === email)
  );
}

export function sumPointsForAssignee(
  tasks: CommandTask[],
  assigneeEmail: string,
  today: string = calendarToday()
): number {
  return getAssigneeMomentumEvents(tasks, assigneeEmail, today).reduce(
    (sum, e) => sum + e.points,
    0
  );
}

export function countPointsTodayByAssignee(
  tasks: CommandTask[],
  today: string = calendarToday()
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const event of getAllMomentumEvents(tasks, today)) {
    for (const email of event.assignees) {
      const key = email.toLowerCase();
      totals.set(key, (totals.get(key) ?? 0) + event.points);
    }
  }
  return totals;
}

export function getTodayPointsLeaderboard(
  tasks: CommandTask[],
  today: string = calendarToday(),
  limit = 5
): LeaderboardEntry[] {
  const totals = countPointsTodayByAssignee(tasks, today);
  return [...totals.entries()]
    .map(([email, points]) => ({ email, points }))
    .filter((e) => e.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit);
}

export interface DailyLeaderboardSummary {
  day: string;
  winnerEmail: string | null;
  winnerPoints: number;
  totalPoints: number;
  participantCount: number;
  leaderboard: LeaderboardEntry[];
}

export function getDailyLeaderboardSummary(
  tasks: CommandTask[],
  day: string
): DailyLeaderboardSummary {
  const leaderboard = getTodayPointsLeaderboard(tasks, day, 999);
  const totalPoints = leaderboard.reduce((sum, entry) => sum + entry.points, 0);
  const winner = leaderboard[0] ?? null;
  return {
    day,
    winnerEmail: winner?.email ?? null,
    winnerPoints: winner?.points ?? 0,
    totalPoints,
    participantCount: leaderboard.length,
    leaderboard,
  };
}

/** Calendar days in a month (YYYY-MM) with momentum points. Newest first. */
export function listActiveDaysInMonth(tasks: CommandTask[], month: string): string[] {
  const [year, mon] = month.split('-').map(Number);
  if (!year || !mon) return [];
  const lastDay = new Date(year, mon, 0).getDate();
  const active: string[] = [];
  for (let d = 1; d <= lastDay; d += 1) {
    const day = `${month}-${String(d).padStart(2, '0')}`;
    const totals = countPointsTodayByAssignee(tasks, day);
    if ([...totals.values()].some((pts) => pts !== 0)) {
      active.push(day);
    }
  }
  return active.reverse();
}

/** Sum momentum points per assignee across active days in a month. */
export function getMonthMomentumTotals(
  tasks: CommandTask[],
  month: string
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const day of listActiveDaysInMonth(tasks, month)) {
    for (const [email, pts] of countPointsTodayByAssignee(tasks, day)) {
      totals.set(email, (totals.get(email) ?? 0) + pts);
    }
  }
  return totals;
}

export interface DayTaskSummary {
  taskId: string;
  taskTitle: string;
  module: string;
  status: string;
  points: number;
}

export function getDayTaskSummaries(
  tasks: CommandTask[],
  day: string,
  assigneeEmail?: string | null
): DayTaskSummary[] {
  const events = assigneeEmail
    ? getAssigneeMomentumEvents(tasks, assigneeEmail, day)
    : getAllMomentumEvents(tasks, day);
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const byTask = new Map<string, DayTaskSummary>();

  for (const event of events) {
    const task = taskById.get(event.taskId);
    const existing = byTask.get(event.taskId) ?? {
      taskId: event.taskId,
      taskTitle: event.taskTitle,
      module: impactLabelForTask(task),
      status: task?.status ?? event.toStatus,
      points: 0,
    };
    existing.points += event.points;
    if (task?.status) existing.status = task.status;
    byTask.set(event.taskId, existing);
  }

  return [...byTask.values()]
    .filter((row) => row.points !== 0)
    .sort((a, b) => b.points - a.points || a.taskTitle.localeCompare(b.taskTitle));
}

export interface DayPointsSplit {
  earned: number;
  lost: number;
  net: number;
}

export function getDayPointsSplit(
  tasks: CommandTask[],
  assigneeEmail: string,
  day: string
): DayPointsSplit {
  const events = getAssigneeMomentumEvents(tasks, assigneeEmail, day);
  let earned = 0;
  let lost = 0;
  for (const event of events) {
    if (event.points > 0) earned += event.points;
    else if (event.points < 0) lost += Math.abs(event.points);
  }
  return { earned, lost, net: earned - lost };
}

/** Sum of all negative momentum points across the team in a month. */
export function getMonthPenaltyPoints(tasks: CommandTask[], month: string): number {
  let total = 0;
  for (const day of listActiveDaysInMonth(tasks, month)) {
    for (const event of getAllMomentumEvents(tasks, day)) {
      if (event.points < 0) total += Math.abs(event.points);
    }
  }
  return total;
}

export interface MemberMonthSummary {
  monthPoints: number;
  activeDays: number;
  daysWon: number;
  monthRank: number;
  totalRanked: number;
  dailyBreakdown: { day: string; points: number; earned: number; lost: number }[];
}

export function getMemberMonthSummary(
  tasks: CommandTask[],
  assigneeEmail: string,
  month: string
): MemberMonthSummary {
  const email = assigneeEmail.toLowerCase();
  const days = listActiveDaysInMonth(tasks, month);
  const dailyBreakdown: MemberMonthSummary['dailyBreakdown'] = [];
  let monthPoints = 0;
  let daysWon = 0;

  for (const day of days) {
    const split = getDayPointsSplit(tasks, email, day);
    if (split.net !== 0 || split.earned > 0 || split.lost > 0) {
      dailyBreakdown.push({
        day,
        points: split.net,
        earned: split.earned,
        lost: split.lost,
      });
      monthPoints += split.net;
    }
    const winner = getDailyLeaderboardSummary(tasks, day).winnerEmail;
    if (winner?.toLowerCase() === email) daysWon += 1;
  }

  const leaderboard = [...getMonthMomentumTotals(tasks, month).entries()]
    .map(([e, points]) => ({ email: e, points }))
    .filter((e) => e.points > 0)
    .sort((a, b) => b.points - a.points);
  const rankIdx = leaderboard.findIndex((e) => e.email === email);

  return {
    monthPoints,
    activeDays: dailyBreakdown.length,
    daysWon,
    monthRank: rankIdx >= 0 ? rankIdx + 1 : 0,
    totalRanked: leaderboard.length,
    dailyBreakdown,
  };
}

export function getMemberMonthEvents(
  tasks: CommandTask[],
  assigneeEmail: string,
  month: string
): MomentumEvent[] {
  return listActiveDaysInMonth(tasks, month)
    .flatMap((day) => getAssigneeMomentumEvents(tasks, assigneeEmail, day))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

export function getMemberMonthTaskSummaries(
  tasks: CommandTask[],
  assigneeEmail: string,
  month: string
): DayTaskSummary[] {
  const byTask = new Map<string, DayTaskSummary>();
  for (const day of listActiveDaysInMonth(tasks, month)) {
    for (const row of getDayTaskSummaries(tasks, day, assigneeEmail)) {
      const existing = byTask.get(row.taskId);
      if (existing) {
        existing.points += row.points;
      } else {
        byTask.set(row.taskId, { ...row });
      }
    }
  }
  return [...byTask.values()]
    .filter((row) => row.points !== 0)
    .sort((a, b) => b.points - a.points || a.taskTitle.localeCompare(b.taskTitle));
}

export function getMemberMonthImpactGroups(
  tasks: CommandTask[],
  assigneeEmail: string,
  month: string
): ImpactGroup[] {
  const merged = new Map<string, ImpactGroup>();
  for (const day of listActiveDaysInMonth(tasks, month)) {
    for (const group of getImpactGroups(tasks, assigneeEmail, day)) {
      const existing = merged.get(group.key) ?? {
        key: group.key,
        label: group.label,
        completedCount: 0,
        pointsEarned: 0,
      };
      existing.pointsEarned += group.pointsEarned;
      existing.completedCount += group.completedCount;
      merged.set(group.key, existing);
    }
  }
  return [...merged.values()].sort(
    (a, b) => b.pointsEarned - a.pointsEarned || b.completedCount - a.completedCount
  );
}

export function getAssigneeRankToday(
  tasks: CommandTask[],
  assigneeEmail: string,
  today: string = calendarToday()
): { rank: number; points: number; totalOnBoard: number } {
  const email = assigneeEmail.toLowerCase();
  const leaderboard = getTodayPointsLeaderboard(tasks, today, 999);
  const idx = leaderboard.findIndex((e) => e.email === email);
  if (idx < 0) {
    return { rank: 0, points: 0, totalOnBoard: leaderboard.length };
  }
  return {
    rank: idx + 1,
    points: leaderboard[idx].points,
    totalOnBoard: leaderboard.length,
  };
}

function hasMomentumOnDay(
  tasks: CommandTask[],
  assigneeEmail: string,
  day: string
): boolean {
  return sumPointsForAssignee(tasks, assigneeEmail, day) > 0;
}

/** Consecutive days ending today with at least one momentum point. */
export function getMomentumStreak(
  tasks: CommandTask[],
  assigneeEmail: string,
  today: string = calendarToday()
): number {
  if (!assigneeEmail) return 0;
  let streak = 0;
  let cursor = today;
  while (hasMomentumOnDay(tasks, assigneeEmail, cursor)) {
    streak += 1;
    cursor = addCalendarDays(cursor, -1);
  }
  return streak;
}

export function formatEventTime(at: string): string {
  return formatCompletionTime(at);
}

export function getDayMomentumStats(
  events: MomentumEvent[]
): DayMomentumStats {
  let startedCount = 0;
  let reviewCount = 0;
  let completedCount = 0;

  for (const event of events) {
    if (event.points <= 0) continue;
    if (event.toStatus === 'progress') startedCount += 1;
    if (event.toStatus === 'review') reviewCount += 1;
    if (event.toStatus === 'done') completedCount += 1;
  }

  return {
    points: events.reduce((sum, e) => sum + e.points, 0),
    startedCount,
    reviewCount,
    completedCount,
    totalMoves: events.filter((e) => e.points > 0).length,
  };
}

function impactLabelForTask(task: CommandTask | undefined): string {
  if (!task) return 'Other';
  if (task.source?.parentName?.trim()) return task.source.parentName.trim();
  const dept = task.department;
  if (dept === 'product') return 'Product';
  if (dept === 'sales') return 'Sales';
  if (dept === 'marketing') return 'Marketing';
  return 'General';
}

export function getImpactGroups(
  tasks: CommandTask[],
  assigneeEmail: string,
  today: string = calendarToday()
): ImpactGroup[] {
  const events = getAssigneeMomentumEvents(tasks, assigneeEmail, today);
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const groups = new Map<string, ImpactGroup>();

  for (const event of events) {
    if (event.points <= 0) continue;
    const task = taskById.get(event.taskId);
    const label = impactLabelForTask(task);
    const key = label.toLowerCase();
    const existing = groups.get(key) ?? {
      key,
      label,
      completedCount: 0,
      pointsEarned: 0,
    };
    existing.pointsEarned += event.points;
    if (event.toStatus === 'done') {
      existing.completedCount += 1;
    }
    groups.set(key, existing);
  }

  return [...groups.values()].sort(
    (a, b) => b.pointsEarned - a.pointsEarned || b.completedCount - a.completedCount
  );
}

export function getTopCompletedTaskToday(
  events: MomentumEvent[]
): MomentumEvent | null {
  return (
    events.find((e) => e.points > 0 && e.toStatus === 'done') ?? null
  );
}
