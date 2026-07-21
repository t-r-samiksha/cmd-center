'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { TeamMember } from '@/lib/teamMemberUtils';
import { findMemberByToken } from '@/lib/teamMemberUtils';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { getRoadmapStages } from '@/lib/eventStageProgress';
import { isMarketingTaskFinished } from '@/lib/eventTaskStats';
import {
  categoriesForStep,
  groupTasksByCategoryId,
  resolveCategoryOwner,
} from '@/lib/taskCategories';
import type { MarketingParent } from '@/lib/marketingTasks';
import styles from './EventRoadmapTab.module.css';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface EventRoadmapTabProps {
  eventName: string;
  stages: any[];
  initiativeTasks: any[];
  selectedEvent: any;
  teamMembers: TeamMember[];
  /** Parent's active stage — used to sync the create-task modal target. */
  selectedStageId: string | number;
  onSelectStage: (id: string | number) => void;
  onOpenTask: (taskId: string) => void;
  onUpdateTask: (taskId: string, updates: Record<string, unknown>) => void;
  onAddTask: () => void;
  governanceLocked: boolean;
}

const STATUS_OPTIONS = ['To do', 'In progress', 'In Review', 'Done', 'Skipped'] as const;

const STATUS_META: Record<string, { dot: string; label: string }> = {
  'to do': { dot: '#8B8A92', label: 'To do' },
  todo: { dot: '#8B8A92', label: 'To do' },
  'in progress': { dot: '#B8860B', label: 'In progress' },
  progress: { dot: '#B8860B', label: 'In progress' },
  'in review': { dot: '#6C5CE0', label: 'In Review' },
  review: { dot: '#6C5CE0', label: 'In Review' },
  done: { dot: '#2E7D32', label: 'Done' },
  completed: { dot: '#2E7D32', label: 'Done' },
  skipped: { dot: '#8B8A92', label: 'Skipped' },
};

function statusMeta(status?: string): { dot: string; label: string } {
  const s = (status || '').toLowerCase().trim();
  return STATUS_META[s] || { dot: '#8B8A92', label: status || 'To do' };
}

const PHASE_COLORS = ['#6C5CE0', '#1E71C8', '#C13584', '#0E8A62', '#B8860B', '#C24A24'];

function categoryTag(name: string): { bg: string; color: string } {
  const n = (name || '').toLowerCase();
  if (n.includes('luma')) return { bg: '#FCE4EE', color: '#C13584' };
  if (n.includes('host')) return { bg: '#FFF3E0', color: '#E65100' };
  if (n.includes('event')) return { bg: '#E3F0FE', color: '#1E71C8' };
  if (/\bwa\b/.test(n) || n.includes('whatsapp')) return { bg: '#E8F5E9', color: '#2E7D32' };
  return { bg: '#EDEDF1', color: '#65646E' };
}

/** Downward cubic-bezier path between two points. */
function vbezier(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const dy = Math.max(18, (b.y - a.y) / 2);
  return `M ${a.x} ${a.y} C ${a.x} ${a.y + dy}, ${b.x} ${b.y - dy}, ${b.x} ${b.y}`;
}

