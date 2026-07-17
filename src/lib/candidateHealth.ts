import type { CommandTask, TaskPriority } from '@/types/task';
import type { TeamMember } from './teamMemberUtils';
import { calendarToday, isOpenTask, isOverdue } from './taskDashboard';

export type HealthColor = 'green' | 'amber' | 'red';

export interface HealthDeduction {
  reason: string;
  points: number;
  taskTitle?: string;
  priority?: TaskPriority;
  overdue?: boolean;
}

export interface CandidateHealth {
  email: string;
  name: string;
  score: number;
  color: HealthColor;
  totalAssigned: number;
  doneCount: number;
  openCount: number;
  overdueCount: number;
  breakdown: {
    completionScore: number;
    deductions: HealthDeduction[];
    colorReason: string;
  };
}

const OVERDUE_DEDUCTION: Record<TaskPriority, number> = {
  urgent: 8,
  high: 5,
  medium: 2,
  low: 1,
};

const CLOSED = new Set(['done', 'skipped']);

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function tasksForMember(tasks: CommandTask[], email: string): CommandTask[] {
  const lower = email.toLowerCase();
  return tasks.filter((t) =>
    t.assignees.some((a) => a.toLowerCase() === lower)
  );
}

export function computeCandidateHealth(
  member: TeamMember,
  allTasks: CommandTask[],
  today: string = calendarToday()
): CandidateHealth {
  const assigned = tasksForMember(allTasks, member.email);
  const totalAssigned = assigned.length;
  const doneCount = assigned.filter((t) => CLOSED.has(t.status)).length;
  const openTasks = assigned.filter((t) => isOpenTask(t));
  const openCount = openTasks.length;
  const overdueTasks = openTasks.filter((t) => isOverdue(t, today));
  const overdueCount = overdueTasks.length;

  const completionScore =
    totalAssigned === 0 ? 100 : clampScore((doneCount / totalAssigned) * 100);

  const deductions: HealthDeduction[] = [];
  let deductionTotal = 0;

  for (const task of overdueTasks) {
    const priority = task.priority || 'medium';
    const pts = OVERDUE_DEDUCTION[priority];
    deductionTotal += pts;
    deductions.push({
      reason: `Overdue (${priority})`,
      points: pts,
      taskTitle: task.title,
      priority,
      overdue: true,
    });
  }

  const score =
    totalAssigned === 0 ? 100 : clampScore(100 - deductionTotal);

  const hasUrgentHighOpen = openTasks.some(
    (t) => t.priority === 'urgent' || t.priority === 'high'
  );

  let color: HealthColor = 'green';
  let colorReason = 'Green — no overdue tasks';
  if (overdueCount > 0) {
    color = 'red';
    const urgentOverdue = overdueTasks.filter((t) => t.priority === 'urgent').length;
    colorReason =
      urgentOverdue > 0
        ? `Red — ${overdueCount} overdue (${urgentOverdue} urgent)`
        : `Red — ${overdueCount} overdue task${overdueCount === 1 ? '' : 's'}`;
  } else if (hasUrgentHighOpen) {
    color = 'amber';
    colorReason = 'Amber — urgent or high priority work still open';
  } else if (openCount > 0) {
    colorReason = 'Green — open tasks, nothing overdue';
  } else if (totalAssigned > 0) {
    colorReason = 'Green — all assigned tasks complete';
  }

  return {
    email: member.email,
    name: member.name,
    score,
    color,
    totalAssigned,
    doneCount,
    openCount,
    overdueCount,
    breakdown: {
      completionScore,
      deductions,
      colorReason,
    },
  };
}

export function computeTeamHealth(
  teamMembers: TeamMember[],
  allTasks: CommandTask[]
): CandidateHealth[] {
  return teamMembers.map((m) => computeCandidateHealth(m, allTasks));
}
