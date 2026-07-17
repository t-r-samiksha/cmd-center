'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useTasks } from '@/lib/useTasks';
import { useMarketingTasks } from '@/lib/useMarketingTasks';
import { useTeamRoster } from '@/lib/useTeamRoster';
import { isMarketingTaskId, isFullMarketingCommandTask } from '@/lib/marketingTasks';
import {
  calendarToday,
  isDueToday,
  isOverdue,
  isUpcoming,
  isUpcomingWithinDays,
  sortByPriorityThenDue,
} from '@/lib/taskDashboard';
import type { CommandTask, CommandTaskInput, TaskPriority } from '@/types/task';
import { PRIORITIES, STATUS_COLORS } from '@/types/task';
import TaskDashboardFilters, {
  type DashboardFilterState,
} from '@/components/Tasks/TaskDashboardFilters';
import TaskCard from '@/components/Tasks/TaskCard';
import TaskCategoryGroupCard from '@/components/Tasks/TaskCategoryGroupCard';
import TaskDailyProgress from '@/components/Tasks/TaskDailyProgress';
import OwnerInitiativesSection from '@/components/Tasks/OwnerInitiativesSection';
import TaskDetailPanel from '@/components/Tasks/TaskDetailPanel';
import TaskCreateModal from '@/components/Tasks/TaskCreateModal';
import { TASKS_NEW_TASK_EVENT } from '@/components/Topbar/Topbar';
import { applyTaskFilters } from '@/components/Tasks/TaskFilters';
import type { TaskFilterState } from '@/components/Tasks/TaskFilters';
import { useMomentumCelebration } from '@/components/Tasks/MomentumCelebration';
import { sumPointsForAssignee } from '@/lib/taskMomentumStats';
import { useToast } from '@/components/Toast/ToastContext';
import {
  collapseTasksForListView,
  listItemDueTask,
  type TaskListItem,
} from '@/lib/taskListGrouping';
import {
  isSameInitiativeFilter,
  matchesInitiativeFilter,
  type InitiativeFilter,
} from '@/lib/initiativeFilter';
import type { OwnerScopeItem } from '@/lib/ownerInitiativeScope';
import taskStyles from '@/components/Tasks/Tasks.module.css';
import styles from './TasksDashboardView.module.css';

const UPCOMING_WINDOW_DAYS = 4;

const DUE_SECTIONS = [
  { id: 'overdue', label: 'Pending (overdue)', accent: 'var(--red)' },
  { id: 'dueToday', label: 'Due today', accent: 'var(--amber)' },
  { id: 'upcoming', label: 'Upcoming', accent: 'var(--teal)' },
] as const;

function toTaskFilters(dashboard: DashboardFilterState): TaskFilterState {
  return {
    month: dashboard.month,
    assignee: dashboard.assignee,
    department: 'all',
    status: dashboard.status,
    priority: dashboard.priority,
    source: 'all',
    dueDate: dashboard.dueDate,
  };
}

function columnAccent(color: string): string {
  return STATUS_COLORS[color] || 'var(--purple)';
}

const PRIORITY_ACCENTS: Record<TaskPriority, string> = {
  urgent: 'var(--red)',
  high: 'var(--amber)',
  medium: 'var(--blue)',
  low: 'var(--text3)',
};

function countByStatus(
  tasks: CommandTask[],
  statusIds: string[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of statusIds) {
    counts[id] = 0;
  }
  for (const task of tasks) {
    if (counts[task.status] !== undefined) {
      counts[task.status] += 1;
    }
  }
  return counts;
}

function countByPriority(tasks: CommandTask[]): Record<TaskPriority, number> {
  const counts: Record<TaskPriority, number> = {
    urgent: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const task of tasks) {
    if (counts[task.priority] !== undefined) {
      counts[task.priority] += 1;
    }
  }
  return counts;
}

