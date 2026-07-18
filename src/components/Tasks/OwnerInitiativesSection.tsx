'use client';

import React from 'react';
import type { TeamMember } from '@/lib/useTeamRoster';
import { useOwnerInitiativeScope } from '@/lib/useOwnerInitiativeScope';
import { buildMarketingTaskId } from '@/lib/marketingTasks';
import {
  isSameInitiativeFilter,
  type InitiativeFilter,
} from '@/lib/initiativeFilter';
import type { OwnerScopeItem } from '@/lib/ownerInitiativeScope';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import InitiativeHealthBadge from '@/components/InitiativeHealth/InitiativeHealthBadge';
import styles from './OwnerInitiativesSection.module.css';

const PREVIEW_TASK_COUNT = 4;

interface OwnerInitiativesSectionProps {
  /** Whose initiative/category ownership to show (usually the assignee filter). */
  viewAsEmail: string;
  loggedInEmail: string;
  month: string;
  teamMembers: TeamMember[];
  onTaskClick: (taskId: string) => void;
  selectedInitiativeFilter: InitiativeFilter | null;
  onToggleInitiativeFilter: (item: OwnerScopeItem) => void;
}

function taskTitle(task: { title?: string; name?: string }): string {
  return (task.title || task.name || 'Untitled task').trim();
}

export default function OwnerInitiativesSection({
  viewAsEmail,
  loggedInEmail,
  month,
  teamMembers,
  onTaskClick,
  selectedInitiativeFilter,
  onToggleInitiativeFilter,
}: OwnerInitiativesSectionProps) {
  const { displayMemberName } = useAvengersMode();
  const { items, loading } = useOwnerInitiativeScope(
    viewAsEmail,
    teamMembers,
    month
  );

  if (loading) return null;
  // Collapse entirely when empty — no large blank box on the dashboard.
  if (items.length === 0) return null;

  const isSelf =
    viewAsEmail.toLowerCase() === loggedInEmail.toLowerCase();
  const ownerLabel = viewAsEmail
    ? displayMemberName(viewAsEmail, teamMembers)
    : 'You';

  const overdueTotal = items.reduce(
    (sum, item) => sum + item.health.overdueCount,
    0
  );
  const openTotal = items.reduce(
    (sum, item) => sum + item.health.openCount,
    0
  );

  return (
    <section className={styles.ownerPanel}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>
            {isSelf
              ? 'Your initiatives & categories'
              : `${ownerLabel}'s initiatives & categories`}
          </h2>
          <p className={styles.subtitle}>
            {isSelf
              ? 'Health and open work for events, campaigns, and sales you own this month'
              : `Health and open work ${ownerLabel} owns this month — click a card to filter tasks below`}
          </p>
        </div>
        {items.length > 0 ? (
          <span className={styles.summary}>
            {openTotal} open
            {overdueTotal > 0 ? ` · ${overdueTotal} overdue` : ''}
          </span>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className={styles.empty}>
          {isSelf
            ? 'No open tasks on initiatives or categories you own for this month.'
            : `No open tasks on initiatives or categories ${ownerLabel} owns for this month.`}
        </p>
      ) : (
        <div className={styles.grid}>
          {items.map((item) => {
            const cardClass =
              item.health.color === 'red'
                ? styles.cardRed
                : item.health.color === 'amber'
                  ? styles.cardAmber
                  : '';
            const isSelected = isSameInitiativeFilter(
              selectedInitiativeFilter,
              item.initiativeKind,
              item.parentId
            );
            const previewTasks = item.openTasks.slice(0, PREVIEW_TASK_COUNT);
            const hiddenCount = Math.max(
              0,
              item.openTasks.length - previewTasks.length
            );

            return (
              <article
                key={item.id}
                className={`${styles.card} ${cardClass} ${
                  isSelected ? styles.cardSelected : ''
                }`.trim()}
                role="button"
                tabIndex={0}
                onClick={() => onToggleInitiativeFilter(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onToggleInitiativeFilter(item);
                  }
                }}
              >
                <div className={styles.cardTop}>
                  <div>
                    <span className={styles.cardTitle}>{item.label}</span>
                    <span className={styles.roleTag}>{item.roleLabel}</span>
                  </div>
                  <InitiativeHealthBadge
                    health={item.health}
                    showOverdueTag={false}
                  />
                </div>

                <div className={styles.stats}>
                  <span className={styles.statPill}>
                    {item.health.openCount} open
                  </span>
                  {item.health.overdueCount > 0 ? (
                    <span className={`${styles.statPill} ${styles.statPillOverdue}`}>
                      {item.health.overdueCount} overdue
                    </span>
                  ) : null}
                  <span className={styles.statPill}>
                    {item.health.doneCount}/{item.health.totalTasks} done
                  </span>
                </div>

                <ul className={styles.taskList}>
                  {previewTasks.map((task) => {
                    const marketingTaskId = buildMarketingTaskId(
                      item.initiativeKind,
                      item.parentId,
                      task.id
                    );
                    const overdue = item.overdueTasks.some(
                      (overdueTask) => overdueTask.id === task.id
                    );
                    return (
                      <li key={task.id}>
                        <button
                          type="button"
                          className={`${styles.taskItem} ${
                            overdue ? styles.taskItemOverdue : ''
                          }`.trim()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onTaskClick(marketingTaskId);
                          }}
                        >
                          {taskTitle(task)}
                          {overdue ? ' · overdue' : ''}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {hiddenCount > 0 ? (
                  <span className={styles.taskMore}>
                    +{hiddenCount} more open task{hiddenCount === 1 ? '' : 's'}
                  </span>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
