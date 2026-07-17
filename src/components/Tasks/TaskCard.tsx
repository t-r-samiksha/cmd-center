'use client';

import React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useDraggable } from '@dnd-kit/core';
import { normalizeTaskStatus, PRIORITIES, type CommandTask } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberDisplayName, memberInitials } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { currentPathWithQuery, withReturnTo } from '@/lib/navigationReturn';
import { calendarToday, normalizeDueCalendarDate } from '@/lib/taskDashboard';
import styles from './Tasks.module.css';

interface TaskCardProps {
  task: CommandTask;
  teamMembers: TeamMember[];
  onClick: () => void;
  isOverlay?: boolean;
  /** Kanban board only — dashboard uses static cards for reliable click-to-open */
  draggable?: boolean;
}

function deptCardClass(dept: string): string {
  if (dept === 'product') return styles.cardDeptProduct;
  if (dept === 'sales') return styles.cardDeptSales;
  if (dept === 'marketing') return styles.cardDeptMarketing;
  return '';
}

function statusCardClass(status: string): string {
  switch (normalizeTaskStatus(status)) {
    case 'progress':
      return styles.cardStatusProgress;
    case 'review':
      return styles.cardStatusReview;
    case 'done':
      return styles.cardStatusDone;
    case 'skipped':
      return styles.cardStatusSkipped;
    default:
      return styles.cardStatusTodo;
  }
}

function priorityLabel(priority: string): string {
  return PRIORITIES.find((p) => p.id === priority)?.label ?? 'Medium';
}

function priorityTextClass(priority: string): string {
  if (priority === 'urgent') return styles.priorityTextUrgent;
  if (priority === 'high') return styles.priorityTextHigh;
  if (priority === 'low') return styles.priorityTextLow;
  return styles.priorityTextMedium;
}

function formatDue(dueDate: string): string {
  const iso = normalizeDueCalendarDate(dueDate);
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function AssigneeAvatars({
  assignees,
  teamMembers,
  resolveName,
}: {
  assignees: string[];
  teamMembers: TeamMember[];
  resolveName: (email: string) => string;
}) {
  if (!assignees.length) return null;

  return (
    <div className={styles.avatars}>
      {assignees.slice(0, 3).map((email, i) => {
        const name = resolveName(email);
        const realName = memberDisplayName(email, teamMembers);
        const member = teamMembers.find((m) => m.email === email);
        return (
          <div
            key={email}
            className={styles.avatar}
            title={name}
            style={{
              background: member?.av || 'var(--purple)',
              zIndex: 3 - i,
            }}
          >
            {memberInitials(realName)}
          </div>
        );
      })}
    </div>
  );
}

interface TaskCardBodyProps {
  task: CommandTask;
  teamMembers: TeamMember[];
  onClick: () => void;
  isOverlay?: boolean;
  isDragging?: boolean;
  setNodeRef?: (node: HTMLElement | null) => void;
  transform?: string;
  dragHandleProps?: React.HTMLAttributes<HTMLElement>;
}

function TaskCardBody({
  task,
  teamMembers,
  onClick,
  isOverlay,
  isDragging,
  setNodeRef,
  transform,
  dragHandleProps,
}: TaskCardBodyProps) {
  const { displayMemberName } = useAvengersMode();
  const resolveName = (email: string) => displayMemberName(email, teamMembers);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const returnPath = currentPathWithQuery(pathname, searchParams);

  const dueText = formatDue(task.dueDate);
  const today = calendarToday();
  const dueIso = normalizeDueCalendarDate(task.dueDate);
  const isOverdue =
    dueIso !== '' && dueIso < today && task.status !== 'done' && task.status !== 'skipped';
  const isSourceTask = Boolean(task.source);
  const showPriority = !isSourceTask;

  return (
    <div
      ref={setNodeRef}
      style={{ transform }}
      {...dragHandleProps}
      className={[
        styles.card,
        statusCardClass(task.status),
        deptCardClass(task.department),
        isDragging ? styles.cardDragging : '',
        isOverlay ? styles.cardOverlay : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={() => {
        if (!isDragging) onClick();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
    >
      {task.source && (
        <div className={styles.sourceCardHeader}>
          <span
            className={
              task.source.type === 'event'
                ? styles.sourceTypeEvent
                : task.source.type === 'campaign'
                  ? styles.sourceTypeCampaign
                  : task.source.type === 'sales'
                    ? styles.sourceTypeSales
                    : styles.sourceTypeProgram
            }
            title={
              task.source.type === 'event'
                ? 'Event'
                : task.source.type === 'campaign'
                  ? 'Campaign'
                  : task.source.type === 'sales'
                    ? 'Sales campaign'
                    : 'Platform program'
            }
          >
            {task.source.type === 'event'
              ? 'E'
              : task.source.type === 'campaign'
                ? 'C'
                : task.source.type === 'sales'
                  ? 'S'
                  : 'P'}
          </span>
          <button
            type="button"
            className={styles.sourceCardLink}
            onClick={(e) => {
              e.stopPropagation();
              router.push(withReturnTo(task.source!.href, returnPath));
            }}
          >
            {task.source.parentName}
          </button>
          <span className={`${styles.sourceCardDate} ${isOverdue ? styles.dueOverdue : ''}`}>
            {dueText}
          </span>
        </div>
      )}

      <div className={styles.cardTitleRow}>
        <div className={styles.cardTitle}>{task.title}</div>
        <AssigneeAvatars
          assignees={task.assignees || []}
          teamMembers={teamMembers}
          resolveName={resolveName}
        />
      </div>

      {!isSourceTask && (
        <div className={styles.cardMetaRow}>
          <span className={`${styles.dueDate} ${isOverdue ? styles.dueOverdue : ''}`}>
            {dueText}
          </span>
          {showPriority ? (
            <span className={`${styles.priorityText} ${priorityTextClass(task.priority)}`}>
              {priorityLabel(task.priority)}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

function DraggableTaskCard(props: TaskCardProps) {
  const { task, isOverlay } = props;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    disabled: isOverlay,
  });

  const translate = transform
    ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
    : undefined;

  return (
    <TaskCardBody
      {...props}
      setNodeRef={setNodeRef}
      transform={translate}
      isDragging={isDragging}
      dragHandleProps={{ ...listeners, ...attributes }}
    />
  );
}

export default function TaskCard({ draggable = true, ...props }: TaskCardProps) {
  if (draggable === false) {
    return <TaskCardBody {...props} />;
  }
  return <DraggableTaskCard {...props} />;
}
