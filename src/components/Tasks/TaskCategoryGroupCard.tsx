'use client';

import React, { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { CommandTask } from '@/types/task';
import {
  displayTasksInGroup,
  type TaskCategoryGroupSummary,
} from '@/lib/taskListGrouping';
import type { TeamMember } from '@/lib/useTeamRoster';
import { currentPathWithQuery, withReturnTo } from '@/lib/navigationReturn';
import TaskCard from './TaskCard';
import styles from './Tasks.module.css';

interface TaskCategoryGroupCardProps {
  group: TaskCategoryGroupSummary;
  teamMembers: TeamMember[];
  onTaskClick: (task: CommandTask) => void;
  /** Kanban board passes true so nested tasks can be dragged */
  nestedDraggable?: boolean;
}

export default function TaskCategoryGroupCard({
  group,
  teamMembers,
  onTaskClick,
  nestedDraggable = false,
}: TaskCategoryGroupCardProps) {
  const [expanded, setExpanded] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const returnPath = currentPathWithQuery(pathname, searchParams);

  const visibleTasks = displayTasksInGroup(group);
  const doneCount = group.tasks.filter((t) => t.status === 'done').length;
  const skippedCount = group.tasks.filter((t) => t.status === 'skipped').length;
  const countLabel =
    group.remainingCount > 0
      ? `${group.remainingCount} left`
      : doneCount > 0
        ? `${doneCount} done`
        : `${skippedCount} skipped`;

  const typeLabel =
    group.sourceType === 'event'
      ? 'E'
      : group.sourceType === 'campaign'
        ? 'C'
        : group.sourceType === 'sales'
          ? 'S'
          : 'P';

  const typeClass =
    group.sourceType === 'event'
      ? styles.sourceTypeEvent
      : group.sourceType === 'campaign'
        ? styles.sourceTypeCampaign
        : group.sourceType === 'sales'
          ? styles.sourceTypeSales
          : styles.sourceTypeProgram;

  const toggleExpanded = () => setExpanded((open) => !open);

  const goToSource = (e: React.MouseEvent) => {
    e.stopPropagation();
    router.push(withReturnTo(group.href, returnPath));
  };

  return (
    <div
      className={`${styles.card} ${styles.categoryGroupCard} ${
        expanded ? styles.categoryGroupCardExpanded : ''
      }`.trim()}
    >
      <div
        className={styles.categoryGroupHeader}
        onClick={toggleExpanded}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleExpanded();
          }
        }}
      >
        <div className={styles.sourceCardHeader}>
          <span className={typeClass} title="Initiative">
            {typeLabel}
          </span>
          <button
            type="button"
            className={styles.categoryGroupEventLink}
            onClick={goToSource}
            title="Open initiative"
          >
            {group.parentName}
          </button>
          <svg
            className={`${styles.categoryGroupChevron} ${
              expanded ? styles.categoryGroupChevronOpen : ''
            }`.trim()}
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path d="M19 9l-7 7-7-7" />
          </svg>
        </div>
        <div className={styles.categoryGroupBody}>
          <div className={styles.categoryGroupNameRow}>
            <span className={styles.categoryGroupName}>{group.categoryName}</span>
            {group.stageName ? (
              <span className={styles.categoryGroupStep}>{group.stageName}</span>
            ) : null}
          </div>
          <span className={styles.categoryGroupCount}>{countLabel}</span>
        </div>
      </div>

      {expanded ? (
        <div className={styles.categoryGroupTasks}>
          {visibleTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              teamMembers={teamMembers}
              draggable={nestedDraggable}
              onClick={() => onTaskClick(task)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
