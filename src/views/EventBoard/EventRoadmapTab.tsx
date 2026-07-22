'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  /** Parent's active stage — kept for API compatibility. */
  selectedStageId: string | number;
  onSelectStage: (id: string | number) => void;
  onOpenTask: (taskId: string) => void;
  onUpdateTask: (taskId: string, updates: Record<string, unknown>) => void;
  onAddTask: () => void;
  governanceLocked: boolean;
}

const STATUS_OPTIONS = ['To do', 'In progress', 'In Review', 'Done', 'Skipped'] as const;

/** Phase color by (normalized) stage name, with an index-based fallback. */
const PHASE_COLOR_BY_NAME: Record<string, string> = {
  'planning & setup': '#6C5CE0',
  'initial promotions': '#38a565',
  'final reminders': '#9b59b6',
  'during event': '#e0536a',
  'post-event': '#e0a13f',
  'post marketing': '#3f8fe0',
};
const PHASE_COLORS = ['#6C5CE0', '#38a565', '#9b59b6', '#e0536a', '#e0a13f', '#3f8fe0'];

// Status → dot color (State-2 palette from the spec).
const STATUS_COLORS: Record<string, string> = {
  todo: '#C0C0C0',
  progress: '#3f8fe0',
  review: '#e0a13f',
  done: '#38a565',
  skipped: '#e0536a',
};
const CONNECTOR_NEUTRAL = '#C8C4B8';

// Mindmap geometry
const RADIUS_X = 200;
const SPACING_Y = 110;

type PhaseSide = 'left' | 'right';

interface Connector {
  id: string;
  d: string;
  color: string;
  width: number;
}

function taskTitleOf(task: any): string {
  return (task?.title || task?.name || 'Untitled task') as string;
}

function statusKey(status?: string): keyof typeof STATUS_COLORS {
  const s = (status || '').toLowerCase().trim();
  if (s === 'done' || s === 'completed') return 'done';
  if (s === 'in progress' || s === 'progress') return 'progress';
  if (s === 'in review' || s === 'review') return 'review';
  if (s === 'skipped') return 'skipped';
  return 'todo';
}

function statusColor(status?: string): string {
  return STATUS_COLORS[statusKey(status)];
}

function statusLabel(status?: string): string {
  switch (statusKey(status)) {
    case 'done':
      return 'Done';
    case 'progress':
      return 'In progress';
    case 'review':
      return 'In Review';
    case 'skipped':
      return 'Skipped';
    default:
      return 'To do';
  }
}