export default function EventRoadmapTab({
  stages,
  initiativeTasks,
  selectedEvent,
  teamMembers,
  onSelectStage,
  onOpenTask,
  onUpdateTask,
  onAddTask,
  governanceLocked,
}: EventRoadmapTabProps) {
  const { displayMemberName } = useAvengersMode();
  const [selectedPhaseId, setSelectedPhaseId] = useState<string | number | null>(null);
  const [openStatusTaskId, setOpenStatusTaskId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'single' | 'all'>('single');

  const roadmapStages = useMemo(() => getRoadmapStages(stages), [stages]);

  const innerRef = useRef<HTMLDivElement>(null);
  const phaseRowRef = useRef<HTMLDivElement>(null);
  const taskAreaRef = useRef<HTMLDivElement>(null);
  const phaseRefs = useRef<Record<string, HTMLElement | null>>({});
  const lastSerialized = useRef('');
  const [paths, setPaths] = useState<{ key: string; d: string; selected: boolean }[]>([]);

  const resolveAssignee = useCallback(
    (token?: string) => {
      const t = (token || '').trim();
      if (!t) return null;
      const member =
        findMemberByToken(t, teamMembers) ||
        teamMembers.find((x) => x.email.toLowerCase() === t.toLowerCase());
      const name = member ? displayMemberName(member.email, teamMembers) : t;
      return {
        name,
        initial: (name.trim()[0] || '?').toUpperCase(),
        av: member?.av as string | undefined,
        avBg: member?.avBg as string | undefined,
      };
    },
    [teamMembers, displayMemberName]
  );

  const stageStats = useCallback(
    (stageId: string | number) => {
      const tasks = (initiativeTasks || []).filter(
        (t: any) => String(t.stageId) === String(stageId)
      );
      const total = tasks.length;
      const done = tasks.filter((t: any) => isMarketingTaskFinished(t.status)).length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      return { total, done, pct };
    },
    [initiativeTasks]
  );

  const overall = useMemo(() => {
    let done = 0;
    let total = 0;
    for (const st of roadmapStages) {
      const s = stageStats(st.id);
      done += s.done;
      total += s.total;
    }
    return { done, total };
  }, [roadmapStages, stageStats]);

  // ---- SVG connector: selected phase card drops a curve DOWN to the task area ----
  const computeConnectors = useCallback(() => {
    const inner = innerRef.current;
    if (!inner) return;
    if (viewMode !== 'single' || selectedPhaseId == null) {
      if (lastSerialized.current !== '[]') {
        lastSerialized.current = '[]';
        setPaths([]);
      }
      return;
    }
    const node = phaseRefs.current[String(selectedPhaseId)];
    const taskEl = taskAreaRef.current;
    if (!node || !taskEl) return;
    const ir = inner.getBoundingClientRect();
    const nr = node.getBoundingClientRect();
    const tr = taskEl.getBoundingClientRect();
    const ax = nr.left + nr.width / 2 - ir.left;
    const ay = nr.bottom - ir.top;
    const by = tr.top - ir.top;
    const next = [{ key: 'sel', d: vbezier({ x: ax, y: ay }, { x: ax, y: by }), selected: true }];
    const serialized = JSON.stringify(next);
    if (serialized === lastSerialized.current) return;
    lastSerialized.current = serialized;
    setPaths(next);
  }, [viewMode, selectedPhaseId]);

  useLayoutEffect(() => {
    computeConnectors();
    // A second pass after layout/fonts settle keeps the curve aligned.
    const raf = requestAnimationFrame(computeConnectors);
    const t = window.setTimeout(computeConnectors, 120);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [computeConnectors, initiativeTasks]);

  useEffect(() => {
    const onChange = () => computeConnectors();
    window.addEventListener('resize', onChange);
    window.addEventListener('scroll', onChange, true);
    return () => {
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, true);
    };
  }, [computeConnectors]);

  // ---- Status dropdown close-on-outside ------------------------------------
  useEffect(() => {
    if (!openStatusTaskId) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest(`[data-status-menu]`)) setOpenStatusTaskId(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [openStatusTaskId]);

  const handleSelectPhase = (id: string | number) => {
    // From "all" mode a click always selects; in single mode it toggles.
    const next = viewMode === 'all' ? id : String(selectedPhaseId) === String(id) ? null : id;
    setViewMode('single');
    setSelectedPhaseId(next);
    if (next != null) onSelectStage(next);
  };

  const selectedStage = useMemo(
    () => roadmapStages.find((s: any) => String(s.id) === String(selectedPhaseId)) || null,
    [roadmapStages, selectedPhaseId]
  );

  // Group + sort a stage's tasks — reused for single-phase and all-tasks views.
  const buildGroups = useCallback(
    (stage: any) => {
      const stageTasks = (initiativeTasks || []).filter(
        (t: any) => String(t.stageId) === String(stage.id)
      );
      const rawStage = stages.find((s: any) => String(s.id) === String(stage.id));
      const categories = categoriesForStep(rawStage);
      return groupTasksByCategoryId(stageTasks, categories).map((group: any) => {
        const ownerToken =
          resolveCategoryOwner(group.categoryId, categories, selectedEvent as MarketingParent) ||
          group.owner ||
          '';
        const sortedTasks = [...group.tasks].sort(
          (a: any, b: any) =>
            Number(isMarketingTaskFinished(a.status)) - Number(isMarketingTaskFinished(b.status))
        );
        return { ...group, tasks: sortedTasks, ownerToken };
      });
    },
    [initiativeTasks, stages, selectedEvent]
  );

  const selectedGroups = useMemo(
    () => (selectedStage ? buildGroups(selectedStage) : []),
    [selectedStage, buildGroups]
  );

  const selectedStats = selectedStage ? stageStats(selectedStage.id) : { total: 0, done: 0, pct: 0 };

  const updateStatus = (taskId: string, status: string) => {
    setOpenStatusTaskId(null);
    if (governanceLocked) return;
    onUpdateTask(taskId, { status });
  };

  const renderTaskGroup = (group: any, keyId: string) => {
    const owner = resolveAssignee(group.ownerToken);
    return (
      <section key={keyId} className={styles.taskGroup}>
        <header className={styles.taskGroupHeader}>
          <span className={styles.taskGroupLabel}>{group.name}</span>
          {owner ? (
            <span className={styles.ownerChip}>
              <span
                className={styles.ownerAvatar}
                style={{
                  background: owner.avBg || 'var(--roadmap-purple-light)',
                  color: owner.av || 'var(--roadmap-purple)',
                }}
              >
                {owner.initial}
              </span>
              <span className={styles.ownerName}>{owner.name}</span>
            </span>
          ) : null}
        </header>

        <div className={styles.taskRows}>
          {group.tasks.map((task: any) => {
            const done = isMarketingTaskFinished(task.status);
            const tag = categoryTag(group.name);
            const assignee = resolveAssignee(
              task.owner || (Array.isArray(task.assignees) ? task.assignees[0] : '')
            );
            const meta = statusMeta(task.status);
            const menuOpen = openStatusTaskId === task.id;
            return (
              <div
                key={task.id}
                className={`${styles.taskCard} ${done ? styles.taskCardDone : ''}`}
              >
                <span
                  className={styles.categoryTag}
                  style={{ background: tag.bg, color: tag.color }}
                >
                  {group.name}
                </span>

                <button
                  type="button"
                  className={`${styles.taskTitle} ${done ? styles.taskTitleDone : ''}`}
                  onClick={() => onOpenTask(task.id)}
                  title={task.title || task.name || 'Untitled task'}
                >
                  {task.title || task.name || 'Untitled task'}
                </button>

                <button
                  type="button"
                  className={styles.assigneeAvatar}
                  style={{
                    background: assignee?.avBg || 'var(--roadmap-purple-light)',
                    color: assignee?.av || 'var(--roadmap-purple)',
                  }}
                  onClick={() => onOpenTask(task.id)}
                  title={assignee?.name || 'Unassigned'}
                >
                  {assignee?.initial || '?'}
                </button>

                <div className={styles.statusWrap} data-status-menu>
                  <button
                    type="button"
                    className={styles.statusBtn}
                    onClick={() => setOpenStatusTaskId(menuOpen ? null : task.id)}
                  >
                    <span className={styles.statusDot} style={{ background: meta.dot }} />
                    <span className={styles.statusLabel}>{meta.label}</span>
                    <span className={styles.statusCaret}>▾</span>
                  </button>
                  {menuOpen ? (
                    <div className={styles.statusMenu} role="listbox">
                      {STATUS_OPTIONS.map((opt) => {
                        const om = statusMeta(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            className={styles.statusOption}
                            onClick={() => updateStatus(task.id, opt)}
                          >
                            <span className={styles.statusDot} style={{ background: om.dot }} />
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  const renderPhaseNode = (stage: any, idx: number) => {
    const stats = stageStats(stage.id);
    const color = PHASE_COLORS[idx % PHASE_COLORS.length];
    const isSelected =
      viewMode === 'single' && String(selectedPhaseId) === String(stage.id);
    return (
      <button
        key={stage.id}
        type="button"
        ref={(el) => {
          phaseRefs.current[String(stage.id)] = el;
        }}
        className={`${styles.phaseNode} ${isSelected ? styles.phaseNodeSelected : ''}`}
        onClick={() => handleSelectPhase(stage.id)}
      >
        <span className={styles.phaseNodeIcon} style={{ background: `${color}26`, color }}>
          {stage.icon as React.ReactNode}
        </span>
        <span className={styles.phaseNodeTitle}>{stage.name}</span>
        <span className={styles.phaseNodeMeta}>
          {stats.done}/{stats.total} · {stats.pct}%
        </span>
        <span className={styles.phaseNodeTrack}>
          <span
            className={styles.phaseNodeFill}
            style={{ width: `${stats.pct}%`, background: color }}
          />
        </span>
      </button>
    );
  };

  return (
    <div className={styles.roadmap}>
      <div className={styles.canvas}>
        <div className={styles.canvasInner} ref={innerRef}>
          <svg className={styles.connectors} aria-hidden>
            {paths.map((p) => (
              <path
                key={p.key}
                d={p.d}
                className={p.selected ? styles.connectorSelected : styles.connector}
                fill="none"
              />
            ))}
          </svg>

          {/* ROW 1 — horizontal phase row + View all toggle */}
          <div className={styles.topBar}>
            <button
              type="button"
              className={`${styles.viewAllBtn} ${viewMode === 'all' ? styles.viewAllBtnActive : ''}`}
              onClick={() => setViewMode((m) => (m === 'all' ? 'single' : 'all'))}
            >
              {viewMode === 'all' ? '← Single phase' : 'View all tasks'}
            </button>
          </div>

          <div className={styles.phaseRow} ref={phaseRowRef} onScroll={() => computeConnectors()}>
            {roadmapStages.map((stage: any, idx: number) => renderPhaseNode(stage, idx))}
          </div>

          {/* ROW 2 — task area (fills remaining height) */}
          <div className={styles.taskArea} ref={taskAreaRef}>
            {viewMode === 'all' ? (
              <div className={styles.taskPanel}>
                <div className={styles.taskPanelHeader}>
                  <span className={styles.taskPanelTitle}>All tasks</span>
                  <span className={styles.taskPanelCount}>
                    {overall.done}/{overall.total} tasks complete
                  </span>
                </div>
                {roadmapStages.map((stage: any) => {
                  const groups = buildGroups(stage);
                  const stats = stageStats(stage.id);
                  return (
                    <div key={stage.id} className={styles.phaseSection}>
                      <header className={styles.phaseSectionHeader}>
                        <span className={styles.phaseSectionTitle}>{stage.name}</span>
                        <span className={styles.phaseSectionMeta}>
                          {stats.done}/{stats.total} · {stats.pct}%
                        </span>
                      </header>
                      {groups.length === 0 ? (
                        <p className={styles.emptyInline}>No tasks in this phase.</p>
                      ) : (
                        groups.map((group: any) =>
                          renderTaskGroup(group, `${stage.id}:${group.categoryId}`)
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            ) : selectedStage ? (
              <div className={styles.taskPanel}>
                <div className={styles.taskPanelHeader}>
                  <span className={styles.taskPanelTitle}>{selectedStage.name}</span>
                  <span className={styles.taskPanelCount}>
                    {selectedStats.done}/{selectedStats.total} tasks complete
                  </span>
                </div>

                {selectedGroups.length === 0 ? (
                  <div className={styles.emptyState}>
                    <p className={styles.emptyStateText}>No tasks in this phase yet</p>
                    <button
                      type="button"
                      className={styles.addTaskBtn}
                      onClick={onAddTask}
                      disabled={governanceLocked}
                    >
                      + Add Task
                    </button>
                  </div>
                ) : (
                  selectedGroups.map((group: any) => renderTaskGroup(group, group.categoryId))
                )}
              </div>
            ) : (
              <div className={styles.placeholder}>Select a phase above to see its tasks</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
