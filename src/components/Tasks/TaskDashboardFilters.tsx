'use client';

import React from 'react';
import type { StatusColumn } from '@/types/task';
import { PRIORITIES } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { calendarToday, formatDashboardDate } from '@/lib/taskDashboard';
import type { DueDateFilterValue } from './TaskDueDateFilter';
import TaskDueDateFilter from './TaskDueDateFilter';
import FilterSelect from './FilterSelect';
import styles from './Tasks.module.css';
import dashStyles from '@/views/Tasks/TasksDashboardView.module.css';

export interface DashboardFilterState {
  month: string;
  assignee: string;
  status: string;
  priority: string;
  dueDate: DueDateFilterValue;
}

interface TaskDashboardFiltersProps {
  filters: DashboardFilterState;
  defaultAssignee: string;
  onChange: (patch: Partial<DashboardFilterState>) => void;
  onClear: () => void;
  onAddTask?: () => void;
  teamMembers: TeamMember[];
  statusColumns: StatusColumn[];
}

export default function TaskDashboardFilters({
  filters,
  defaultAssignee,
  onChange,
  onClear,
  onAddTask,
  teamMembers,
  statusColumns,
}: TaskDashboardFiltersProps) {
  const { displayMemberName } = useAvengersMode();
  const today = calendarToday();

  const hasActive =
    filters.status !== 'all' ||
    filters.priority !== 'all' ||
    filters.assignee !== defaultAssignee ||
    filters.dueDate !== 'all';

  return (
    <div className={`${styles.filtersWrap} ${dashStyles.dashboardFilters}`}>
      <div className={`${styles.filtersRow} ${dashStyles.dashboardFiltersRow}`}>
        <time
          className={`${dashStyles.todayDate} ${dashStyles.dashboardDate}`}
          dateTime={today}
        >
          {formatDashboardDate()}
        </time>

        {onAddTask ? (
          <button
            type="button"
            className={styles.colAddBtn}
            onClick={onAddTask}
            aria-label="Add task"
            title="Add task"
          >
            +
          </button>
        ) : null}

        <div className={`${styles.filtersRight} ${dashStyles.dashboardFiltersRight}`}>
          <FilterSelect
            compact
            ariaLabel="Filter by assignee"
            value={filters.assignee}
            onChange={(v) => onChange({ assignee: v })}
            options={[
              { value: 'all', label: 'All assignees' },
              ...teamMembers.map((m) => ({
                value: m.email,
                label: displayMemberName(m.email, teamMembers),
              })),
            ]}
          />

          <FilterSelect
            compact
            ariaLabel="Filter by status"
            value={filters.status}
            onChange={(v) => onChange({ status: v })}
            options={[
              { value: 'all', label: 'All statuses' },
              ...statusColumns.map((s) => ({ value: s.id, label: s.label })),
            ]}
          />

          <FilterSelect
            compact
            ariaLabel="Filter by priority"
            value={filters.priority}
            onChange={(v) => onChange({ priority: v })}
            options={[
              { value: 'all', label: 'All priorities' },
              ...PRIORITIES.map((p) => ({ value: p.id, label: p.label })),
            ]}
          />

          <TaskDueDateFilter
            compact
            value={filters.dueDate}
            onChange={(dueDate) => onChange({ dueDate })}
          />

          {hasActive && (
            <button type="button" className={styles.clearBtn} onClick={onClear}>
              Clear filters
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