function phaseColorFor(name: string, index: number): string {
  return PHASE_COLOR_BY_NAME[(name || '').toLowerCase().trim()] || PHASE_COLORS[index % PHASE_COLORS.length];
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

  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [viewAll, setViewAll] = useState(false);
  const [openStatusMenu, setOpenStatusMenu] = useState<string | null>(null);
  const [mm, setMm] = useState({ w: 0, h: 0 });
  const [connectors, setConnectors] = useState<Connector[]>([]);

  const mindmapRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const roadmapStages = useMemo(() => getRoadmapStages(stages), [stages]);

  // ---- Per-phase data (original stage order) ----
  const phases = useMemo(() => {
    const sideCount: Record<PhaseSide, number> = { left: 0, right: 0 };
    return roadmapStages.map((stage: any, i: number) => {
      const name = String(stage.name || 'Unnamed');
      const color = phaseColorFor(name, i);
      const side: PhaseSide = i % 2 === 0 ? 'left' : 'right';
      const sideIndex = sideCount[side]++;
      const tasks = (initiativeTasks || []).filter(
        (t: any) => String(t.stageId) === String(stage.id)
      );
      const done = tasks.filter((t: any) => isMarketingTaskFinished(t.status)).length;
      const total = tasks.length;
      return {
        id: String(stage.id),
        name,
        color,
        side,
        sideIndex,
        done,
        total,
        pct: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });
  }, [roadmapStages, initiativeTasks]);

  const overall = useMemo(
    () => phases.reduce((a, p) => ({ done: a.done + p.done, total: a.total + p.total }), { done: 0, total: 0 }),
    [phases]
  );
  const overallPct = overall.total > 0 ? Math.round((overall.done / overall.total) * 100) : 0;

  // ---- Node positions (cx at 42%, cy at 50%, ±spacing per side) ----
  const positioned = useMemo(() => {
    const cx = mm.w * 0.42;
    const cy = mm.h * 0.5;
    return phases.map((p) => ({
      ...p,
      x: cx + (p.side === 'left' ? -RADIUS_X : RADIUS_X),
      y: cy + (p.sideIndex - 1) * SPACING_Y,
    }));
  }, [phases, mm]);

  const centerPos = useMemo(() => ({ x: mm.w * 0.42, y: mm.h * 0.5 }), [mm]);

  // ---- Assignee / category-owner resolution ----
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
        av: member?.av,
        avBg: member?.avBg,
      };
    },
    [teamMembers, displayMemberName]
  );

  const buildGroups = useCallback(
    (stageId: string) => {
      const rawStage = stages.find((s: any) => String(s.id) === String(stageId));
      const categories = categoriesForStep(rawStage);
      const stageTasks = (initiativeTasks || []).filter(
        (t: any) => String(t.stageId) === String(stageId)
      );
      return groupTasksByCategoryId(stageTasks, categories).map((g) => ({
        ...g,
        ownerToken:
          resolveCategoryOwner(g.categoryId, categories, selectedEvent as MarketingParent) ||
          g.owner ||
          '',
      }));
    },
    [stages, initiativeTasks, selectedEvent]
  );

  // ---- Measure the mindmap area (recomputes when the panel splits it) ----
  useLayoutEffect(() => {
    const el = mindmapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setMm((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- Draw connectors from measured DOM rects (runs after every render + resize) ----
  const drawConnectors = useCallback(() => {
    const host = mindmapRef.current;
    const center = centerRef.current;
    if (!host || !center) return;
    const hostRect = host.getBoundingClientRect();
    const cRect = center.getBoundingClientRect();
    const next: Connector[] = [];
    for (const p of positioned) {
      const node = nodeRefs.current.get(p.id);
      if (!node) continue;
      const nRect = node.getBoundingClientRect();
      const isLeft = p.side === 'left';
      const x1 = isLeft
        ? cRect.left - hostRect.left - 20
        : cRect.right - hostRect.left + 20;
      const y1 = cRect.top - hostRect.top + cRect.height / 2;
      const x2 = isLeft ? nRect.right - hostRect.left : nRect.left - hostRect.left;
      const y2 = nRect.top - hostRect.top + nRect.height / 2;
      const mx = (x1 + x2) / 2;
      const selected = selectedStageId === p.id;
      next.push({
        id: p.id,
        d: `M ${x1},${y1} C ${mx},${y1} ${mx},${y2} ${x2},${y2}`,
        color: selected ? p.color : CONNECTOR_NEUTRAL,
        width: selected ? 2.5 : 1.8,
      });
    }
    setConnectors((prev) =>
      JSON.stringify(prev) === JSON.stringify(next) ? prev : next
    );
  }, [positioned, selectedStageId]);

  // Keep the latest draw fn for resize listeners.
  const drawRef = useRef(drawConnectors);
  drawRef.current = drawConnectors;

  useLayoutEffect(() => {
    drawConnectors();
  });

  useEffect(() => {
    const el = mindmapRef.current;
    const cb = () => drawRef.current();
    const ro = el ? new ResizeObserver(cb) : null;
    if (el && ro) ro.observe(el);
    window.addEventListener('resize', cb);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', cb);
    };
  }, []);

  // ---- Close status menu on outside click ----
  useEffect(() => {
    if (!openStatusMenu) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest('[data-status-menu]')) setOpenStatusMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [openStatusMenu]);

  const selectPhase = (id: string) => {
    setSelectedStageId((prev) => (prev === id ? null : id));
    onSelectStage(id);
  };

  const updateStatus = (taskId: string, status: string) => {
    setOpenStatusMenu(null);
    if (governanceLocked) return;
    onUpdateTask(taskId, { status });
  };

  const setNodeRef = (id: string) => (el: HTMLDivElement | null) => {
    if (el) nodeRefs.current.set(id, el);
    else nodeRefs.current.delete(id);
  };

  const selectedPhase = phases.find((p) => p.id === selectedStageId) || null;

  // ---- Reusable task card (State 2 + State 3) ----
  const renderTaskCard = (task: any) => {
    const done = isMarketingTaskFinished(task.status);
    const assignee = resolveAssignee(
      task.owner || (Array.isArray(task.assignees) ? task.assignees[0] : '')
    );
    const menuOpen = openStatusMenu === task.id;
    const sc = statusColor(task.status);
    return (
      <div key={task.id} className={`${styles.taskCard} ${done ? styles.taskCardDone : ''}`}>
        <span className={styles.statusDot} style={{ background: sc }} />
        <button
          type="button"
          className={`${styles.taskTitle} ${done ? styles.taskTitleDone : ''}`}
          onClick={() => onOpenTask(task.id)}
          title={taskTitleOf(task)}
        >
          {taskTitleOf(task)}
        </button>
        <span
          className={styles.assigneeAvatar}
          style={{
            background: assignee?.avBg || 'var(--roadmap-purple-light)',
            color: assignee?.av || 'var(--roadmap-purple)',
          }}
          title={assignee?.name || 'Unassigned'}
        >
          {assignee?.initial || '?'}
        </span>
        <div className={styles.statusWrap} data-status-menu>
          <button
            type="button"
            className={styles.statusPill}
            onClick={() => setOpenStatusMenu(menuOpen ? null : task.id)}
          >
            <span className={styles.statusPillDot} style={{ background: sc }} />
            {statusLabel(task.status)}
            <span className={styles.statusPillCaret}>▾</span>
          </button>
          {menuOpen ? (
            <div className={styles.statusMenu} role="listbox">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={styles.statusOption}
                  onClick={() => updateStatus(task.id, opt)}
                >
                  <span className={styles.statusOptionDot} style={{ background: statusColor(opt) }} />
                  {opt}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  const renderGroups = (stageId: string) => {
    const groups = buildGroups(stageId);
    if (groups.length === 0) {
      return (
        <div className={styles.emptyState}>
          <p className={styles.emptyText}>No tasks in this phase yet</p>
          <button
            type="button"
            className={styles.addBtn}
            onClick={() => onAddTask()}
            disabled={governanceLocked}
          >
            + Add task
          </button>
        </div>
      );
    }
    return groups.map((group) => {
      const owner = resolveAssignee(group.ownerToken);
      return (
        <div key={group.categoryId} className={styles.group}>
          <div className={styles.groupLabelRow}>
            <span className={styles.groupLabel}>{group.name}</span>
            {owner ? (
              <span className={styles.ownerChip}>
                <span
                  className={styles.ownerChipAvatar}
                  style={{
                    background: owner.avBg || 'var(--roadmap-purple-light)',
                    color: owner.av || 'var(--roadmap-purple)',
                  }}
                >
                  {owner.initial}
                </span>
                <span className={styles.ownerChipName}>{owner.name}</span>
              </span>
            ) : null}
          </div>
          {group.tasks.map((task: any) => renderTaskCard(task))}
        </div>
      );
    });
  };

  return (
    <div className={styles.roadmap}>
      {/* ---- Toolbar ---- */}
      <div className={styles.toolbar}>
        <span className={styles.toolbarProgress}>
          {overall.done} of {overall.total} tasks complete
        </span>
        <button
          type="button"
          className={`${styles.viewAllBtn} ${viewAll ? styles.viewAllBtnActive : ''}`}
          onClick={() => setViewAll((v) => !v)}
        >
          View all tasks
        </button>
      </div>

      <div className={styles.canvasWrap}>
        <div className={`${styles.canvas} ${selectedStageId ? styles.canvasSplit : ''}`}>
          {/* ---- Mindmap ---- */}
          <div className={styles.mindmap} ref={mindmapRef}>
            {mm.w > 0 && mm.h > 0 ? (
              <>
            <svg className={styles.connectors} aria-hidden>
              {connectors.map((c) => (
                <path
                  key={c.id}
                  d={c.d}
                  fill="none"
                  stroke={c.color}
                  strokeWidth={c.width}
                  strokeLinecap="round"
                />
              ))}
            </svg>

            {/* Center label */}
            <div
              className={styles.centerLabel}
              ref={centerRef}
              style={{ left: centerPos.x, top: centerPos.y }}
            >
              <span className={styles.centerName} title={eventName}>
                {eventName || 'Event'}
              </span>
              {selectedEvent?.date ? (
                <span className={styles.centerDate}>{selectedEvent.date}</span>
              ) : null}
              <span className={styles.centerPill}>{overallPct}% done</span>
            </div>

            {/* Phase nodes */}
            {positioned.map((p) => {
              const selected = selectedStageId === p.id;
              return (
                <div
                  key={p.id}
                  ref={setNodeRef(p.id)}
                  className={`${styles.phaseNode} ${selected ? styles.phaseNodeSelected : ''}`}
                  style={{
                    left: p.x,
                    top: p.y,
                    borderColor: p.color,
                    ['--roadmap-phase' as any]: p.color,
                  }}
                  role="button"
                  tabIndex={0}
                  onClick={() => selectPhase(p.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectPhase(p.id);
                    }
                  }}
                >
                  <div className={styles.phaseName}>{p.name}</div>
                  <div className={styles.phaseMeta}>
                    {p.total > 0 ? `${p.done}/${p.total} complete` : 'No tasks'}
                  </div>
                  <div className={styles.phaseBar}>
                    <div
                      className={styles.phaseBarFill}
                      style={{ width: `${p.pct}%`, background: p.color }}
                    />
                  </div>
                </div>
              );
            })}
              </>
            ) : null}
          </div>

          {/* ---- Task panel (State 2) ---- */}
          <div className={styles.panel}>
            {selectedPhase ? (
              <div className={styles.panelInner}>
                <div className={styles.panelHeader}>
                  <div className={styles.panelTitleWrap} style={{ borderLeftColor: selectedPhase.color }}>
                    <span className={styles.panelTitle} style={{ color: selectedPhase.color }}>
                      {selectedPhase.name}
                    </span>
                    <span className={styles.panelSub}>
                      {selectedPhase.done}/{selectedPhase.total} tasks complete
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.panelClose}
                    onClick={() => setSelectedStageId(null)}
                    aria-label="Close panel"
                  >
                    ×
                  </button>
                </div>
                {renderGroups(selectedPhase.id)}
              </div>
            ) : null}
          </div>
        </div>

        {/* ---- View all overlay (State 3) ---- */}
        {viewAll ? (
          <div className={styles.allOverlay}>
            <button type="button" className={styles.allBack} onClick={() => setViewAll(false)}>
              ← Back to map
            </button>
            {phases.map((p) => (
              <section key={p.id} className={styles.allSection}>
                <header
                  className={styles.allSectionHeader}
                  style={{ background: `${p.color}1F` }}
                >
                  <span className={styles.allSectionName} style={{ color: p.color }}>
                    {p.name}
                  </span>
                  <span className={styles.allSectionCount}>
                    {p.done}/{p.total}
                  </span>
                </header>
                <div className={styles.allSectionBody}>{renderGroups(p.id)}</div>
              </section>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
