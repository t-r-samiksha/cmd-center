'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useTasks } from '@/lib/useTasks';
import { useMarketingTasks } from '@/lib/useMarketingTasks';
import { useTeamRoster } from '@/lib/useTeamRoster';
import { isMarketingTaskId, isFullMarketingCommandTask } from '@/lib/marketingTasks';
import type { CommandTask, CommandTaskInput } from '@/types/task';
import TaskKanbanBoard from '@/components/Tasks/TaskKanbanBoard';
import TaskFilters, {
  applyTaskFilters,
  type TaskFilterState,
} from '@/components/Tasks/TaskFilters';
import TaskDetailPanel from '@/components/Tasks/TaskDetailPanel';
import TaskCreateModal from '@/components/Tasks/TaskCreateModal';
import TaskComposeInput from '@/components/Tasks/TaskComposeInput';
import { TASKS_NEW_TASK_EVENT } from '@/components/Topbar/Topbar';
import { filterTasksBySearch } from '@/lib/taskSearch';
import { collapseTasksForListView } from '@/lib/taskListGrouping';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { useMomentumCelebration } from '@/components/Tasks/MomentumCelebration';
import { sumPointsForAssignee } from '@/lib/taskMomentumStats';
import { calendarToday } from '@/lib/taskDashboard';
import { useToast } from '@/components/Toast/ToastContext';
import styles from './TasksView.module.css';

export default function TasksView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, role } = useAuth();
  const { showToast } = useToast();
  const { celebrateStatusChange } = useMomentumCelebration();
  const userName = user?.displayName || user?.email || 'User';
  const userEmail = user?.email?.toLowerCase() || '';

  const { teamMembers, loading: rosterLoading } = useTeamRoster();
  const { displayMemberName } = useAvengersMode();
  const {
    marketingTasks,
    loading: marketingLoading,
    updateMarketingTask,
    moveMarketingTask,
    addMarketingComment,
  } = useMarketingTasks(teamMembers);

  const {
    tasks: manualTasks,
    statusColumns,
    loading: manualLoading,
    addTask,
    updateTask,
    moveTask,
    deleteTask,
    addComment,
  } = useTasks(userName);

  const allTasks = useMemo(
    () => [...marketingTasks, ...manualTasks],
    [marketingTasks, manualTasks]
  );

  const currentMonth = new Date().toISOString().slice(0, 7);
  const urlMonth = searchParams.get('month') || currentMonth;
  const [filters, setFilters] = useState<TaskFilterState>({
    month: urlMonth,
    assignee: 'all',
    department: 'all',
    status: 'all',
    priority: 'all',
    source: 'all',
    dueDate: 'all',
  });

  useEffect(() => {
    setFilters((f) => (f.month === urlMonth ? f : { ...f, month: urlMonth }));
  }, [urlMonth]);

  useEffect(() => {
    const openNewTask = () => {
      setCreateStatus('todo');
      setCreateOpen(true);
    };
    window.addEventListener(TASKS_NEW_TASK_EVENT, openNewTask);
    return () => window.removeEventListener(TASKS_NEW_TASK_EVENT, openNewTask);
  }, []);

  const [createOpen, setCreateOpen] = useState(false);
  const [createStatus, setCreateStatus] = useState('todo');

  const selectedTaskId = searchParams.get('task');
  const searchQuery = searchParams.get('q') || '';
  const selectedTask = useMemo(
    () => allTasks.find((t) => t.id === selectedTaskId) || null,
    [allTasks, selectedTaskId]
  );

  const filteredTasks = useMemo(() => {
    const byFilters = applyTaskFilters(allTasks, filters);
    return filterTasksBySearch(byFilters, searchQuery, teamMembers, (email) =>
      displayMemberName(email, teamMembers)
    );
  }, [allTasks, filters, searchQuery, teamMembers, displayMemberName]);

  const listItems = useMemo(() => {
    if (searchQuery.trim()) {
      return filteredTasks.map((task) => ({ kind: 'task' as const, task }));
    }
    return collapseTasksForListView(filteredTasks);
  }, [filteredTasks, searchQuery]);

  const openTask = useCallback(
    (id: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('task', id);
      router.push(`/tasks?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  const closeTask = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('task');
    const q = params.toString();
    router.push(q ? `/tasks?${q}` : '/tasks', { scroll: false });
  }, [router, searchParams]);

  const handleFilterChange = (patch: Partial<TaskFilterState>) => {
    setFilters((f) => ({ ...f, ...patch }));
  };

  const handleCreate = async (input: CommandTaskInput) => {
    const id = await addTask(
      { ...input, department: input.department || 'marketing', createdBy: userEmail },
      userName
    );
    if (id) showToast('Task created', 'success');
  };

  const handleQuickAdd = async (input: CommandTaskInput) => {
    await handleCreate(input);
  };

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
        sumPointsForAssignee(allTasks, userEmail, calendarToday()),
        { dueDate: task?.dueDate }
      );
    }
  };

  const handleMove = async (id: string, status: string) => {
    const task = allTasks.find((t) => t.id === id);
    const oldStatus = task?.status;
    if (isMarketingTaskId(id)) {
      await moveMarketingTask(id, status);
    } else {
      await moveTask(id, status, userName);
    }
    if (oldStatus && status !== oldStatus) {
      celebrateStatusChange(
        oldStatus,
        status,
        sumPointsForAssignee(allTasks, userEmail, calendarToday()),
        { dueDate: task?.dueDate }
      );
    }
  };

  const canDelete =
    selectedTask &&
    !selectedTask.source &&
    (role === 'admin' ||
      (selectedTask.createdBy != null && selectedTask.createdBy === userEmail));

  const loading = rosterLoading || marketingLoading || manualLoading;

  if (loading) {
    return (
      <div className={styles.page}>
        <p className={styles.loading}>Loading tasks…</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <TaskFilters
        filters={filters}
        onChange={handleFilterChange}
        onClear={() =>
          setFilters((f) => ({
            ...f,
            assignee: 'all',
            department: 'all',
            status: 'all',
            priority: 'all',
            source: 'all',
            dueDate: 'all',
          }))
        }
        teamMembers={teamMembers}
        statusColumns={statusColumns}
      />

      {searchQuery && filteredTasks.length === 0 && (
        <p className={styles.emptySearch}>
          No tasks match &ldquo;{searchQuery}&rdquo;. Try a different keyword or clear the search bar.
        </p>
      )}

      <div className={styles.boardWrap}>
        <TaskKanbanBoard
          columns={statusColumns}
          listItems={listItems}
          teamMembers={teamMembers}
          onTaskClick={(task) => openTask(task.id)}
          onMoveTask={handleMove}
          onAddInColumn={(status) => {
            setCreateStatus(status);
            setCreateOpen(true);
          }}
        />
      </div>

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

      <TaskComposeInput
        teamMembers={teamMembers}
        onAddTask={handleQuickAdd}
        createdBy={userEmail}
      />
    </div>
  );
}
