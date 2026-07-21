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
import { countVisibleEventTasks, isMarketingTaskFinished } from '@/lib/eventTaskStats';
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
  if (n.includes('event') || n.includes('host')) return { bg: '#E3F0FE', color: '#1E71C8' };
  if (/\bwa\b/.test(n) || n.includes('whatsapp')) return { bg: '#E8F5E9', color: '#2E7D32' };
  return { bg: '#EDEDF1', color: '#65646E' };
}

function bezier(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const dx = Math.max(40, (b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
}

export default function EventRoadmapTab({
  eventName,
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
  const rootRef = useRef<HTMLDivElement>(null);
  const taskColRef = useRef<HTMLDivElement>(null);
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

  const overall = useMemo(
    () => countVisibleEventTasks(initiativeTasks, stages),
    [initiativeTasks, stages]
  );

  // ---- SVG connectors -------------------------------------------------------
  const computeConnectors = useCallback(() => {
    const inner = innerRef.current;
    const root = rootRef.current;
    if (!inner || !root) return;
    const ir = inner.getBoundingClientRect();
    const rel = (el: HTMLElement, side: 'left' | 'right') => {
      const r = el.getBoundingClientRect();
      return {
        x: (side === 'right' ? r.right : r.left) - ir.left,
        y: r.top + r.height / 2 - ir.top,
      };
    };
    const rootPt = rel(root, 'right');
    const next: { key: string; d: string; selected: boolean }[] = [];
    for (const st of roadmapStages) {
      const el = phaseRefs.current[String(st.id)];
      if (!el) continue;
      next.push({
        key: `root-${st.id}`,
        d: bezier(rootPt, rel(el, 'left')),
        selected: viewMode === 'all' || String(st.id) === String(selectedPhaseId),
      });
    }
    if (viewMode === 'single' && selectedPhaseId != null) {
      const selEl = phaseRefs.current[String(selectedPhaseId)];
      const taskEl = taskColRef.current;
      if (selEl && taskEl) {
        next.push({
          key: 'phase-task',
          d: bezier(rel(selEl, 'right'), rel(taskEl, 'left')),
          selected: true,
        });
      }
    }
    const serialized = JSON.stringify(next);
    if (serialized === lastSerialized.current) return;
    lastSerialized.current = serialized;
    setPaths(next);
  }, [roadmapStages, selectedPhaseId, viewMode]);

  useLayoutEffect(() => {
    computeConnectors();
    // A second pass after layout/fonts settle keeps the curves aligned.
    const raf = requestAnimationFrame(computeConnectors);
    const t = window.setTimeout(computeConnectors, 120);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [computeConnectors, initiativeTasks]);

  useEffect(() => {
    const onResize = () => computeConnectors();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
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

  // Group + sort a stage's tasks — reused for both single-phase and all-tasks views.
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
                className={`${styles.taskRow} ${done ? styles.taskRowDone : ''}`}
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

  // Compact single-line row for the side-by-side "all tasks" board columns.
  const renderBoardRow = (task: any, categoryName: string, keyId: string) => {
    const done = isMarketingTaskFinished(task.status);
    const tag = categoryTag(categoryName);
    const assignee = resolveAssignee(
      task.owner || (Array.isArray(task.assignees) ? task.assignees[0] : '')
    );
    const meta = statusMeta(task.status);
    const menuOpen = openStatusTaskId === task.id;
    return (
      <div key={keyId} className={`${styles.bRow} ${done ? styles.bRowDone : ''}`}>
        <span
          className={styles.bTag}
          style={{ background: tag.bg, color: tag.color }}
          title={categoryName}
        >
          {categoryName}
        </span>
        <button
          type="button"
          className={`${styles.bTitle} ${done ? styles.bTitleDone : ''}`}
          onClick={() => onOpenTask(task.id)}
          title={task.title || task.name || 'Untitled task'}
        >
          {task.title || task.name || 'Untitled task'}
        </button>
        <button
          type="button"
          className={styles.bAvatar}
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
            className={styles.bStatus}
            onClick={() => setOpenStatusTaskId(menuOpen ? null : task.id)}
            title={`Status: ${meta.label}`}
            aria-label={`Status: ${meta.label}`}
          >
            <span className={styles.statusDot} style={{ background: meta.dot }} />
            <span className={styles.bStatusCaret}>▾</span>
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
  };

  return (
    <div className={styles.roadmap}>
      <header className={styles.topbar}>
        <div>
          <h2 className={styles.topbarTitle}>Event Roadmap</h2>
          <p className={styles.topbarSub}>
            {overall.finished} of {overall.total} tasks complete
          </p>
        </div>
      </header>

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

          {/* Column 1 — Root node */}
          <div className={styles.col1}>
            <div className={styles.rootNode} ref={rootRef}>
              <span className={styles.rootEr}>ER</span>
              <span className={styles.rootCount}>
                {overall.finished}/{overall.total}
              </span>
            </div>
            <div className={styles.rootLabel}>
              <span className={styles.rootName} title={eventName}>
                {eventName || 'Untitled event'}
              </span>
              <span className={styles.rootMeta}>{overall.total} tasks total</span>
            </div>
          </div>

          {/* Column 2 — Phase nodes */}
          <div className={styles.col2}>
            <button
              type="button"
              className={`${styles.viewAllBtn} ${viewMode === 'all' ? styles.viewAllBtnActive : ''}`}
              onClick={() => setViewMode((m) => (m === 'all' ? 'single' : 'all'))}
            >
              {viewMode === 'all' ? '← Back to single phase' : 'View all tasks'}
            </button>
            {roadmapStages.map((stage: any, idx: number) => {
              const stats = stageStats(stage.id);
              const color = PHASE_COLORS[idx % PHASE_COLORS.length];
              const isSelected =
                viewMode === 'all' || String(selectedPhaseId) === String(stage.id);
              return (
                <button
                  key={stage.id}
                  type="button"
                  ref={(el) => {
                    phaseRefs.current[String(stage.id)] = el;
                  }}
                  className={`${styles.phaseCard} ${isSelected ? styles.phaseCardSelected : ''}`}
                  onClick={() => handleSelectPhase(stage.id)}
                >
                  <span
                    className={styles.phaseIcon}
                    style={{ background: `${color}1A`, color }}
                  >
                    {stage.icon as React.ReactNode}
                  </span>
                  <span className={styles.phaseBody}>
                    <span className={styles.phaseTitle}>{stage.name}</span>
                    <span className={styles.phaseMeta}>
                      {stats.done}/{stats.total} tasks · {stats.pct}%
                    </span>
                    <span className={styles.phaseTrack}>
                      <span
                        className={styles.phaseFill}
                        style={{ width: `${stats.pct}%`, background: color }}
                      />
                    </span>
                  </span>
                  <span className={`${styles.phaseArrow} ${isSelected ? styles.phaseArrowOpen : ''}`}>
                    ▶
                  </span>
                </button>
              );
            })}
          </div>

          {/* Column 3 — Task list */}
          <div className={styles.col3} ref={taskColRef}>
            {viewMode === 'all' ? (
              <div className={styles.board}>
                {roadmapStages.map((stage: any, idx: number) => {
                  const stats = stageStats(stage.id);
                  const color = PHASE_COLORS[idx % PHASE_COLORS.length];
                  const rows = buildGroups(stage).flatMap((group: any) =>
                    group.tasks.map((task: any) => ({ task, categoryName: group.name }))
                  );
                  return (
                    <div key={stage.id} className={styles.boardCol}>
                      <header className={styles.boardColHeader} style={{ borderTopColor: color }}>
                        <span
                          className={styles.boardColIcon}
                          style={{ background: `${color}1A`, color }}
                        >
                          {stage.icon as React.ReactNode}
                        </span>
                        <span className={styles.boardColTitle} title={stage.name}>
                          {stage.name}
                        </span>
                        <span className={styles.boardColCount}>
                          {stats.done}/{stats.total}
                        </span>
                      </header>
                      <div className={styles.boardColBody}>
                        {rows.length === 0 ? (
                          <p className={styles.emptyTasks}>No tasks.</p>
                        ) : (
                          rows.map((r: any) =>
                            renderBoardRow(r.task, r.categoryName, r.task.id)
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : selectedStage ? (
              <div className={styles.taskPanel}>
                <div className={styles.taskPanelHeader}>
                  <span className={styles.taskPanelTitle}>{selectedStage.name}</span>
                  <div className={styles.taskPanelHeaderRight}>
                    <span className={styles.taskPanelCount}>
                      {selectedStats.done}/{selectedStats.total} tasks complete
                    </span>
                    <button
                      type="button"
                      className={styles.addTaskBtn}
                      onClick={onAddTask}
                      disabled={governanceLocked}
                    >
                      + Add
                    </button>
                  </div>
                </div>

                {selectedGroups.length === 0 ? (
                  <p className={styles.emptyTasks}>No tasks in this phase yet.</p>
                ) : (
                  selectedGroups.map((group: any) => renderTaskGroup(group, group.categoryId))
                )}
              </div>
            ) : (
              <div className={styles.placeholder}>Click a phase to see its tasks</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
