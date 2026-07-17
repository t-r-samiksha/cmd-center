'use client';

import React from 'react';
import type { CommandTask, Department, TaskPriority } from '@/types/task';
import { taskMatchesDepartmentFilter } from '@/lib/taskDepartments';
import { DEPARTMENTS, PRIORITIES } from '@/types/task';
import type { StatusColumn } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { matchesTaskMonthFilter } from '@/lib/marketingTasks';
import { matchesDueDateFilter, calendarToday } from '@/lib/taskDashboard';
import type { DueDateFilterValue } from './TaskDueDateFilter';
import TaskDueDateFilter from './TaskDueDateFilter';
import FilterSelect from './FilterSelect';
import styles from './Tasks.module.css';

export type TaskSourceFilter =
  | 'all'
  | 'event'
  | 'program'
  | 'campaign'
  | 'sales'
  | 'manual';

export interface TaskFilterState {
  month: string;
  assignee: string;
  department: string;
  status: string;
  priority: string;
  source: TaskSourceFilter;
  dueDate: DueDateFilterValue;
}

interface TaskFiltersProps {
  filters: TaskFilterState;
  onChange: (patch: Partial<TaskFilterState>) => void;
  onClear: () => void;
  teamMembers: TeamMember[];
  statusColumns: StatusColumn[];
  showSales?: boolean;
}

const DEPT_COLORS: Record<Department, { bg: string; text: string; border: string }> = {
  product: {
    bg: 'var(--blue-bg)',
    text: 'var(--blue)',
    border: 'var(--blue-br)',
  },
  sales: {
    bg: 'var(--teal-bg)',
    text: 'var(--teal)',
    border: 'var(--teal-br)',
  },
  marketing: {
    bg: 'var(--amber-bg)',
    text: 'var(--amber)',
    border: 'var(--amber-br)',
  },
};

export default function TaskFilters({
  filters,
  onChange,
  onClear,
  teamMembers,
  statusColumns,
  showSales = true,
}: TaskFiltersProps) {
  const { displayMemberName } = useAvengersMode();
  const departments = showSales ? DEPARTMENTS : DEPARTMENTS.filter((d) => d.id !== 'sales');
  const sourceOptions = [
    { value: 'all', label: 'All sources' },
    { value: 'event', label: 'Events' },
    { value: 'program', label: 'Platform' },
    { value: 'campaign', label: 'Marketing Campaigns' },
    { value: 'sales', label: 'Sales campaigns' },
    { value: 'manual', label: 'Manual' },
  ];
  const hasActive =
    filters.assignee !== 'all' ||
    filters.department !== 'all' ||
    filters.status !== 'all' ||
    filters.priority !== 'all' ||
    filters.source !== 'all' ||
    filters.dueDate !== 'all';

  return (
    <div className={styles.filtersWrap}>
      <div className={styles.filtersRow}>
        <div className={styles.deptFilterGroup}>
          <button
            type="button"
            className={`${styles.deptFilterBtn} ${filters.department === 'all' ? styles.deptFilterActive : ''}`}
            onClick={() => onChange({ department: 'all' })}
          >
            All
          </button>
          {departments.map((d) => {
            const colors = DEPT_COLORS[d.id];
            const active = filters.department === d.id;
            return (
              <button
                key={d.id}
                type="button"
                className={`${styles.deptFilterBtn} ${active ? styles.deptFilterActive : ''}`}
                style={
                  active
                    ? {
                        background: colors.bg,
                        color: colors.text,
                        borderColor: colors.border,
                      }
                    : undefined
                }
                onClick={() => onChange({ department: d.id })}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <div className={styles.filtersRight}>
          <FilterSelect
            ariaLabel="Filter by source"
            value={filters.source}
            onChange={(v) => onChange({ source: v as TaskSourceFilter })}
            options={sourceOptions}
          />

          <FilterSelect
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
            ariaLabel="Filter by status"
            value={filters.status}
            onChange={(v) => onChange({ status: v })}
            options={[
              { value: 'all', label: 'All statuses' },
              ...statusColumns.map((s) => ({ value: s.id, label: s.label })),
            ]}
          />

          <FilterSelect
            ariaLabel="Filter by priority"
            value={filters.priority}
            onChange={(v) => onChange({ priority: v })}
            options={[
              { value: 'all', label: 'All priorities' },
              ...PRIORITIES.map((p) => ({ value: p.id, label: p.label })),
            ]}
          />

          <TaskDueDateFilter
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

export function applyTaskFilters(
  tasks: CommandTask[],
  filters: TaskFilterState
): CommandTask[] {
  const today = calendarToday();
  return tasks.filter((task) => {
    if (!matchesTaskMonthFilter(task, filters.month)) {
      return false;
    }
    if (!matchesDueDateFilter(task, filters.dueDate ?? 'all', today)) {
      return false;
    }
    if (filters.assignee !== 'all' && !task.assignees.includes(filters.assignee)) {
      return false;
    }
    if (!taskMatchesDepartmentFilter(task, filters.department)) {
      return false;
    }
    if (filters.status !== 'all' && task.status !== filters.status) {
      return false;
    }
    if (filters.priority !== 'all' && task.priority !== (filters.priority as TaskPriority)) {
      return false;
    }
    if (filters.source !== 'all') {
      if (filters.source === 'manual') {
        if (task.source) return false;
      } else if (task.source?.type !== filters.source) {
        return false;
      }
    }
    return true;
  });
}
