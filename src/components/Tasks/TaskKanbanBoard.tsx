'use client';

import React from 'react';
import type { CollisionDetection } from '@dnd-kit/core';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { CommandTask, StatusColumn } from '@/types/task';
import { STATUS_COLORS } from '@/types/task';
import { sortTasksForKanbanColumn } from '@/lib/taskDashboard';
import {
  kanbanItemsForColumn,
  listItemDueTask,
  type TaskListItem,
} from '@/lib/taskListGrouping';
import type { TeamMember } from '@/lib/useTeamRoster';
import TaskCard from './TaskCard';
import TaskCategoryGroupCard from './TaskCategoryGroupCard';
import styles from './Tasks.module.css';

const taskCollision: CollisionDetection = (args) => {
  const byPointer = pointerWithin(args);
  const colPointer = byPointer.find((c) => String(c.id).startsWith('col-'));
  if (colPointer) return [colPointer];
  const byRect = rectIntersection(args);
  const colRect = byRect.find((c) => String(c.id).startsWith('col-'));
  if (colRect) return [colRect];
  if (byPointer.length) return byPointer;
  return byRect;
};

function columnAccent(color: string): string {
  return STATUS_COLORS[color] || 'var(--purple)';
}

function KanbanColumn({
  column,
  items,
  teamMembers,
  onTaskClick,
  onAddInColumn,
}: {
  column: StatusColumn;
  items: TaskListItem[];
  teamMembers: TeamMember[];
  onTaskClick: (task: CommandTask) => void;
  onAddInColumn: (status: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col-${column.id}` });
  const accent = columnAccent(column.color);

  const sortedItems = [...items].sort((a, b) => {
    const ta = listItemDueTask(a);
    const tb = listItemDueTask(b);
    const ordered = sortTasksForKanbanColumn([ta, tb], column.id);
    return ordered[0].id === ta.id ? -1 : 1;
  });

  return (
    <div className={styles.column}>
      <div
        className={styles.colHeader}
        style={{ ['--col-accent' as string]: accent, borderTopColor: accent }}
      >
        <span className={styles.colDot} style={{ background: accent }} />
        <span className={styles.colLabel}>{column.label}</span>
        <div className={styles.colHeaderActions}>
          <span className={styles.colCount}>{items.length}</span>
          <button
            type="button"
            className={styles.colAddBtn}
            onClick={() => onAddInColumn(column.id)}
            aria-label={`Add task to ${column.label}`}
            title={`Add task to ${column.label}`}
          >
            +
          </button>
        </div>
      </div>
      <div
        ref={setNodeRef}
        className={`${styles.colBody} ${isOver ? styles.colOver : ''}`}
      >
        {sortedItems.map((item) =>
          item.kind === 'category-group' ? (
            <TaskCategoryGroupCard
              key={item.group.id}
              group={item.group}
              teamMembers={teamMembers}
              onTaskClick={onTaskClick}
              nestedDraggable
            />
          ) : (
            <TaskCard
              key={item.task.id}
              task={item.task}
              teamMembers={teamMembers}
              onClick={() => onTaskClick(item.task)}
            />
          )
        )}
        {sortedItems.length === 0 && (
          <div className={styles.colEmpty}>Drop tasks here</div>
        )}
        <button
          type="button"
          className={styles.addColBtn}
          onClick={() => onAddInColumn(column.id)}
        >
          + Add task
        </button>
      </div>
    </div>
  );
}

interface TaskKanbanBoardProps {
  columns: StatusColumn[];
  listItems: TaskListItem[];
  teamMembers: TeamMember[];
  onTaskClick: (task: CommandTask) => void;
  onMoveTask: (taskId: string, status: string) => void;
  onAddInColumn: (status: string) => void;
}

export default function TaskKanbanBoard({
  columns,
  listItems,
  teamMembers,
  onTaskClick,
  onMoveTask,
  onAddInColumn,
}: TaskKanbanBoardProps) {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const draggableTasks = listItems
    .filter((item): item is { kind: 'task'; task: CommandTask } => item.kind === 'task')
    .map((item) => item.task);
  const activeTask = activeId ? draggableTasks.find((t) => t.id === activeId) : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;

    const overId = String(over.id);
    if (!overId.startsWith('col-')) return;

    const newStatus = overId.slice('col-'.length);
    const taskId = String(active.id);
    const task = draggableTasks.find((t) => t.id === taskId);
    if (task && task.status !== newStatus) {
      onMoveTask(taskId, newStatus);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={taskCollision}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className={styles.kanbanBoard}>
        <div className={styles.kanbanRow}>
          {columns.map((col) => (
            <KanbanColumn
              key={col.id}
              column={col}
              items={kanbanItemsForColumn(listItems, col.id)}
              teamMembers={teamMembers}
              onTaskClick={onTaskClick}
              onAddInColumn={onAddInColumn}
            />
          ))}
        </div>
        <DragOverlay>
        {activeTask ? (
          <TaskCard
            task={activeTask}
            teamMembers={teamMembers}
            onClick={() => {}}
            isOverlay
          />
        ) : null}
        </DragOverlay>
      </div>
    </DndContext>
  );
}