export default function TasksDashboardView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, role } = useAuth();
  const { showToast } = useToast();
  const { celebrateStatusChange } = useMomentumCelebration();
  const userName = user?.displayName || user?.email || 'User';
  const userEmail = user?.email?.toLowerCase() || '';
  const today = calendarToday();

  const currentMonth = new Date().toISOString().slice(0, 7);
  const urlMonth = searchParams.get('month') || currentMonth;

  const { teamMembers, loading: rosterLoading } = useTeamRoster();
  const {
    marketingTasks,
    loading: marketingLoading,
    updateMarketingTask,
    addMarketingComment,
  } = useMarketingTasks(teamMembers);
  const {
    tasks: manualTasks,
    statusColumns,
    loading: manualLoading,
    addTask,
    updateTask,
    deleteTask,
    addComment,
  } = useTasks(userName);

  const [createOpen, setCreateOpen] = useState(false);
  const [createStatus, setCreateStatus] = useState('todo');

  useEffect(() => {
    const openNewTask = () => {
      setCreateStatus('todo');
      setCreateOpen(true);
    };
    window.addEventListener(TASKS_NEW_TASK_EVENT, openNewTask);
    return () => window.removeEventListener(TASKS_NEW_TASK_EVENT, openNewTask);
  }, []);

  const allTasks = useMemo(
    () => [...marketingTasks, ...manualTasks],
    [marketingTasks, manualTasks]
  );

  const assigneeTouched = useRef(false);
  const [upcomingShowAll, setUpcomingShowAll] = useState(false);
  const [initiativeFilter, setInitiativeFilter] =
    useState<InitiativeFilter | null>(null);

  const [filters, setFilters] = useState(() => ({
    assignee: userEmail || 'all',
    status: 'all',
    priority: 'all',
    dueDate: 'all' as DashboardFilterState['dueDate'],
  }));

  useEffect(() => {
    if (!userEmail || assigneeTouched.current) return;
    setFilters((f) => (f.assignee === userEmail ? f : { ...f, assignee: userEmail }));
  }, [userEmail]);

  const dashboardFilters = useMemo(
    (): DashboardFilterState => ({
      month: urlMonth,
      ...filters,
    }),
    [urlMonth, filters]
  );

  const ownershipViewEmail = useMemo(() => {
    if (filters.assignee && filters.assignee !== 'all') {
      return filters.assignee.toLowerCase();
    }
    return userEmail;
  }, [filters.assignee, userEmail]);

  const filteredTasks = useMemo(() => {
    const filterState = initiativeFilter
      ? { ...dashboardFilters, assignee: 'all' as const }
      : dashboardFilters;
    let tasks = applyTaskFilters(allTasks, toTaskFilters(filterState));
    if (initiativeFilter) {
      tasks = tasks.filter((task) =>
        matchesInitiativeFilter(task, initiativeFilter)
      );
    }
    return tasks;
  }, [allTasks, dashboardFilters, initiativeFilter]);

  const listItems = useMemo(
    () => collapseTasksForListView(filteredTasks),
    [filteredTasks]
  );

  const statusIds = useMemo(() => statusColumns.map((c) => c.id), [statusColumns]);

  const statusCounts = useMemo(
    () => countByStatus(filteredTasks, statusIds),
    [filteredTasks, statusIds]
  );

  const priorityCounts = useMemo(
    () => countByPriority(filteredTasks),
    [filteredTasks]
  );

  const taskStats = useMemo(
    () => ({
      total: filteredTasks.length,
      statusPills: statusColumns.map((col) => ({
        id: col.id,
        label: col.label,
        count: statusCounts[col.id] ?? 0,
        accent: columnAccent(col.color),
      })),
      priorityPills: PRIORITIES.map((p) => ({
        id: p.id,
        label: p.label,
        count: priorityCounts[p.id] ?? 0,
        accent: PRIORITY_ACCENTS[p.id],
      })),
    }),
    [filteredTasks.length, statusColumns, statusCounts, priorityCounts]
  );

  const tasksByDueSection = useMemo(() => {
    const overdue: TaskListItem[] = [];
    const dueToday: TaskListItem[] = [];
    const upcoming: TaskListItem[] = [];

    for (const item of listItems) {
      const task = listItemDueTask(item);
      if (isOverdue(task, today)) {
        overdue.push(item);
      } else if (isDueToday(task, today)) {
        dueToday.push(item);
      } else if (
        upcomingShowAll
          ? isUpcoming(task, today)
          : isUpcomingWithinDays(task, today, UPCOMING_WINDOW_DAYS)
      ) {
        upcoming.push(item);
      }
    }

    const sortItems = (items: TaskListItem[]) =>
      [...items].sort((a, b) => {
        const ta = listItemDueTask(a);
        const tb = listItemDueTask(b);
        const ordered = sortByPriorityThenDue([ta, tb]);
        return ordered[0].id === ta.id ? -1 : 1;
      });

    return {
      overdue: sortItems(overdue),
      dueToday: sortItems(dueToday),
      upcoming: sortItems(upcoming),
    };
  }, [listItems, today, upcomingShowAll]);

  const selectedTaskId = searchParams.get('task');
  const selectedTask = useMemo(
    () => allTasks.find((t) => t.id === selectedTaskId) || null,
    [allTasks, selectedTaskId]
  );

  const handleToggleInitiativeFilter = useCallback((item: OwnerScopeItem) => {
    setInitiativeFilter((current) =>
      isSameInitiativeFilter(current, item.initiativeKind, item.parentId)
        ? null
        : {
            type: item.initiativeKind,
            parentId: item.parentId,
            label: item.parentName,
          }
    );
  }, []);

  const openTask = useCallback(
    (id: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('task', id);
      router.replace(`/tasks/dashboard?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const closeTask = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('task');
    const q = params.toString();
    router.replace(q ? `/tasks/dashboard?${q}` : '/tasks/dashboard', { scroll: false });
  }, [router, searchParams]);

  const handleUpdate = async (id: string, patch: Partial<CommandTask>) => {
    const task = allTasks.find((t) => t.id === id);
    const oldStatus = task?.status;
    if (isMarketingTaskId(id)) {
      await updateMarketingTask(id, patch, userName);
    } else {
      await updateTask(id, patch, userName);
    }
    if (patch.status && oldStatus && patch.status !== oldStatus) {
      celebrateStatusChange(
        oldStatus,
        patch.status,
        sumPointsForAssignee(allTasks, userEmail, today),
        { dueDate: task?.dueDate }
      );
    }
  };

  const handleCreate = async (input: CommandTaskInput) => {
    const id = await addTask(
      { ...input, department: input.department || 'marketing', createdBy: userEmail },
      userName
    );
    if (id) showToast('Task created', 'success');
  };

  const canDelete =
    selectedTask &&
    !selectedTask.source &&
    (role === 'admin' ||
      (selectedTask.createdBy != null && selectedTask.createdBy === userEmail));

  const defaultFilters = useMemo(
    () => ({
      assignee: userEmail || 'all',
      status: 'all',
      priority: 'all',
      dueDate: 'all' as DashboardFilterState['dueDate'],
    }),
    [userEmail]
  );

  const loading = rosterLoading || marketingLoading || manualLoading;

  if (loading) {
    return (
      <div className={styles.page}>
        <p className={styles.loading}>Loading tasks…</p>
      </div>
    );
  }

  const sectionTasks: Record<string, TaskListItem[]> = {
    overdue: tasksByDueSection.overdue,
    dueToday: tasksByDueSection.dueToday,
    upcoming: tasksByDueSection.upcoming,
  };

  const hasDueSectionTasks = DUE_SECTIONS.some((s) => sectionTasks[s.id].length > 0);

  return (
    <div className={styles.page}>
      <TaskDashboardFilters
        filters={dashboardFilters}
        defaultAssignee={userEmail || 'all'}
        onChange={(patch) => {
          if (patch.assignee !== undefined) {
            assigneeTouched.current = true;
            setInitiativeFilter(null);
          }
          setFilters((f) => ({ ...f, ...patch }));
        }}
        onClear={() => {
          assigneeTouched.current = false;
          setFilters(defaultFilters);
          setInitiativeFilter(null);
        }}
        onAddTask={() => {
          setCreateStatus('todo');
          setCreateOpen(true);
        }}
        teamMembers={teamMembers}
        statusColumns={statusColumns}
      />

      <TaskDailyProgress
        allTasks={allTasks}
        userEmail={userEmail}
        userDisplayName={userName}
        teamMembers={teamMembers}
        onTaskClick={openTask}
        onSelectMember={(email) => {
          assigneeTouched.current = true;
          setInitiativeFilter(null);
          setFilters((f) => ({ ...f, assignee: email }));
        }}
        taskStats={taskStats}
      />

      <OwnerInitiativesSection
        viewAsEmail={ownershipViewEmail}
        loggedInEmail={userEmail}
        month={urlMonth}
        teamMembers={teamMembers}
        onTaskClick={openTask}
        selectedInitiativeFilter={initiativeFilter}
        onToggleInitiativeFilter={handleToggleInitiativeFilter}
      />

      {initiativeFilter ? (
        <div className={styles.initiativeFilterBanner}>
          <span>
            Showing all tasks for <strong>{initiativeFilter.label}</strong>{' '}
            (every assignee)
          </span>
          <button
            type="button"
            className={styles.initiativeFilterClear}
            onClick={() => setInitiativeFilter(null)}
          >
            Clear
          </button>
        </div>
      ) : null}

      {hasDueSectionTasks ? (
      <div className={styles.sections}>
          {DUE_SECTIONS.map((section) => {
            const tasks = sectionTasks[section.id];
            const sectionTitle =
              section.id === 'upcoming'
                ? upcomingShowAll
                  ? 'Upcoming (all)'
                  : `Upcoming (next ${UPCOMING_WINDOW_DAYS} days)`
                : section.label;
            return (
              <section
                key={section.id}
                className={`${taskStyles.column} ${styles.dueColumn}`}
              >
                <header
                  className={taskStyles.colHeader}
                  style={{
                    ['--col-accent' as string]: section.accent,
                    borderTopColor: section.accent,
                  }}
                >
                  <span className={taskStyles.colDot} style={{ background: section.accent }} />
                  <span className={taskStyles.colLabel}>{sectionTitle}</span>
                  {section.id === 'upcoming' ? (
                    <button
                      type="button"
                      className={styles.upcomingToggle}
                      onClick={() => setUpcomingShowAll((showAll) => !showAll)}
                    >
                      {upcomingShowAll ? `Next ${UPCOMING_WINDOW_DAYS} days` : 'Show all'}
                    </button>
                  ) : null}
                  <span className={taskStyles.colCount}>{tasks.length}</span>
                </header>
                <div className={taskStyles.colBody}>
                  {tasks.length === 0 ? (
                    <div className={taskStyles.colEmpty}>No tasks</div>
                  ) : (
                    tasks.map((item) =>
                      item.kind === 'category-group' ? (
                        <TaskCategoryGroupCard
                          key={item.group.id}
                          group={item.group}
                          teamMembers={teamMembers}
                          onTaskClick={(task) => openTask(task.id)}
                        />
                      ) : (
                        <TaskCard
                          key={item.task.id}
                          task={item.task}
                          teamMembers={teamMembers}
                          draggable={false}
                          onClick={() => openTask(item.task.id)}
                        />
                      )
                    )
                  )}
                </div>
              </section>
            );
          })}
      </div>
      ) : null}

      <TaskDetailPanel
        key={selectedTask?.id || 'none'}
        task={selectedTask}
        statusColumns={statusColumns}
        teamMembers={teamMembers}
        currentUserName={userName}
        canDelete={Boolean(canDelete)}
        onClose={closeTask}
        onUpdate={async (id, patch) => {
          try {
            await handleUpdate(id, patch);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Update failed', 'error');
          }
        }}
        onDelete={async (id) => {
          try {
            await deleteTask(id);
            closeTask();
            showToast('Task deleted', 'success');
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
          }
        }}
        onAddComment={async (taskId, text) => {
          if (isMarketingTaskId(taskId)) {
            const task = allTasks.find((t) => t.id === taskId);
            if (!task || !isFullMarketingCommandTask(task)) {
              showToast('Comments live on the source event page', 'info');
              return;
            }
            await addMarketingComment(taskId, text, userName);
            return;
          }
          await addComment(taskId, text, userName);
        }}
      />

      <TaskCreateModal
        key={`${createOpen}-${createStatus}`}
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreate}
        teamMembers={teamMembers}
        defaultStatus={createStatus}
        createdBy={userEmail}
      />
    </div>
  );
}
