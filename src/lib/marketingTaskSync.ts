import type { CommandTask, TaskPriority } from '@/types/task';
import type { TeamMember } from './teamMemberUtils';
import { findMemberByToken, normalizeAssigneeEmails } from './teamMemberUtils';
import { applyDueDateChange } from './taskDueDatePolicy';
import { applyMarketingTaskStatusUpdate } from './marketingTaskStatus';
import type { MarketingDetailedTask, MarketingParent } from './marketingTasks';

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

function now(): string {
  return new Date().toISOString();
}

export function applyCommandPatchToDetailed(
  existing: MarketingDetailedTask,
  patch: Partial<CommandTask>,
  parent: MarketingParent,
  members: TeamMember[],
  displayMemberName: (email: string, roster: TeamMember[]) => string
): Partial<MarketingDetailedTask> {
  const detailedPatch: Partial<MarketingDetailedTask> = {};

  if (patch.title !== undefined) detailedPatch.title = patch.title;
  if (patch.description !== undefined) detailedPatch.description = patch.description;
  if (patch.priority !== undefined) detailedPatch.priority = patch.priority;
  if (patch.department !== undefined) detailedPatch.department = patch.department;
  if (patch.departments !== undefined) {
    detailedPatch.departments = patch.departments;
    if (patch.departments.length) {
      detailedPatch.department = patch.departments[0];
    }
  }
  if (patch.dueDate !== undefined) {
    const dueDateChange = applyDueDateChange(existing, patch.dueDate);
    if (dueDateChange) {
      detailedPatch.dueDate = dueDateChange.dueDate;
      detailedPatch.dueDateChangeCount = dueDateChange.dueDateChangeCount;
    }
  }
  if (patch.startDate !== undefined) detailedPatch.startDate = patch.startDate;
  if (patch.timeEstimate !== undefined) detailedPatch.timeEstimate = patch.timeEstimate;
  if (patch.tags !== undefined) detailedPatch.tags = patch.tags;
  if (patch.subtasks !== undefined) detailedPatch.subtasks = patch.subtasks;
  if (patch.checklist !== undefined) detailedPatch.checklist = patch.checklist;
  if (patch.comments !== undefined) detailedPatch.comments = patch.comments;
  if (patch.activity !== undefined) detailedPatch.activity = patch.activity;
  if (patch.statusHistory !== undefined) detailedPatch.statusHistory = patch.statusHistory;
  if (patch.completedAt !== undefined) detailedPatch.completedAt = patch.completedAt;
  if (patch.createdBy !== undefined) detailedPatch.createdBy = patch.createdBy;

  if (patch.status !== undefined) {
    Object.assign(
      detailedPatch,
      applyMarketingTaskStatusUpdate(existing, patch.status, parent)
    );
  }

  if (patch.assignees !== undefined) {
    const normalized = normalizeAssigneeEmails(patch.assignees, members);
    detailedPatch.owner = normalized
      .map((email) => displayMemberName(email, members))
      .filter(Boolean)
      .join(', ');
    detailedPatch.assignees = normalized;
  }

  if (patch.taskCategory !== undefined) {
    detailedPatch.taskCategory = patch.taskCategory;
  }
  if (patch.taskCategoryId !== undefined) {
    detailedPatch.taskCategoryId = patch.taskCategoryId;
  }

  return detailedPatch;
}

export function appendMarketingTaskActivity(
  existing: MarketingDetailedTask,
  entries: NonNullable<MarketingDetailedTask['activity']>
): MarketingDetailedTask['activity'] {
  return [...(existing.activity || []), ...entries];
}

export function buildMarketingTaskActivity(text: string, userName?: string) {
  return { id: uid(), text, at: now(), userName };
}

export function ownersToAssignees(
  owner: string | undefined,
  members: TeamMember[]
): string[] {
  if (!owner?.trim()) return [];
  const parts = owner.split(',').map((s) => s.trim()).filter(Boolean);
  const emails: string[] = [];
  for (const part of parts) {
    const member = findMemberByToken(part, members);
    if (member) {
      if (!emails.includes(member.email)) emails.push(member.email);
    } else if (part.includes('@')) {
      const email = part.toLowerCase();
      if (!emails.includes(email)) emails.push(email);
    }
  }
  return emails;
}

export function normalizeMarketingPriority(value: unknown): TaskPriority {
  if (value === 'urgent' || value === 'high' || value === 'medium' || value === 'low') {
    return value;
  }
  return 'medium';
}
