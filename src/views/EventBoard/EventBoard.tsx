'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import styles from './EventBoard.module.css';
import { useInitiativeEntity } from '@/lib/useInitiativeEntity';
import { getInitiativeConfig, getDefaultStagesBoard, type InitiativeEntityKind } from '@/lib/initiativeEntity';
import EventList from '../EventList/EventList';
import { useToast } from '@/components/Toast/ToastContext';
import { useMomentumCelebration } from '@/components/Tasks/MomentumCelebration';
import { applyMarketingTaskStatusUpdate } from '@/lib/marketingTaskStatus';
import { normalizeMomentumStatus } from '@/lib/taskMomentumStats';
import ConfirmModal from '@/components/Modals/ConfirmModal';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { resolveBackRoute } from '@/lib/navigationReturn';
import { db } from '@/lib/firebase';
import { doc, getDoc } from '@/lib/fs';
import {
  lumaInsightsManageUrl,
  lumaStatusCount,
  lumaStatusLabel,
  sanitizeUtmBreakdownForDisplay,
} from '@/lib/lumaClient';
import { filterAssigneeDropdownUsers } from '@/lib/assigneeUsers';
import { eventModeLabel, resolveEventMode } from '@/lib/eventMode';
import {
  getAudienceOptions,
  getFundingOptions,
  getChannelOptions,
  resolveAudience,
  resolveFunding,
} from '@/lib/acquisitionFields';
import { ensureInitiativeArsFields } from '@/lib/eventFormConfig';
import { createFullMarketingDetailedTask } from '@/lib/marketingTaskFields';
import { applyCommandPatchToDetailed } from '@/lib/marketingTaskSync';
import { countVisibleEventTasks, isMarketingTaskFinished } from '@/lib/eventTaskStats';
import {
  computeInitiativePhase,
  getRoadmapStages,
  getStageConnectorProgress,
  isStageComplete,
  isStageFinishedByTasks,
  isStageVisuallySkipped,
  resolvePhaseAfterStage,
  resolvePhaseAfterUnskip,
  isStageExplicitlySkipped,
} from '@/lib/eventStageProgress';
import { useAuth } from '@/lib/auth-context';
import { useTeamRoster } from '@/lib/useTeamRoster';
import { useMarketingTasks } from '@/lib/useMarketingTasks';
import {
  formatOthersLabel,
  parseInitiativeOwnership,
} from '@/lib/initiativeOwnership';
import { collectTaskCategorySuggestions } from '@/lib/taskStageCategories';
import {
  categoriesForStep,
  groupTasksByCategoryId,
  normalizeStagesWithCategories,
  resolveCategoryName,
  resolveCategoryOwner,
} from '@/lib/taskCategories';
import { findMemberByToken } from '@/lib/teamMemberUtils';
import {
  parseTemplateTaskRows,
  syncParentTaskCategoriesFromTemplate,
  type TemplateTaskCategoryRow,
} from '@/lib/templateTaskCategories';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import {
  buildMarketingTaskId,
  flattenMarketingTasks,
  isFullMarketingCommandTask,
  mapColumnToMarketingStatus,
  parseMarketingTaskId,
  type MarketingParent,
  type MarketingParentType,
} from '@/lib/marketingTasks';
import { DEFAULT_STATUS_COLUMNS } from '@/types/task';
import type { CommandTask, CommandTaskInput } from '@/types/task';
import TaskDetailPanel from '@/components/Tasks/TaskDetailPanel';
import TaskCreateModal from '@/components/Tasks/TaskCreateModal';
import LumaRegistrationSummaryPanel from '@/components/LumaRegistrationSummary/LumaRegistrationSummaryPanel';
import { useMarketingGovernance } from '@/lib/useMarketingGovernance';
import { hasPrivilegedAccess } from '@/lib/privilegedAccess';
import {
  canMarketingEditDeadlines,
  createGovernanceRequest,
  isInitiativeGovernanceLocked,
  isInitiativeGovernanceRejected,
  isLateCompletionEnforced,
  isStageOverdue,
} from '@/lib/marketingGovernance';
import GovernanceConfirmModal from '@/components/Modals/GovernanceConfirmModal';
import MultiSelectDropdown from '@/components/MultiSelectDropdown/MultiSelectDropdown';
import SelectDropdown from '@/components/MultiSelectDropdown/SelectDropdown';
import EventRoadmapTab from './EventRoadmapTab';

const getResourceIcon = (url: string) => {
  const lowUrl = url.toLowerCase();
  if (lowUrl.includes('drive.google.com')) return '📁';
  if (lowUrl.includes('docs.google.com')) return '📄';
  if (lowUrl.includes('sheets.google.com')) return '📊';
  if (lowUrl.includes('youtube.com') || lowUrl.includes('youtu.be')) return '🎥';
  if (lowUrl.includes('figma.com')) return '🎨';
  if (lowUrl.includes('github.com')) return '🐙';
  return '🔗';
};

const getInitials = (name: string) => {
  if (!name) return '?';
  const trimmed = name.trim();

  const codenameMatch = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (codenameMatch) {
    const first = codenameMatch[1].replace(/[^a-zA-Z]/g, '')[0];
    const second = codenameMatch[2].replace(/[^a-zA-Z]/g, '')[0];
    if (first && second) return (first + second).toUpperCase();
  }

  const parts = trimmed.split(/\s+/).filter((part) => /[a-zA-Z]/.test(part));
  if (parts.length >= 2) {
    const first = parts[0].replace(/[^a-zA-Z]/g, '')[0];
    const last = parts[parts.length - 1].replace(/[^a-zA-Z]/g, '')[0];
    if (first && last) return (first + last).toUpperCase();
  }

  const letters = trimmed.replace(/[^a-zA-Z]/g, '');
  return (letters.slice(0, 2) || '?').toUpperCase();
};

const getTodayYMD = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function isTaskFinishedStatus(status?: string): boolean {
  return isMarketingTaskFinished(status);
}

function taskStatusSortRank(status?: string): number {
  const s = (status || '').toLowerCase();
  if (s === 'skipped') return 2;
  if (s === 'done') return 1;
  return 0;
}

function sortTasksActiveFirst<T extends { status?: string }>(tasks: T[]): T[] {
  return [...tasks].sort(
    (a, b) => taskStatusSortRank(a.status) - taskStatusSortRank(b.status)
  );
}

type FormConfigField = { id?: string; label?: string; type?: string; options?: string[] };

function findFormField(
  formConfig: FormConfigField[],
  id: string,
  labelMatchers: string[]
) {
  return formConfig.find((f) => {
    if (f.id === id) return true;
    const label = f.label?.trim().toLowerCase() || '';
    return labelMatchers.some((m) => label === m);
  });
}

/** Dropdown options from event form config, with legacy value preserved once (case-insensitive dedupe). */
function resolveConfiguredOptions(
  formConfig: FormConfigField[],
  fieldId: string,
  labelMatchers: string[],
  currentValue?: string
): string[] {
  const field = findFormField(formConfig, fieldId, labelMatchers);
  const configOptions = Array.isArray(field?.options)
    ? field.options.map((o: string) => String(o).trim()).filter(Boolean)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };
  configOptions.forEach(add);
  if (currentValue) add(currentValue);
  return out;
}

type LumaBreakdownItem = { label: string; count: number; pct: number };

function LumaBreakdownBars({
  items,
  emptyLabel,
}: {
  items?: LumaBreakdownItem[];
  emptyLabel: string;
}) {
  if (!items?.length) {
    return <p className={styles.lumaBreakdownEmpty}>{emptyLabel}</p>;
  }
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <div className={styles.lumaBreakdown}>
      {items.map((item) => (
        <div key={item.label} className={styles.lumaBreakdownRow}>
          <span className={styles.lumaBreakdownLabel} title={item.label}>
            {lumaStatusLabel(item.label)}
          </span>
          <div className={styles.lumaBreakdownTrack}>
            <div
              className={styles.lumaBreakdownFill}
              style={{ width: `${Math.max(8, (item.count / max) * 100)}%` }}
            />
          </div>
          <span className={styles.lumaBreakdownStat}>
            {item.count} ({item.pct}%)
          </span>
        </div>
      ))}
    </div>
  );
}

function resolveLumaAnalytics(event: Record<string, unknown>) {
  const luma = (event.luma || {}) as Record<string, unknown>;
  const statusBreakdown = (luma.statusBreakdown as LumaBreakdownItem[] | undefined) || [];
  const utmBreakdown = (luma.utmBreakdown as LumaBreakdownItem[] | undefined) || [];

  const approvedFromBreakdown = lumaStatusCount(statusBreakdown, 'approved', 'session');
  const pendingFromBreakdown = lumaStatusCount(statusBreakdown, 'pending_approval', 'pending');
  const waitlistFromBreakdown = lumaStatusCount(statusBreakdown, 'waitlist', 'waitlisted');

  const approvedCount =
    typeof luma.approvedCount === 'number'
      ? luma.approvedCount
      : approvedFromBreakdown ??
        (event.lumaAudienceApproved != null && event.lumaAudienceApproved !== ''
          ? Number(event.lumaAudienceApproved)
          : undefined);

  const checkedInCount =
    typeof luma.attendedCount === 'number'
      ? luma.attendedCount
      : event.lumaCheckedIn != null && event.lumaCheckedIn !== ''
        ? Number(event.lumaCheckedIn)
        : undefined;

  const pendingCount =
    typeof luma.pendingApprovalCount === 'number'
      ? luma.pendingApprovalCount
      : pendingFromBreakdown ??
        (event.lumaPendingApproval != null && event.lumaPendingApproval !== ''
          ? Number(event.lumaPendingApproval)
          : undefined);

  const approved = approvedCount != null && !Number.isNaN(approvedCount) ? String(approvedCount) : '—';
  const checkedIn =
    checkedInCount != null && !Number.isNaN(checkedInCount) ? String(checkedInCount) : '—';
  const pendingApproval =
    pendingCount != null && !Number.isNaN(pendingCount) ? String(pendingCount) : '—';

  const notRegistrationStatuses = new Set([
    'declined',
    'rejected',
    'canceled',
    'cancelled',
    'invited',
  ]);
  const activeFromBreakdown = statusBreakdown.length
    ? statusBreakdown
      .filter((i) => !notRegistrationStatuses.has(i.label))
      .reduce((sum, item) => sum + item.count, 0)
    : undefined;

  const totalRegistrationCount =
    typeof luma.registeredCount === 'number'
      ? luma.registeredCount
      : event.lumaTotalRegistration != null && event.lumaTotalRegistration !== ''
        ? Number(event.lumaTotalRegistration)
        : activeFromBreakdown;

  const totalRegistration =
    totalRegistrationCount != null && !Number.isNaN(totalRegistrationCount) && totalRegistrationCount > 0
      ? String(totalRegistrationCount)
      : activeFromBreakdown != null && activeFromBreakdown > 0
        ? String(activeFromBreakdown)
        : '—';

  const waitlistCount =
    typeof luma.waitlistCount === 'number'
      ? luma.waitlistCount
      : waitlistFromBreakdown ??
        (event.lumaWaitingList != null && event.lumaWaitingList !== ''
          ? Number(event.lumaWaitingList)
          : undefined);

  const waitingList =
    waitlistCount != null && !Number.isNaN(waitlistCount) ? String(waitlistCount) : '—';

  const registeredTotal =
    totalRegistrationCount != null && !Number.isNaN(totalRegistrationCount) && totalRegistrationCount > 0
      ? totalRegistrationCount
      : activeFromBreakdown != null && activeFromBreakdown > 0
        ? activeFromBreakdown
        : undefined;

  const utmBreakdownDisplay = sanitizeUtmBreakdownForDisplay(utmBreakdown, registeredTotal);

  const lumaEventId = (event.lumaEventId || luma.lumaEventId) as string | undefined;
  const eventMeta = luma.eventMeta as { url?: string } | undefined;
  const insightsUrl = lumaInsightsManageUrl(lumaEventId, eventMeta?.url);

  return {
    approved,
    checkedIn,
    totalRegistration,
    pendingApproval,
    waitingList,
    statusBreakdown,
    utmBreakdown: utmBreakdownDisplay,
    insightsUrl,
    lastSyncedAt: luma.lastSyncedAt as string | undefined,
  };
}

const formatEventDateDMY = (raw: unknown) => {
  const s = raw == null ? '' : String(raw).trim();
  if (!s) return '—';
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    return `${ymd[3]}/${ymd[2]}/${ymd[1]}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return s;
};

const getDaysLeft = (eventDate: string | undefined | null) => {
  if (!eventDate) return '—';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const evDate = new Date(eventDate);
  evDate.setHours(0, 0, 0, 0);
  if (Number.isNaN(evDate.getTime())) return '—';

  const diffTime = evDate.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays < 0) return 'Completed event';
  return `${diffDays} days to go`;
};

/** Readable detail line: empty / whitespace-only → em dash */
function strOrDash(v: unknown): string {
  if (v == null) return '—';
  const s = String(v).trim();
  return s.length ? s : '—';
}

function formatEventDetailDate(raw: unknown): string {
  const s = raw == null ? '' : String(raw).trim();
  if (!s) return '—';
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    const y = Number(ymd[1]);
    const mo = Number(ymd[2]);
    const day = Number(ymd[3]);
    const d = new Date(y, mo - 1, day);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    }
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }
  return s;
}

/** First non-empty string among alternate Firestore keys (e.g. if1 vs collaborations). */
function firstNonEmptyStr(ev: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = ev[k];
    if (v != null && String(v).trim() !== '') return String(v);
  }
  return '';
}

/** Merge legacy initiative form ids (if1–if7) into canonical keys for editing. */
function eventToForm(ev: Record<string, unknown>) {
  const b = ev.budget;
  const if5raw = ev.if5;
  const if5n =
    if5raw != null && String(if5raw).trim() !== ''
      ? parseFloat(String(if5raw).replace(/,/g, ''))
      : NaN;
  const budgetNum =
    typeof b === 'number' && !Number.isNaN(b)
      ? b
      : Number.isFinite(if5n)
        ? if5n
        : 0;
  return {
    ...ev,
    collaborations: firstNonEmptyStr(ev, ['collaborations', 'if1']),
    rewards: firstNonEmptyStr(ev, ['rewards', 'if2']),
    partneredLocations: firstNonEmptyStr(ev, ['partneredLocations', 'if3']),
    city: firstNonEmptyStr(ev, ['city', 'if4']),
    eventLink: firstNonEmptyStr(ev, ['eventLink', 'if6']),
    description: firstNonEmptyStr(ev, ['description', 'if7']),
    ...parseInitiativeOwnership(
      firstNonEmptyStr(ev, ['owner', 'if8']),
      Array.isArray(ev.others) ? (ev.others as string[]) : undefined
    ),
    budget: budgetNum,
    eventType: typeof ev.eventType === 'string' ? ev.eventType : '',
    eventMode: resolveEventMode(ev),
    funding: resolveFunding(ev),
    audience: resolveAudience(ev),
    googleFeedback: typeof ev.googleFeedback === 'string' ? ev.googleFeedback : '',
    eventLearnings: typeof ev.eventLearnings === 'string' ? ev.eventLearnings : '',
    speakers: typeof ev.speakers === 'string' ? ev.speakers : ''
  };
}

const LEGACY_IF: Record<string, string> = {
  collaborations: 'if1',
  rewards: 'if2',
  partneredLocations: 'if3',
  city: 'if4',
  eventLink: 'if6',
  description: 'if7',
  owner: 'if8'
};

/** When saving the full form, mirror canonical string fields to legacy if* keys. */
function expandDualWriteForSave(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  delete out.id;
  for (const [canonical, legacy] of Object.entries(LEGACY_IF)) {
    if (canonical in out && out[canonical] !== undefined) {
      out[legacy] = out[canonical];
    }
  }
  if ('budget' in out && out.budget !== undefined) {
    out.if5 = String(out.budget ?? '');
  }
  return out;
}

const RESERVED_INITIATIVE_IDS = new Set(['if1', 'if2', 'if3', 'if4', 'if5', 'if6', 'if7', 'if8', 'eventType', 'googleFeedback', 'eventLearnings', 'funding', 'audience', 'eventMode']);

function pickDesc(ev: Record<string, unknown>): string {
  return firstNonEmptyStr(ev, ['description', 'if7']);
}

type StageBoardTaskRowProps = {
  task: any;
  isFinished: boolean;
  assigneeDisplay: string;
  users: Array<{ id: string; displayName?: string; name?: string }>;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdate: (id: string, updates: Record<string, unknown>) => void;
  onAddResource: (id: string) => void;
};

const getStatusClass = (status: string) => {
  const s = status.toLowerCase();
  if (s === 'to do') return 'status-to-do';
  if (s === 'in progress') return 'status-in-progress';
  if (s === 'done') return 'status-done';
  if (s === 'skipped') return 'status-skipped';
  return '';
};

// Short labels for the default event stage ids (p1-p6). Falls back to a
// trimmed word from the actual stage name for custom stages or other
// entity kinds (program/campaign/sales), whose stage sets differ.
const DEFAULT_STAGE_SHORT_LABELS: Record<string, string> = {
  p1: 'Planning',
  p2: 'Promos',
  p3: 'Reminders',
  p4: 'Event',
  p5: 'Post',
  p6: 'Connect',
};

const STAGE_LABEL_FILLER_WORDS = new Set([
  'and', 'the', 'of', 'during', 'post', 'pre', 'initial', 'final', 'setup',
]);

function shortStageLabel(stage: { id: string | number; name?: string }): string {
  const known = DEFAULT_STAGE_SHORT_LABELS[String(stage.id)];
  if (known) return known;
  const words = String(stage.name || '').split(/[\s&/-]+/).filter(Boolean);
  const meaningful =
    words.find((w) => !STAGE_LABEL_FILLER_WORDS.has(w.toLowerCase())) || words[0] || String(stage.name || '');
  return meaningful.length > 10 ? `${meaningful.slice(0, 10)}…` : meaningful;
}

function priorityPillInfo(priority?: string): { label: string; bg: string; color: string } | null {
  const p = (priority || '').toLowerCase();
  if (p === 'urgent') return { label: 'Urgent', bg: '#FCEBEB', color: '#A32D2D' };
  if (p === 'high') return { label: 'High', bg: '#FCEBEB', color: '#A32D2D' };
  if (p === 'medium') return { label: 'Medium', bg: '#FAEEDA', color: '#854F0B' };
  if (p === 'low') return { label: 'Low', bg: 'var(--bg3)', color: 'var(--text3)' };
  return null;
}

function StageBoardTaskRow({
  task,
  isFinished,
  assigneeDisplay,
  users,
  onOpen,
  onDelete,
  onUpdate,
  onAddResource,
}: StageBoardTaskRowProps) {
  const getTaskIcon = (_title: string) => '🎯';

  return (
    <div
      className={`${styles.taskRow} ${isFinished ? styles.completedCard : ''}`}
      role="row"
      tabIndex={0}
      onClick={(e) => {
        const el = e.target as HTMLElement;
        if (el.closest('button, select, textarea, input, a')) return;
        onOpen(task.id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(task.id);
        }
      }}
    >
      <div className={styles.taskCellMain} role="cell">
        <div className={styles.taskLargeIconWrapper}>
          <div className={styles.taskIconCircleInner}>
            {getTaskIcon(task.title || task.name || '')}
          </div>
        </div>
        <div className={`${styles.kanbanTaskTitle} ${isFinished ? styles.kanbanTaskTitleDone : ''}`}>
          {task.title || task.name || 'Untitled task'}
        </div>
      </div>

      <div className={`${styles.taskCell} ${styles.taskPriorityCell}`} role="cell">
        {(() => {
          const priority = priorityPillInfo(task.priority);
          if (!priority) return <span className={styles.priorityEmpty}>—</span>;
          return (
            <span
              className={styles.priorityPill}
              style={{ background: priority.bg, color: priority.color }}
            >
              <span className={styles.priorityDot} style={{ background: priority.color }} />
              {priority.label}
            </span>
          );
        })()}
      </div>

      <div className={styles.taskCell} role="cell">
        <div className={`${styles.interactionPill} ${styles.cardAssigneePill}`}>
          <div className={styles.cardAssigneePillInner}>
            <div className={`${styles.pillIconCircle} ${styles.cardAssigneeAvatar}`}>
              {assigneeDisplay ? getInitials(assigneeDisplay) : '?'}
            </div>
            <span className={styles.cardAssigneeName}>
              {assigneeDisplay || 'Assignee...'}
            </span>
            <svg className={styles.pillChevron} viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 9l-7 7-7-7" /></svg>
          </div>
          <select
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              opacity: 0,
              cursor: 'pointer',
              appearance: 'none',
              WebkitAppearance: 'none',
            }}
            value={task.owner || ''}
            onChange={(e) => onUpdate(task.id, { owner: e.target.value })}
          >
            <option value="">Assignee...</option>
            {users.map((u) => (
              <option key={u.id} value={u.displayName || u.name}>
                {u.displayName || u.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.taskCell} role="cell">
        <div className={`${styles.statusDropdownClone} ${styles.cardStatusPill} ${styles[getStatusClass(task.status)]}`}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', pointerEvents: 'none' }}>
            <div className={styles.statusDotClone} style={{ background: 'currentColor', width: '8px', height: '8px' }} />
            <span style={{ fontSize: '11px', fontWeight: 'bold', color: 'inherit', whiteSpace: 'nowrap' }}>
              {task.status}
            </span>
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 9l-7 7-7-7" /></svg>
          </div>
          <select
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              opacity: 0,
              cursor: 'pointer',
              appearance: 'none',
              WebkitAppearance: 'none',
            }}
            value={task.status}
            onChange={(e) => onUpdate(task.id, { status: e.target.value })}
          >
            <option value="To do">To do</option>
            <option value="In progress">In progress</option>
            <option value="In Review">In Review</option>
            <option value="Done">Done</option>
            <option value="Skipped">Skipped</option>
          </select>
        </div>
      </div>

      <div className={`${styles.taskCell} ${styles.taskRowActionsCell}`} role="cell">
        <button
          type="button"
          className={styles.taskRowActionBtn}
          title="Resources"
          onClick={(e) => {
            e.stopPropagation();
            onAddResource(task.id);
          }}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
        </button>
        <button
          type="button"
          className={styles.taskRowActionBtn}
          title="Delete task"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(task.id);
          }}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
        </button>
      </div>
    </div>
  );
}

function marketingParentTypeForKind(kind: InitiativeEntityKind): MarketingParentType {
  if (kind === 'program') return 'program';
  if (kind === 'campaign') return 'campaign';
  if (kind === 'sales') return 'sales';
  return 'event';
}

interface EventBoardProps {
  externalId?: string | null;
  onSelect?: (id: string | null) => void;
  entityKind?: InitiativeEntityKind;
}

const EventBoard: React.FC<EventBoardProps> = ({ externalId, onSelect, entityKind = 'event' }) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const config = getInitiativeConfig(entityKind);
  const defaultStages = getDefaultStagesBoard(entityKind);

  const { items: events, loading, update: updateEvent, delete: deleteEvent } = useInitiativeEntity(entityKind);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [activeStageId, setActiveStageId] = useState<string | number>('p1');
  const [users, setUsers] = useState<any[]>([]);
  const [stages, setStages] = useState<any[]>([]);
  const [templateTasks, setTemplateTasks] = useState<TemplateTaskCategoryRow[]>([]);
  const { showToast } = useToast();
  const { celebrateStatusChange } = useMomentumCelebration();

  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => { }
  });

  const [isEditing, setIsEditing] = useState(false);
  const [isResourcesModalOpen, setIsResourcesModalOpen] = useState(false);
  const [editFormData, setEditFormData] = useState<any>({});
  const [isSyncingLuma, setIsSyncingLuma] = useState(false);
  const [tempLumaId, setTempLumaId] = useState('');
  const [isEditingLumaId, setIsEditingLumaId] = useState(false);
  const [newResource, setNewResource] = useState({ name: '', url: '' });
  const [newExpense, setNewExpense] = useState({ name: '', amount: '', date: '', tags: '' });
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [isAddingCustomField, setIsAddingCustomField] = useState(false);
  const [newCustomField, setNewCustomField] = useState({ label: '', value: '' });
  const [tempEventLink, setTempEventLink] = useState('');
  const [editingResourceId, setEditingResourceId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'tasks' | 'details' | 'analytics' | 'budget'>('tasks');
  const [myTasksCollapsed, setMyTasksCollapsed] = useState(false);
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [tempBudget, setTempBudget] = useState<number | string>('');
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editExpenseData, setEditExpenseData] = useState({ name: '', amount: '', date: '', tags: '' });
  const [formConfig, setFormConfig] = useState<any[]>([]);
  const [isTaskResourcesModalOpen, setIsTaskResourcesModalOpen] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [isReadMoreOpen, setIsReadMoreOpen] = useState(false);
  const [isAddingResourceInline, setIsAddingResourceInline] = useState(false);
  const [inlineField, setInlineField] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [lateCompletionRequest, setLateCompletionRequest] = useState<{
    taskId: string;
    proposedStatus: string;
  } | null>(null);
  const [skipPromptStageId, setSkipPromptStageId] = useState<string | null>(null);
  const [skipPromptAction, setSkipPromptAction] = useState<'skip' | 'unskip' | null>(null);
  const skipHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSkipHoverTimer = useCallback(() => {
    if (skipHoverTimerRef.current) {
      clearTimeout(skipHoverTimerRef.current);
      skipHoverTimerRef.current = null;
    }
  }, []);

  const { user } = useAuth();
  const userName = user?.displayName || user?.email || 'User';
  const userEmail = user?.email?.toLowerCase() || '';
  const isPrivileged = hasPrivilegedAccess(user?.email);
  const { settings: governanceSettings } = useMarketingGovernance();
  const { teamMembers } = useTeamRoster();
  const { displayMemberName } = useAvengersMode();
  const { updateMarketingTask, addMarketingComment } = useMarketingTasks(teamMembers);
  const marketingParentType = marketingParentTypeForKind(entityKind);

  const taskCategories = useMemo(() => {
    const stage = stages.find((s) => String(s.id) === String(activeStageId));
    return categoriesForStep(stage);
  }, [stages, activeStageId]);

  const selectedEvent = events.find((e) => e.id === (externalId || selectedEventId));
  const governanceLocked = isInitiativeGovernanceLocked(selectedEvent?.governanceStatus);
  const governanceRejected = isInitiativeGovernanceRejected(selectedEvent?.governanceStatus);
  const governanceLockMessage = governanceRejected
    ? 'This initiative was rejected — editing is disabled.'
    : 'This initiative is locked pending privileged approval — editing is disabled.';
  const marketingCanEditDeadlines = canMarketingEditDeadlines(
    governanceSettings,
    entityKind,
    isPrivileged
  );

  const initiativeTasks = useMemo(() => {
    if (!selectedEvent) return [];
    const synced = syncParentTaskCategoriesFromTemplate(
      selectedEvent as MarketingParent,
      templateTasks,
      stages
    );
    return synced.tasks;
  }, [selectedEvent, templateTasks, stages]);

  const categorySyncPersistedRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!selectedEvent) return;
    const synced = syncParentTaskCategoriesFromTemplate(
      selectedEvent as MarketingParent,
      templateTasks,
      stages
    );
    if (!synced.changed) return;
    const persistKey = `${selectedEvent.id}:${synced.tasks.map((t) => `${t.id}:${t.taskCategoryId || ''}`).join('|')}`;
    if (categorySyncPersistedRef.current === persistKey) return;
    categorySyncPersistedRef.current = persistKey;
    void updateEvent(selectedEvent.id, { detailedTasks: synced.tasks }).catch(
      console.error
    );
    // Depend on the event id (not the whole object) — `selectedEvent` gets a new
    // reference on every Firestore snapshot echo, including the echo of a task's
    // own status-change write. Re-running this full-array `detailedTasks` write
    // on every such echo races against (and can clobber) that concurrent edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEvent?.id, templateTasks, stages, updateEvent]);

  useEffect(() => {
    if (!selectedEvent || stages.length === 0) return;
    const storedPhase = String(selectedEvent.phase || 'p1');
    if (storedPhase === 'completed') return;
    if (stages.some((s) => String(s.id) === storedPhase)) {
      setActiveStageId(storedPhase);
    }
    // Only re-sync when switching to a different event (or once stages load) —
    // NOT every time `phase` advances mid-session, or completing a task would
    // yank the active tab to the next stage and the just-finished task would
    // appear to vanish from the list the user is looking at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEvent?.id, stages]);

  const taskFlattenParent = useMemo((): MarketingParent | null => {
    if (!selectedEvent) return null;
    return selectedEvent as MarketingParent;
  }, [selectedEvent]);

  const stagesMap = useMemo(
    () => Object.fromEntries(stages.map((s) => [String(s.id), s.name])),
    [stages]
  );

  const selectedCommandTask = useMemo((): CommandTask | null => {
    if (!selectedTaskId || !taskFlattenParent) return null;
    const empty: MarketingParent[] = [];
    const flat = flattenMarketingTasks(
      marketingParentType === 'event' ? [taskFlattenParent] : empty,
      marketingParentType === 'program' ? [taskFlattenParent] : empty,
      marketingParentType === 'campaign' ? [taskFlattenParent] : empty,
      marketingParentType === 'sales' ? [taskFlattenParent] : empty,
      teamMembers,
      stagesMap
    );
    return flat.find((t) => t.id === selectedTaskId) || null;
  }, [selectedTaskId, taskFlattenParent, marketingParentType, teamMembers, stagesMap]);

  const panelTaskCategories = useMemo(() => {
    const stageId = selectedCommandTask?.source?.stageId;
    if (stageId == null) return taskCategories;
    const stage = stages.find((s) => String(s.id) === String(stageId));
    return categoriesForStep(stage);
  }, [selectedCommandTask?.source?.stageId, stages, taskCategories]);

  const openTaskPanel = useCallback(
    (taskId: string) => {
      if (!selectedEvent) return;
      setSelectedTaskId(buildMarketingTaskId(marketingParentType, selectedEvent.id, taskId));
    },
    [selectedEvent, marketingParentType]
  );

  const closeTaskPanel = useCallback(() => setSelectedTaskId(null), []);

  const handleCategoryOwnerChange = useCallback(
    async (categoryId: string, ownerValue: string) => {
      if (!selectedEvent) return;
      const configDefault =
        taskCategories.find((c) => c.id === categoryId)?.owner?.trim() || '';
      const trimmed = ownerValue.trim();
      const nextOverrides = {
        ...(selectedEvent.categoryOwnerOverrides || {}),
      };

      if (!trimmed || trimmed === configDefault) {
        delete nextOverrides[categoryId];
      } else {
        nextOverrides[categoryId] = trimmed;
      }

      await updateEvent(selectedEvent.id, {
        categoryOwnerOverrides: nextOverrides,
      });
      showToast('Category owner updated', 'success');
    },
    [selectedEvent, taskCategories, updateEvent, showToast]
  );

  useEffect(() => {
    if (externalId) setSelectedEventId(externalId);
  }, [externalId]);

  useEffect(() => {
    if (selectedEvent) {
      setTempEventLink(selectedEvent.eventLink || '');
      setTempLumaId(selectedEvent.lumaEventId || '');
    }
  }, [selectedEvent]);

  useEffect(() => {
    const contentArea = document.querySelector('.content-area');
    if (contentArea) {
      contentArea.scrollTop = 0;
    }
  }, [selectedEventId, activeTab]);

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const { collection, getDocs } = await import('firebase/firestore');
        const userSnap = await getDocs(collection(db, 'users'));
        const whitelistSnap = await getDocs(collection(db, 'whitelist'));

        const activeUsers = filterAssigneeDropdownUsers(
          userSnap.docs.map(doc => ({
            id: doc.id,
            displayName: doc.data().displayName || doc.data().email,
            status: doc.data().status || 'active',
            email: doc.data().email
          }))
        );

        const pendingUsers = whitelistSnap.docs.map(doc => ({
          id: doc.id,
          displayName: doc.data().name || doc.data().email,
          status: 'pending',
          email: doc.data().email
        }));

        const combined = [...activeUsers];
        pendingUsers.forEach(p => {
          if (!combined.some(u => u.email?.toLowerCase() === p.email?.toLowerCase())) {
            combined.push(p);
          }
        });

        setUsers(combined);
      } catch (e) {
        console.error("Error fetching users:", e);
        setUsers([]);
      }
    };
    fetchUsers();
  }, []);

  useEffect(() => {
    const fetchStages = async () => {
      const stagesSnap = await getDoc(doc(db, 'settings', config.stagesSettingsDoc));
      if (stagesSnap.exists()) {
        const dbStages = stagesSnap.data().stages || [];
        const mergedStages = normalizeStagesWithCategories(dbStages).map((s) => ({
          ...s,
          icon: s.icon || defaultStages.find((ds) => ds.id === s.id)?.icon || '○',
        }));
        if (!mergedStages.find((s) => s.id === 'completed')) {
          mergedStages.push({
            id: 'completed',
            name: 'Completed',
            icon: '✅',
            taskCategories: categoriesForStep(undefined),
          });
        }
        setStages(mergedStages);
        if (mergedStages.length > 0) {
          setActiveStageId((prev) =>
            mergedStages.some((s) => String(s.id) === String(prev))
              ? prev
              : mergedStages[0].id
          );
        }
      } else {
        setStages([
          ...normalizeStagesWithCategories(defaultStages).map((s) => ({
            ...s,
            icon: defaultStages.find((ds) => ds.id === s.id)?.icon || '○',
          })),
          {
            id: 'completed',
            name: 'Completed',
            icon: '✅',
            taskCategories: categoriesForStep(undefined),
          },
        ]);
        setActiveStageId('p1');
      }

      const configSnap = await getDoc(doc(db, 'settings', 'initiative_form_config'));
      if (configSnap.exists()) {
        const data = configSnap.data();
        const loadedFields = ensureInitiativeArsFields(
          Array.isArray(data.formFields)
            ? data.formFields.map((f: any) => ({
                ...f,
                options: Array.isArray(f.options)
                  ? f.options
                  : typeof f.options === 'string'
                    ? f.options.split(',').map((s: string) => s.trim())
                    : [],
              }))
            : []
        );
        setFormConfig(loadedFields);
      }

      const templateSnap = await getDoc(doc(db, 'settings', config.templateSettingsDoc));
      if (templateSnap.exists()) {
        const raw = templateSnap.data()[config.templateTasksField];
        setTemplateTasks(parseTemplateTaskRows(raw));
      } else {
        setTemplateTasks([]);
      }
    };
    fetchStages();
  }, [entityKind, config.stagesSettingsDoc, config.templateSettingsDoc, config.templateTasksField]);

  useEffect(() => {
    const refreshStages = async () => {
      const stagesSnap = await getDoc(doc(db, 'settings', config.stagesSettingsDoc));
      if (!stagesSnap.exists()) return;
      const dbStages = stagesSnap.data().stages || [];
      const mergedStages = normalizeStagesWithCategories(dbStages).map((s) => ({
        ...s,
        icon: s.icon || defaultStages.find((ds) => ds.id === s.id)?.icon || '○',
      }));
      if (!mergedStages.find((s) => s.id === 'completed')) {
        mergedStages.push({
          id: 'completed',
          name: 'Completed',
          icon: '✅',
          taskCategories: categoriesForStep(undefined),
        });
      }
      setStages(mergedStages);
    };

    const onFocus = () => {
      void refreshStages();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [config.stagesSettingsDoc]);



  if (loading) return <div style={{ padding: '40px' }}>{config.loadingDetail}</div>;

  const handleOpenEdit = () => {
    if (!selectedEvent) return;
    setInlineField(null);
    setEditFormData(eventToForm(selectedEvent as Record<string, unknown>));
    setIsEditing(true);
    setActiveTab('details');
  };

  const startInline = (field: string) => {
    if (isEditing || !selectedEvent) return;
    setEditFormData(eventToForm(selectedEvent as Record<string, unknown>));
    setInlineField(field);
  };

  const commitInline = async () => {
    if (!selectedEvent || !inlineField) return;
    if (inlineField.startsWith('cf:')) {
      const fid = inlineField.slice(3);
      const raw = editFormData[fid];
      await updateEvent(selectedEvent.id, {
        [fid]: raw === undefined || raw === null ? '' : raw
      });
      setInlineField(null);
      showToast('Updated');
      return;
    }
    const raw = editFormData[inlineField];
    const patch: Record<string, unknown> = {};
    if (inlineField === 'budget') {
      const n = parseFloat(String(raw)) || 0;
      patch.budget = n;
      patch.if5 = String(n);
    } else {
      patch[inlineField] = raw === undefined || raw === null ? '' : raw;
      const alt = LEGACY_IF[inlineField];
      if (alt) patch[alt] = patch[inlineField];
    }
    await updateEvent(selectedEvent.id, patch);
    setInlineField(null);
    showToast('Updated');
  };

  const cancelInline = () => {
    setInlineField(null);
  };

  const editableFieldRowProps = (field: string): React.HTMLAttributes<HTMLDivElement> => {
    if (isEditing) return { className: styles.detailFieldRow };
    if (field === 'name') {
      return { className: styles.redesignFieldRow };
    }
    const props: Record<string, string> = {
      className: `${styles.detailFieldRow} ${styles.detailFieldRowClickable}`,
      'data-edit-field': field
    };
    return props as React.HTMLAttributes<HTMLDivElement>;
  };

  const handleDetailFieldActivate = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing) return;
    const el = e.target as HTMLElement;
    if (el.closest('a, button, input, select, textarea')) return;
    const host = el.closest('[data-edit-field]');
    if (!host) return;
    const field = host.getAttribute('data-edit-field');
    if (!field) return;
    startInline(field);
  };

  const handleDescriptionSectionActivate = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing) return;
    if (inlineField === 'description') return;
    const el = e.target as HTMLElement;
    if (el.closest('button, input, select, textarea')) return;
    startInline('description');
  };

  const handleFeedbackSectionActivate = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing) return;
    if (inlineField === 'googleFeedback') return;
    const el = e.target as HTMLElement;
    if (el.closest('button, input, select, textarea')) return;
    startInline('googleFeedback');
  };

  const handleLearningsSectionActivate = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing) return;
    if (inlineField === 'eventLearnings') return;
    const el = e.target as HTMLElement;
    if (el.closest('button, input, select, textarea')) return;
    startInline('eventLearnings');
  };

  const handleSaveEdit = async () => {
    if (!selectedEvent) return;
    const { id: _id, ...rest } = editFormData;
    await updateEvent(selectedEvent.id, expandDualWriteForSave(rest));
    setIsEditing(false);
    setInlineField(null);
    showToast(config.updateToast);
  };

  const handleSyncLuma = async () => {
    let targetId = selectedEvent.lumaEventId;
    if (!targetId) {
      const input = prompt("Please enter the Luma Event ID to link (e.g. evt-xxxxxxxxxxxx):");
      if (!input || !input.trim()) return;
      targetId = input.trim();
      await updateEvent(selectedEvent.id, {
        lumaEventId: targetId,
        luma: { ...(selectedEvent.luma || {}), lumaEventId: targetId }
      });
      setTempLumaId(targetId);
    }

    setIsSyncingLuma(true);
    try {
      const res = await fetch('/api/integrations/luma/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEvent.id,
          entityType: config.lumaSyncEntityType,
          lumaEventId: targetId,
          eventName: selectedEvent.name
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');

      showToast('Luma analytics synced successfully', 'success');
    } catch (err: any) {
      showToast(err.message || 'Luma sync error', 'error');
    } finally {
      setIsSyncingLuma(false);
    }
  };

  const handleAddResource = async () => {
    if (!selectedEvent || !newResource.name || !newResource.url) return;

    let updatedResources = [];
    if (editingResourceId) {
      updatedResources = (selectedEvent.resources || []).map((r: any) =>
        r.id === editingResourceId ? { ...r, ...newResource } : r
      );
      setEditingResourceId(null);
    } else {
      const resource = {
        id: Math.random().toString(36).substr(2, 9),
        ...newResource
      };
      updatedResources = [...(selectedEvent.resources || []), resource];
    }

    await updateEvent(selectedEvent.id, { resources: updatedResources });
    setNewResource({ name: '', url: '' });
    setIsAddingResourceInline(false);
    showToast(editingResourceId ? 'Resource updated' : 'Resource added');
  };

  const handleEditResource = (res: any) => {
    setNewResource({ name: res.name, url: res.url });
    setEditingResourceId(res.id);
  };

  const handleRemoveResource = async (resourceId: string) => {
    if (!selectedEvent) return;
    const resources = selectedEvent.resources || [];
    const updatedResources = resources.filter((r: any) => r.id !== resourceId);
    await updateEvent(selectedEvent.id, { resources: updatedResources });
    showToast('Resource removed');
  };

  const handleUpdateEventLink = async (link: string) => {
    if (!selectedEvent) return;
    await updateEvent(selectedEvent.id, { eventLink: link });
  };

  const handleDeleteEvent = async () => {
    if (selectedEvent) {
      setConfirmConfig({
        isOpen: true,
        title: config.archiveTitle,
        message: config.archiveMessage,
        onConfirm: async () => {
          await deleteEvent(selectedEvent.id, selectedEvent);
          setSelectedEventId(null);
          if (onSelect) onSelect(null);
          setIsEditing(false);
          showToast(config.archiveToast);
          router.push(config.listRoute);
        }
      });
    }
  };

  const handleUpdateTask = async (taskId: string, updates: any) => {
    if (!selectedEvent) return;

    if (governanceLocked) {
      showToast(governanceLockMessage, 'error');
      return;
    }

    const previousTask = initiativeTasks.find((t: any) => t.id === taskId);

    if (
      updates.status !== undefined &&
      previousTask &&
      !isPrivileged &&
      isLateCompletionEnforced(governanceSettings, entityKind)
    ) {
      const stageId = String(previousTask.stageId ?? activeStageId);
      const movingToFinished =
        isTaskFinishedStatus(updates.status) && !isTaskFinishedStatus(previousTask.status);
      if (
        movingToFinished &&
        isStageOverdue(stageId, selectedEvent.stageDeadlines, getTodayYMD())
      ) {
        setLateCompletionRequest({
          taskId,
          proposedStatus: updates.status,
        });
        return;
      }
    }

    const updatedTasks = initiativeTasks.map((t: any) => {
      if (t.id !== taskId) return t;
      if (updates.status !== undefined) {
        return applyMarketingTaskStatusUpdate(t, updates.status, selectedEvent);
      }
      return { ...t, ...updates };
    });

    if (updates.status !== undefined && previousTask) {
      const from = normalizeMomentumStatus(previousTask.status ?? '');
      const to = normalizeMomentumStatus(updates.status);
      if (from !== to) {
        celebrateStatusChange(from, to, undefined, {
          dueDate: previousTask.dueDate,
        });
      }
    }

    const updatePayload: any = { detailedTasks: updatedTasks };

    const taskStageId = String(previousTask?.stageId ?? activeStageId);
    const stageTasks = updatedTasks.filter(
      (t: any) => String(t.stageId) === taskStageId
    );
    const allFinishedInStage = isStageFinishedByTasks(stageTasks);
    const currentPhase = String(selectedEvent.phase || 'p1');
    const nextPhase = computeInitiativePhase(selectedEvent, stages, updatedTasks);

    const statusMovedToFinished =
      updates.status !== undefined &&
      previousTask &&
      isTaskFinishedStatus(updates.status) &&
      !isTaskFinishedStatus(previousTask.status);

    if (nextPhase !== currentPhase) {
      updatePayload.phase = nextPhase;
      if (statusMovedToFinished && allFinishedInStage) {
        const nextStage = stages.find((s) => String(s.id) === nextPhase);
        if (nextPhase === 'completed') {
          showToast('All stages complete!', 'success');
        } else {
          showToast(`Stage complete — moving to ${nextStage?.name || 'next stage'}`);
        }
      }
    } else if (
      updates.status !== undefined &&
      previousTask &&
      !isTaskFinishedStatus(updates.status) &&
      isTaskFinishedStatus(previousTask.status) &&
      nextPhase !== taskStageId
    ) {
      showToast(
        `Task reopened. Returning to ${stages.find((s) => String(s.id) === nextPhase)?.name || 'earlier stage'}`,
        'info'
      );
    }

    await updateEvent(selectedEvent.id, updatePayload);
  };

  const handleSkipStage = async (stageId: string | number) => {
    if (!selectedEvent) return;
    if (governanceLocked) {
      showToast(governanceLockMessage, 'error');
      return;
    }

    const roadmap = getRoadmapStages(stages);
    const stageIndex = roadmap.findIndex((s) => String(s.id) === String(stageId));
    if (stageIndex < 0) return;

    const existingSkipped = [
      ...((selectedEvent.skippedStages as string[] | undefined) || []),
    ];
    const stageKey = String(stageId);
    if (!existingSkipped.includes(stageKey)) {
      existingSkipped.push(stageKey);
    }

    const nextPhase = resolvePhaseAfterStage(stages, stageId);
    await updateEvent(selectedEvent.id, {
      skippedStages: existingSkipped,
      phase: nextPhase,
    });
    setActiveStageId(nextPhase);
    setSkipPromptStageId(null);
    setSkipPromptAction(null);
    clearSkipHoverTimer();

    const stageName = roadmap[stageIndex]?.name || 'stage';
    if (nextPhase === 'completed') {
      showToast(`Skipped ${stageName} — initiative completed`, 'success');
    } else {
      const nextName = stages.find((s) => String(s.id) === nextPhase)?.name;
      showToast(`Skipped ${stageName}${nextName ? ` — now on ${nextName}` : ''}`, 'info');
    }
  };

  const handleUnskipStage = async (stageId: string | number) => {
    if (!selectedEvent) return;
    if (governanceLocked) {
      showToast(governanceLockMessage, 'error');
      return;
    }

    const stageKey = String(stageId);
    const existingSkipped = (
      (selectedEvent.skippedStages as string[] | undefined) || []
    ).filter((id) => id !== stageKey);

    const nextPhase = resolvePhaseAfterUnskip(
      { ...selectedEvent, skippedStages: existingSkipped },
      stages,
      initiativeTasks,
      stageId
    );

    await updateEvent(selectedEvent.id, {
      skippedStages: existingSkipped,
      phase: nextPhase,
    });
    setActiveStageId(nextPhase);
    setSkipPromptStageId(null);
    setSkipPromptAction(null);
    clearSkipHoverTimer();

    const stageName =
      getRoadmapStages(stages).find((s) => String(s.id) === stageKey)?.name || 'stage';
    showToast(`Restored ${stageName}`, 'info');
  };

  const handleStepMouseEnter = (
    stageId: string | number,
    prompt: { canSkip: boolean; canUnskip: boolean }
  ) => {
    clearSkipHoverTimer();
    if (!prompt.canSkip && !prompt.canUnskip) {
      setSkipPromptStageId(null);
      setSkipPromptAction(null);
      return;
    }
    skipHoverTimerRef.current = setTimeout(() => {
      setSkipPromptStageId(String(stageId));
      setSkipPromptAction(prompt.canUnskip ? 'unskip' : 'skip');
    }, 700);
  };

  const handleStepMouseLeave = () => {
    clearSkipHoverTimer();
    setSkipPromptStageId(null);
    setSkipPromptAction(null);
  };

  const handleUpdateBudget = async (newBudgetValue: number) => {
    if (!selectedEvent) return;
    if (governanceLocked) {
      showToast(governanceLockMessage, 'error');
      return;
    }
    await updateEvent(selectedEvent.id, { budget: newBudgetValue });
    showToast('Budget updated successfully');
  };

  const handleStartEditExpense = (exp: any) => {
    setEditingExpenseId(exp.id);
    setEditExpenseData({
      name: exp.name || '',
      amount: String(exp.amount || ''),
      date: exp.date || '',
      tags: exp.tags || ''
    });
  };

  const handleSaveEditExpense = async (id: string) => {
    if (!selectedEvent) return;
    const amount = parseFloat(editExpenseData.amount);
    if (!editExpenseData.name || isNaN(amount)) {
      showToast('Name and valid Amount are required', 'error');
      return;
    }

    const updatedExpenses = (selectedEvent.expenses || []).map((exp: any) => {
      if (exp.id === id) {
        return {
          ...exp,
          name: editExpenseData.name,
          amount: amount,
          date: editExpenseData.date || '',
          tags: editExpenseData.tags || ''
        };
      }
      return exp;
    });

    const totalSpent = updatedExpenses.reduce((sum: number, exp: any) => sum + exp.amount, 0);

    await updateEvent(selectedEvent.id, {
      expenses: updatedExpenses,
      spent: totalSpent
    });

    setEditingExpenseId(null);
    showToast('Expense updated successfully');
  };

  const handleAddExpense = async () => {
    if (!selectedEvent || !newExpense.name || !newExpense.amount) return;

    const amount = parseFloat(newExpense.amount);
    if (isNaN(amount)) {
      showToast('Please enter a valid amount', 'error');
      return;
    }

    const expense = {
      id: Math.random().toString(36).substr(2, 9),
      name: newExpense.name,
      amount: amount,
      date: newExpense.date || '',
      tags: newExpense.tags || '',
      createdAt: new Date().toISOString()
    };

    const updatedExpenses = [...(selectedEvent.expenses || []), expense];
    const totalSpent = updatedExpenses.reduce((sum: number, exp: any) => sum + exp.amount, 0);

    await updateEvent(selectedEvent.id, {
      expenses: updatedExpenses,
      spent: totalSpent
    });

    setNewExpense({ name: '', amount: '', date: '', tags: '' });
    setIsAddingExpense(false);
    showToast('Expense added');
  };

  const handleRemoveExpense = async (expenseId: string) => {
    if (!selectedEvent) return;
    const expenses = selectedEvent.expenses || [];
    const updatedExpenses = expenses.filter((e: any) => e.id !== expenseId);
    const totalSpent = updatedExpenses.reduce((sum: number, exp: any) => sum + exp.amount, 0);

    await updateEvent(selectedEvent.id, {
      expenses: updatedExpenses,
      spent: totalSpent
    });
    showToast('Expense removed');
  };

  const handleAddCustomField = async () => {
    if (!selectedEvent || !newCustomField.label || !newCustomField.value) return;

    const fieldId = 'custom_' + Math.random().toString(36).substr(2, 5);

    await updateEvent(selectedEvent.id, {
      [fieldId]: newCustomField.value,
      customLabels: {
        ...(selectedEvent.customLabels || {}),
        [fieldId]: newCustomField.label
      }
    });

    setNewCustomField({ label: '', value: '' });
    setIsAddingCustomField(false);
    showToast('Custom field added');
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!selectedEvent) return;
    const taskToDelete = initiativeTasks.find((t: any) => t.id === taskId);
    if (!taskToDelete) return;

    const { collection, addDoc, serverTimestamp } = await import('firebase/firestore');
    await addDoc(collection(db, 'deleted_items'), {
      originalCollection: config.deletedTasksCollection,
      originalId: selectedEvent.id + '_' + taskId,
      data: { ...taskToDelete, [config.parentTaskIdField]: selectedEvent.id },
      deletedAt: serverTimestamp(),
    });

    const updatedTasks = initiativeTasks.filter((t: any) => t.id !== taskId);
    await updateEvent(selectedEvent.id, { detailedTasks: updatedTasks });
  };

  const handleCreateTaskFromModal = async (input: CommandTaskInput) => {
    if (!selectedEvent) return;
    const assigneeLabel = input.assignees
      .map((e) => displayMemberName(e, teamMembers))
      .filter(Boolean)
      .join(', ');
    const newTask = createFullMarketingDetailedTask({
      stageId: activeStageId,
      title: input.title.trim(),
      status: mapColumnToMarketingStatus(input.status),
      description: input.description,
      priority: input.priority,
      department: input.department,
      departments: input.departments,
      assignees: input.assignees,
      owner: assigneeLabel || undefined,
      dueDate: input.dueDate,
      startDate: input.startDate,
      timeEstimate: input.timeEstimate,
      tags: input.tags,
      subtasks: input.subtasks,
      checklist: input.checklist,
      createdBy: userEmail,
      source: 'Internal',
      taskCategoryId: input.taskCategoryId,
      taskCategory: input.taskCategoryId
        ? resolveCategoryName(input.taskCategoryId, taskCategories)
        : input.taskCategory,
    });
    const nextTasks = [...initiativeTasks, newTask];
    await updateEvent(selectedEvent.id, { detailedTasks: nextTasks });
    showToast('Task created', 'success');
  };

  const handlePanelUpdate = async (id: string, patch: Partial<CommandTask>) => {
    try {
      const parsed = parseMarketingTaskId(id);
      if (!parsed) {
        await updateMarketingTask(id, patch, userName);
        return;
      }
      const { status, ...rest } = patch;
      if (status !== undefined) {
        await handleUpdateTask(parsed.taskId, { status });
      }
      if (Object.keys(rest).length > 0) {
        const nextPatch = { ...rest };
        if (nextPatch.taskCategoryId !== undefined) {
          const stageId =
            selectedCommandTask?.source?.stageId ?? activeStageId;
          const stage = stages.find((s) => String(s.id) === String(stageId));
          const cats = categoriesForStep(stage);
          nextPatch.taskCategory = resolveCategoryName(nextPatch.taskCategoryId, cats);
        }
        await updateMarketingTask(id, nextPatch, userName);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handlePanelDelete = async (id: string) => {
    const parsed = parseMarketingTaskId(id);
    if (!parsed) return;
    await handleDeleteTask(parsed.taskId);
    closeTaskPanel();
    showToast('Task deleted', 'success');
  };

  if (!selectedEvent) {
    return (
      <div className={styles.container}>
        <EventList
          entityKind={entityKind}
          onOpenEvent={(id) => {
            setSelectedEventId(id);
            if (onSelect) onSelect(id);
          }}
        />
      </div>
    );
  }

  const stageTasks = initiativeTasks.filter((t: any) => String(t.stageId) === String(activeStageId));
  const stageTaskCategorySuggestions = collectTaskCategorySuggestions(
    initiativeTasks,
    activeStageId,
    taskCategories
  );

  const fireEv = selectedEvent as unknown as Record<string, unknown>;
  const extraFormFields = (formConfig || []).filter(
    (f: { id?: string; label?: string }) =>
      f?.id &&
      !RESERVED_INITIATIVE_IDS.has(String(f.id)) &&
      f.label?.trim().toLowerCase() !== 'online/ offline' &&
      f.label?.trim().toLowerCase() !== 'online/offline' &&
      f.label?.trim().toLowerCase() !== 'channel (online/offline)'
  );
  const phaseLabel =
    stages.find(s => String(s.id) === String(selectedEvent.phase || 'p1'))?.name ||
    String(selectedEvent.phase || 'p1');

  const initiativeOwnerToken = parseInitiativeOwnership(
    selectedEvent.owner,
    selectedEvent.others
  ).owner;
  const initiativeOwnerMember = initiativeOwnerToken
    ? findMemberByToken(initiativeOwnerToken, teamMembers)
    : undefined;
  const initiativeOwnerLabel = initiativeOwnerToken
    ? displayMemberName(
        initiativeOwnerMember?.email || initiativeOwnerToken,
        teamMembers
      )
    : '';

  const commandMonth = (() => {
    const raw = selectedEvent.date || selectedEvent.createdAt;
    if (!raw) return new Date().toISOString().slice(0, 7);
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 7);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();

  return (
    <div className={styles.detailContainer}>
      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        onClose={() => setConfirmConfig({ ...confirmConfig, isOpen: false })}
        onConfirm={confirmConfig.onConfirm}
        danger={true}
      />
      {governanceLocked && (
        <div
          style={{
            marginBottom: 12,
            padding: '12px 16px',
            borderRadius: 10,
            background: governanceRejected
              ? 'var(--red-bg, rgba(239, 68, 68, 0.12))'
              : 'var(--amber-bg, rgba(245, 158, 11, 0.12))',
            border: governanceRejected
              ? '1px solid var(--red-br, rgba(239, 68, 68, 0.35))'
              : '1px solid var(--amber-br, rgba(245, 158, 11, 0.35))',
            color: 'var(--text)',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {governanceRejected
            ? 'Creation request was rejected — this initiative is read-only until a new request is approved.'
            : 'Awaiting privileged approval — editing is locked until this initiative is approved.'}
          {selectedEvent.governanceRejectionNote && (
            <span style={{ display: 'block', marginTop: 6, fontWeight: 500, color: 'var(--text2)' }}>
              Note: {String(selectedEvent.governanceRejectionNote)}
            </span>
          )}
        </div>
      )}
      <div className={styles.redesignHeaderCard} style={{ marginBottom: '12px' }}>
          <div className={styles.headerLeftPart}>
            <button
              className={styles.backBtnIconSquare}
              title="Back"
              onClick={() => {
                const route = resolveBackRoute(searchParams, {
                  externalId,
                  listRoute: config.listRoute,
                });
                if (route) router.push(route);
                else {
                  setSelectedEventId(null);
                  if (onSelect) onSelect(null);
                }
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
            </button>
            <div className={styles.headerCalendarIconBox}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#6366F1" strokeWidth="2.5">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
                <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className={styles.headerInfoGroup}>
              <h2 className={styles.headerEventTitle}>{selectedEvent.name}</h2>
              <div className={styles.headerMetaRow}>
                <span className={styles.metaItem}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a8 8 0 0 0-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 0 0-8-8z" /><circle cx="12" cy="10" r="3" /></svg>
                  {strOrDash(firstNonEmptyStr(fireEv, ['city', 'if4']))}
                </span>
                <span className={styles.metaItem}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                  {formatEventDetailDate(selectedEvent.date)}
                </span>
                <span
                  className={styles.headerOwnerTag}
                  style={
                    initiativeOwnerLabel
                      ? {
                          background:
                            initiativeOwnerMember?.avBg || 'var(--purple-bg)',
                          color: initiativeOwnerMember?.av || 'var(--purple)',
                        }
                      : undefined
                  }
                >
                  {initiativeOwnerLabel || 'Unassigned'}
                </span>
                <span className={styles.statusBadgeUpcoming}>Upcoming</span>
                {entityKind === 'event' && (
                  <span className={styles.headerTypeTag}>
                    {eventModeLabel(resolveEventMode(fireEv))}
                  </span>
                )}
                {entityKind === 'event' && selectedEvent.eventType && (
                  <span className={styles.headerTypeTag}>{selectedEvent.eventType}</span>
                )}
                {entityKind !== 'event' && (selectedEvent.type || config.defaultTypeLabel) && (
                  <span className={styles.headerTypeTag}>{selectedEvent.type || config.entityTag}</span>
                )}
                <span className={styles.headerPhaseTag}>{phaseLabel}</span>
              </div>
            </div>
          </div>
          <div className={styles.headerRightPart} style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            {config.showLumaAnalytics && selectedEvent.eventLink && (
              <a
                href={selectedEvent.eventLink.startsWith('http') ? selectedEvent.eventLink : `https://${selectedEvent.eventLink}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--border, #e5e7eb)',
                  textDecoration: 'none',
                  color: 'inherit',
                  backgroundColor: 'var(--bg-card)',
                }}
              >
                Open in Luma
              </a>
            )}
          </div>
        </div>

      <div className={styles.tabNavigation}>
        <button
          className={`${styles.tabBtn} ${activeTab === 'tasks' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('tasks')}
        >
          Tasks
        </button>
        <button
          className={`${styles.tabBtn} ${activeTab === 'details' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('details')}
        >
          {config.detailsTabLabel}
        </button>
        {config.showLumaAnalytics && (
          <button
            className={`${styles.tabBtn} ${activeTab === 'analytics' ? styles.activeTab : ''}`}
            onClick={() => setActiveTab('analytics')}
          >
            Luma Analytics
          </button>
        )}
        <button
          className={`${styles.tabBtn} ${activeTab === 'budget' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('budget')}
        >
          Budget
        </button>
      </div>

      {activeTab === 'details' && (
        <div className={styles.redesignDetailsContainer}>
          {/* KPI Grid */}

          {/* KPI Grid */}
          {(() => {
            const taskStats = countVisibleEventTasks(initiativeTasks, stages);
            const { total: totalTasks, finished: completedTasks } = taskStats;
            return (
              <div className={styles.redesignKpiGrid}>
                {/* Target KPI */}
                <div className={styles.redesignKpiCard}>
                  <div className={styles.kpiIconWrapper} style={{ backgroundColor: 'var(--purple-bg)', color: 'var(--purple)' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                  </div>
                  <div className={styles.kpiTextGroup}>
                    <span className={styles.kpiLabel}>Target KPI</span>
                    {(() => {
                      const val = strOrDash(selectedEvent.targetKpi);
                      const valClass = val.length > 20 ? `${styles.kpiValue} ${styles.kpiValueXLong}` : val.length > 10 ? `${styles.kpiValue} ${styles.kpiValueLong}` : styles.kpiValue;
                      return <span className={valClass}>{val}</span>;
                    })()}
                    <span className={styles.kpiSubtext}>community</span>
                  </div>
                </div>

                {/* Achieved KPI */}
                <div className={styles.redesignKpiCard}>
                  <div className={styles.kpiIconWrapper} style={{ backgroundColor: 'var(--teal-bg)', color: 'var(--teal-l)' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" /></svg>
                  </div>
                  <div className={styles.kpiTextGroup}>
                    <span className={styles.kpiLabel}>Achieved KPI</span>
                    {(() => {
                      const val = strOrDash(selectedEvent.achievedKpi);
                      const valClass = val.length > 20 ? `${styles.kpiValue} ${styles.kpiValueXLong}` : val.length > 10 ? `${styles.kpiValue} ${styles.kpiValueLong}` : styles.kpiValue;
                      return <span className={valClass}>{val}</span>;
                    })()}
                    <span className={styles.kpiSubtext}>community</span>
                  </div>
                </div>

                {/* Tasks Progress */}
                <div className={styles.redesignKpiCard}>
                  <div className={styles.kpiIconWrapper} style={{ backgroundColor: 'var(--amber-bg)', color: 'var(--amber)' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
                  </div>
                  <div className={styles.kpiTextGroup}>
                    <span className={styles.kpiLabel}>Tasks Progress</span>
                    <span className={styles.kpiValue}>{completedTasks}/{totalTasks}</span>
                    <span className={styles.kpiSubtext}>completed</span>
                  </div>
                </div>

                {/* Days Left */}
                <div className={styles.redesignKpiCard}>
                  <div className={styles.kpiIconWrapper} style={{ backgroundColor: 'var(--blue-bg)', color: 'var(--blue)' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                  </div>
                  <div className={styles.kpiTextGroup}>
                    <span className={styles.kpiLabel}>Days Left</span>
                    {(() => {
                      const daysLeftText = getDaysLeft(selectedEvent.date);
                      const parts = daysLeftText.split(' ');
                      const bigValue = parts[0];
                      const subLabel = parts.length > 1 ? parts.slice(1).join(' ') : 'days to go';
                      return (
                        <>
                          <span className={styles.kpiValue}>{bigValue}</span>
                          <span className={styles.kpiSubtext}>{subLabel}</span>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Main Content Grid */}
          <div className={styles.redesignMainGrid}>
            {/* Left Column: Event Details */}
            <div className={styles.redesignDetailsCard} onClick={handleDetailFieldActivate}>
              <div className={styles.redesignCardHeader}>
                <span className={styles.redesignCardTitle}>Event Details</span>
                <div style={{ display: 'flex', gap: '12px' }}>
                  {isEditing ? (
                    <>
                      <button className={styles.redesignCancelBtn} onClick={() => { setIsEditing(false); setInlineField(null); }}>Cancel</button>
                      <button className={styles.redesignSaveBtn} onClick={handleSaveEdit}>Save All</button>
                    </>
                  ) : (
                    <>
                      <button className={styles.redesignDeleteBtn} onClick={handleDeleteEvent}>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                        Delete Event
                      </button>
                      <button className={styles.redesignEditBtn} onClick={handleOpenEdit}>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                        Edit Event
                      </button>
                    </>
                  )}
                </div>
              </div>
              {(() => {
                const cityField = findFormField(formConfig, 'if4', [
                  'location (city)',
                  'location',
                ]);
                const currentCity = String(
                  editFormData.city || firstNonEmptyStr(fireEv, ['city', 'if4']) || ''
                ).trim();
                const cityOptions = resolveConfiguredOptions(
                  formConfig,
                  'if4',
                  ['location (city)', 'location'],
                  currentCity
                );
                const cityIsDropdown =
                  cityField?.type === 'dropdown' || cityOptions.length > 0;

                const eventTypeField = formConfig.find((f: any) => f.id === 'eventType' || f.label?.toLowerCase() === 'type of event');
                const initiativePool = events.map((e: Record<string, unknown>) => ({
                  raw: e,
                })) as { raw: Record<string, unknown> }[];
                const fundingOptions = getFundingOptions(formConfig, initiativePool as any);
                const audienceOptions = getAudienceOptions(formConfig, initiativePool as any);
                const eventModeOptions = getChannelOptions(formConfig, initiativePool as any);
                const eventTypeOptions = eventTypeField ? (eventTypeField.options || []) : ['Workshop', 'Talk', 'Meetup'];

                return (
                  <div className={styles.redesignFieldsContainer}>
                    {/* Event Name — edit in task sidebar when a task is open, or via full Edit mode */}
                    <div className={styles.redesignFieldRow} {...(isEditing ? editableFieldRowProps('name') : {})}>
                      <span className={styles.redesignFieldLabel}>Event Name</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {isEditing ? (
                          <input
                            className={styles.redesignFieldInput}
                            value={editFormData.name || ''}
                            onChange={e => setEditFormData({ ...editFormData, name: e.target.value })}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(selectedEvent.name)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Date */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('date')}>
                      <span className={styles.redesignFieldLabel}>Date</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'date') ? (
                          <input
                            type="date"
                            className={styles.redesignFieldInput}
                            autoFocus={inlineField === 'date'}
                            value={editFormData.date || ''}
                            onChange={e => setEditFormData({ ...editFormData, date: e.target.value })}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {formatEventDetailDate(selectedEvent.date)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Location */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('city')}>
                      <span className={styles.redesignFieldLabel}>{cityField?.label || 'Location'}</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'city') ? (
                          cityIsDropdown ? (
                          <select
                            className={styles.redesignFieldSelect}
                            autoFocus={inlineField === 'city'}
                            value={editFormData.city || ''}
                            onChange={e => {
                              const v = e.target.value;
                              setEditFormData({ ...editFormData, city: v });
                              if (!isEditing && inlineField === 'city' && selectedEvent) {
                                void (async () => {
                                  await updateEvent(selectedEvent.id, { city: v, if4: v });
                                  setInlineField(null);
                                  showToast('Updated');
                                })();
                              }
                            }}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                            }}
                          >
                            <option value="">Select Location...</option>
                            {cityOptions.map(city => (
                              <option key={city} value={city}>{city}</option>
                            ))}
                          </select>
                          ) : (
                          <input
                            className={styles.redesignFieldInput}
                            autoFocus={inlineField === 'city'}
                            value={editFormData.city || ''}
                            onChange={e => setEditFormData({ ...editFormData, city: e.target.value })}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            }}
                          />
                          )
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(firstNonEmptyStr(fireEv, ['city', 'if4']))}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Collaborations */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('collaborations')}>
                      <span className={styles.redesignFieldLabel}>Collaborations</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'collaborations') ? (
                          <input
                            className={styles.redesignFieldInput}
                            autoFocus={inlineField === 'collaborations'}
                            value={editFormData.collaborations || ''}
                            onChange={e => setEditFormData({ ...editFormData, collaborations: e.target.value })}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(firstNonEmptyStr(fireEv, ['collaborations', 'if1']))}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Online/Offline */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('eventMode')}>
                      <span className={styles.redesignFieldLabel}>Channel (Online/Offline)</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'eventMode') ? (
                          <SelectDropdown
                            size="compact"
                            value={resolveEventMode({
                              eventMode: editFormData.eventMode,
                            })}
                            options={eventModeOptions.map((opt) => ({
                              value: opt.toLowerCase(),
                              label: opt,
                            }))}
                            onChange={(v) => {
                              setEditFormData({ ...editFormData, eventMode: v });
                              if (!isEditing && inlineField === 'eventMode' && selectedEvent) {
                                void (async () => {
                                  await updateEvent(selectedEvent.id, { eventMode: v });
                                  setInlineField(null);
                                  showToast('Updated');
                                })();
                              }
                            }}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {eventModeLabel(resolveEventMode(fireEv))}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Funding */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('funding')}>
                      <span className={styles.redesignFieldLabel}>Funding</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'funding') ? (
                          <SelectDropdown
                            size="compact"
                            value={editFormData.funding || 'Self-funded'}
                            options={fundingOptions.map((opt) => ({ value: opt, label: opt }))}
                            onChange={(v) => {
                              setEditFormData({ ...editFormData, funding: v });
                              if (!isEditing && inlineField === 'funding' && selectedEvent) {
                                void (async () => {
                                  await updateEvent(selectedEvent.id, { funding: v });
                                  setInlineField(null);
                                  showToast('Updated');
                                })();
                              }
                            }}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {resolveFunding(fireEv, formConfig, initiativePool as any)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Audience */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('audience')}>
                      <span className={styles.redesignFieldLabel}>Audience</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'audience') ? (
                          <SelectDropdown
                            size="compact"
                            value={editFormData.audience || 'Open'}
                            options={audienceOptions.map((opt) => ({ value: opt, label: opt }))}
                            onChange={(v) => {
                              setEditFormData({ ...editFormData, audience: v });
                              if (!isEditing && inlineField === 'audience' && selectedEvent) {
                                void (async () => {
                                  await updateEvent(selectedEvent.id, { audience: v });
                                  setInlineField(null);
                                  showToast('Updated');
                                })();
                              }
                            }}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {resolveAudience(fireEv, formConfig, initiativePool as any)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Speakers */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('speakers')}>
                      <span className={styles.redesignFieldLabel}>Speakers</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'speakers') ? (
                          <input
                            className={styles.redesignFieldInput}
                            autoFocus={inlineField === 'speakers'}
                            value={editFormData.speakers || ''}
                            onChange={e => setEditFormData({ ...editFormData, speakers: e.target.value })}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            }}
                            placeholder="e.g. John Doe, Jane Smith"
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(selectedEvent.speakers)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Type of Event */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('eventType')}>
                      <span className={styles.redesignFieldLabel}>Type of Event</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'eventType') ? (
                          <SelectDropdown
                            size="compact"
                            value={editFormData.eventType || ''}
                            placeholder="Select type…"
                            options={[
                              ...eventTypeOptions.map((opt: string) => ({
                                value: opt,
                                label: opt,
                              })),
                            ]}
                            onChange={(v) => {
                              setEditFormData({ ...editFormData, eventType: v });
                              if (!isEditing && inlineField === 'eventType' && selectedEvent) {
                                void (async () => {
                                  await updateEvent(selectedEvent.id, { eventType: v });
                                  setInlineField(null);
                                  showToast('Updated');
                                })();
                              }
                            }}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(selectedEvent.eventType)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Event Link */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('eventLink')}>
                      <span className={styles.redesignFieldLabel}>Event Link</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'eventLink') ? (
                          <input
                            className={styles.redesignFieldInput}
                            autoFocus={inlineField === 'eventLink'}
                            value={editFormData.eventLink || ''}
                            onChange={e => setEditFormData({ ...editFormData, eventLink: e.target.value })}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {selectedEvent.eventLink ? (
                              <a
                                href={selectedEvent.eventLink.startsWith('http') ? selectedEvent.eventLink : `https://${selectedEvent.eventLink}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.redesignLink}
                                onClick={e => e.stopPropagation()}
                              >
                                {selectedEvent.eventLink}
                              </a>
                            ) : '—'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Owner */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('owner')}>
                      <span className={styles.redesignFieldLabel}>Owner</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'owner') ? (
                          <SelectDropdown
                            size="compact"
                            value={editFormData.owner || ''}
                            placeholder="Select owner…"
                            options={teamMembers.map((m) => ({
                              value: m.name,
                              label: m.name,
                            }))}
                            onChange={(v) => {
                              setEditFormData({ ...editFormData, owner: v });
                              if (!isEditing && inlineField === 'owner' && selectedEvent) {
                                void (async () => {
                                  await updateEvent(selectedEvent.id, { owner: v, if8: v });
                                  setInlineField(null);
                                  showToast('Updated');
                                })();
                              }
                            }}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(
                              parseInitiativeOwnership(selectedEvent.owner, selectedEvent.others).owner
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Others */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('others')}>
                      <span className={styles.redesignFieldLabel}>Others</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {isEditing || inlineField === 'others' ? (
                          <MultiSelectDropdown
                            size="compact"
                            values={editFormData.others || []}
                            placeholder="Select others…"
                            options={teamMembers.map((m) => ({
                              value: m.name,
                              label: m.name,
                            }))}
                            onChange={(next) => {
                              setEditFormData({ ...editFormData, others: next });
                              if (!isEditing && inlineField === 'others' && selectedEvent) {
                                void (async () => {
                                  await updateEvent(selectedEvent.id, { others: next });
                                  showToast('Updated');
                                })();
                              }
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {formatOthersLabel(
                              parseInitiativeOwnership(selectedEvent.owner, selectedEvent.others).others
                            ) || '—'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Extra Form Fields */}
                    {extraFormFields.map((f: { id: string; label: string; type?: string; options?: string[] }) => (
                      <div key={f.id} className={styles.redesignFieldRow} {...editableFieldRowProps(f.id)}>
                        <span className={styles.redesignFieldLabel}>{f.label}</span>
                        <div className={styles.redesignFieldValueWrap}>
                          {(isEditing || inlineField === f.id) ? (
                            f.type === 'textarea' ? (
                              <textarea
                                className={styles.redesignFieldTextarea}
                                rows={2}
                                autoFocus={inlineField === f.id}
                                value={String(editFormData[f.id] ?? '')}
                                onChange={e => setEditFormData({ ...editFormData, [f.id]: e.target.value })}
                                onBlur={() => {
                                  if (!isEditing && inlineField) void commitInline();
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'Escape') cancelInline();
                                }}
                              />
                            ) : f.type === 'dropdown' || f.type === 'select' ? (
                              <SelectDropdown
                                size="compact"
                                value={String(editFormData[f.id] ?? '')}
                                placeholder="Select…"
                                options={(f.options || []).map((opt: string) => ({
                                  value: opt,
                                  label: opt,
                                }))}
                                onChange={(v) =>
                                  setEditFormData({ ...editFormData, [f.id]: v })
                                }
                                onBlur={() => {
                                  if (!isEditing && inlineField) void commitInline();
                                }}
                              />
                            ) : (
                              <input
                                className={styles.redesignFieldInput}
                                autoFocus={inlineField === f.id}
                                value={String(editFormData[f.id] ?? '')}
                                onChange={e => setEditFormData({ ...editFormData, [f.id]: e.target.value })}
                                onBlur={() => {
                                  if (!isEditing && inlineField) void commitInline();
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'Escape') cancelInline();
                                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                }}
                              />
                            )
                          ) : (
                            <span className={styles.redesignFieldValue}>
                              {strOrDash(fireEv[f.id])}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* Custom Labels */}
                    {Object.entries((selectedEvent.customLabels || {}) as Record<string, string>).map(
                      ([fieldId, lbl]) => (
                        <div key={fieldId} className={styles.redesignFieldRow} {...editableFieldRowProps(`cf:${fieldId}`)}>
                          <span className={styles.redesignFieldLabel}>{lbl}</span>
                          <div className={styles.redesignFieldValueWrap}>
                            {(isEditing || inlineField === `cf:${fieldId}`) ? (
                              <input
                                className={styles.redesignFieldInput}
                                autoFocus={inlineField === `cf:${fieldId}`}
                                value={String(editFormData[fieldId] ?? '')}
                                onChange={e =>
                                  setEditFormData({ ...editFormData, [fieldId]: e.target.value })
                                }
                                onBlur={() => {
                                  if (!isEditing && inlineField) void commitInline();
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'Escape') cancelInline();
                                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                }}
                              />
                            ) : (
                              <span className={styles.redesignFieldValue}>
                                {strOrDash(fireEv[fieldId])}
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    )}

                    {/* Target KPI */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('targetKpi')}>
                      <span className={styles.redesignFieldLabel}>Target KPI</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'targetKpi') ? (
                          <input
                            className={styles.redesignFieldInput}
                            autoFocus={inlineField === 'targetKpi'}
                            value={editFormData.targetKpi ?? ''}
                            onChange={e => setEditFormData({ ...editFormData, targetKpi: e.target.value })}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(selectedEvent.targetKpi)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Achieved KPI */}
                    <div className={styles.redesignFieldRow} {...editableFieldRowProps('achievedKpi')}>
                      <span className={styles.redesignFieldLabel}>Achieved KPI</span>
                      <div className={styles.redesignFieldValueWrap}>
                        {(isEditing || inlineField === 'achievedKpi') ? (
                          <input
                            className={styles.redesignFieldInput}
                            autoFocus={inlineField === 'achievedKpi'}
                            value={editFormData.achievedKpi ?? ''}
                            onChange={e => setEditFormData({ ...editFormData, achievedKpi: e.target.value })}
                            onBlur={() => {
                              if (!isEditing && inlineField) void commitInline();
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Escape') cancelInline();
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            }}
                          />
                        ) : (
                          <span className={styles.redesignFieldValue}>
                            {strOrDash(selectedEvent.achievedKpi)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Collaborators section removed */}

          {/* Description */}
          <div className={styles.descriptionSectionRedesign}>
            <div className={styles.descriptionTextPart}>
              <div className={styles.redesignCardHeader} style={{ padding: 0, border: 'none', marginBottom: '16px' }}>
                <span className={styles.redesignCardTitle}>Event Description</span>
              </div>
              {(isEditing || inlineField === 'description') ? (
                <textarea
                  className={styles.redesignDescriptionTextarea}
                  autoFocus={inlineField === 'description'}
                  value={typeof editFormData.description === 'string' ? editFormData.description : ''}
                  onChange={e => setEditFormData({ ...editFormData, description: e.target.value })}
                  onBlur={() => {
                    if (!isEditing && inlineField) void commitInline();
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Escape') cancelInline();
                  }}
                  placeholder="Enter event description..."
                />
              ) : (
                <div
                  className={styles.descriptionTextContent}
                  onClick={handleDescriptionSectionActivate}
                  title="Click to edit"
                >
                  {(() => {
                    const eventDescription = pickDesc(fireEv);
                    if (!eventDescription) return <span className={styles.descriptionEmpty}>No description yet. Click to add.</span>;
                    return isReadMoreOpen
                      ? eventDescription
                      : eventDescription.slice(0, 300) + (eventDescription.length > 300 ? '…' : '');
                  })()}
                  {!isEditing && inlineField !== 'description' && pickDesc(fireEv).length > 300 && (
                    <button className={styles.readMoreBtn} onClick={(e) => { e.stopPropagation(); setIsReadMoreOpen(!isReadMoreOpen); }}>
                      {isReadMoreOpen ? 'Read less' : 'Read more'}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className={styles.descriptionGraphicPart}>
              <svg viewBox="0 0 200 120" fill="none" className={styles.celebrationSvg}>
                <path d="M20 70 C 40 40, 80 40, 100 70 S 160 100, 180 70" stroke="#EEF2FF" strokeWidth="4" strokeLinecap="round" />
                <circle cx="50" cy="40" r="12" fill="#EEF2FF" />
                <circle cx="150" cy="50" r="16" fill="#EEF2FF" />
                <circle cx="100" cy="30" r="8" fill="#E0E7FF" />
                <path d="M40 85 C 40 70, 60 70, 60 85" fill="#E0E7FF" />
                <path d="M135 95 C 135 75, 165 75, 165 95" fill="#E0E7FF" />
              </svg>
            </div>
          </div>

          {/* Feedback & Learnings */}
          <div className={styles.feedbackLearningsSection}>
            {/* Feedback from Google */}
            <div className={styles.feedbackBox} onClick={handleFeedbackSectionActivate}>
              <div className={styles.redesignCardHeader} style={{ padding: 0, border: 'none', marginBottom: '16px' }}>
                <span className={styles.redesignCardTitle}>Feedback from Google</span>
              </div>
              {(isEditing || inlineField === 'googleFeedback') ? (
                <textarea
                  className={styles.redesignFieldTextareaNormalBorder}
                  autoFocus={inlineField === 'googleFeedback'}
                  value={typeof editFormData.googleFeedback === 'string' ? editFormData.googleFeedback : ''}
                  onChange={e => setEditFormData({ ...editFormData, googleFeedback: e.target.value })}
                  onBlur={() => {
                    if (!isEditing && inlineField) void commitInline();
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Escape') cancelInline();
                  }}
                  placeholder="Enter feedback from Google..."
                  rows={4}
                />
              ) : (
                <div className={styles.feedbackContent}>
                  {selectedEvent.googleFeedback ? (
                    selectedEvent.googleFeedback
                  ) : (
                    <span className={styles.descriptionEmpty}>No feedback yet. Click to add.</span>
                  )}
                </div>
              )}
            </div>

            {/* Learning from this event */}
            <div className={styles.learningsBox} onClick={handleLearningsSectionActivate}>
              <div className={styles.redesignCardHeader} style={{ padding: 0, border: 'none', marginBottom: '16px' }}>
                <span className={styles.redesignCardTitle}>Learning from this event</span>
              </div>
              {(isEditing || inlineField === 'eventLearnings') ? (
                <textarea
                  className={styles.redesignFieldTextareaNormalBorder}
                  autoFocus={inlineField === 'eventLearnings'}
                  value={typeof editFormData.eventLearnings === 'string' ? editFormData.eventLearnings : ''}
                  onChange={e => setEditFormData({ ...editFormData, eventLearnings: e.target.value })}
                  onBlur={() => {
                    if (!isEditing && inlineField) void commitInline();
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Escape') cancelInline();
                  }}
                  placeholder="Enter learnings from this event..."
                  rows={4}
                />
              ) : (
                <div className={styles.learningsContent}>
                  {selectedEvent.eventLearnings ? (
                    selectedEvent.eventLearnings
                  ) : (
                    <span className={styles.descriptionEmpty}>No learnings yet. Click to add.</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Resources & Documents */}
          <div className={styles.resourcesSectionRedesign}>
            <div className={styles.resourcesRedesignHdr}>
              <span className={styles.redesignCardTitle}>Resources & Documents</span>
              <button
                type="button"
                className={styles.redesignAddResourceBtn}
                onClick={() => setIsAddingResourceInline(!isAddingResourceInline)}
              >
                {isAddingResourceInline ? 'Cancel' : '+ Add Resource'}
              </button>
            </div>

            <div className={styles.resourcesRedesignContent}>
              {(selectedEvent.resources || []).length > 0 ? (
                <div className={styles.resourcesRedesignList}>
                  {(selectedEvent.resources || []).map((res: any) => (
                    <div key={res.id} className={styles.resourceItemPremium}>
                      <div className={styles.resIconPremium}>{getResourceIcon(res.url)}</div>
                      <div className={styles.resInfoPremium}>
                        <div className={styles.resNamePremium}>{res.name}</div>
                        <a href={res.url} target="_blank" rel="noopener noreferrer" className={styles.resUrlPremium}>{res.url}</a>
                      </div>
                      <div className={styles.resActionsPremium}>
                        <a href={res.url} target="_blank" rel="noopener noreferrer" className={styles.resExternalLink}>
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                        </a>
                        <button className={styles.resDeleteBtnPremium} onClick={() => handleRemoveResource(res.id)}>
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={styles.resourcesRedesignEmpty}>
                  <div className={styles.resourcesRedesignEmptyIcon}>
                    <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    </svg>
                  </div>
                  <div className={styles.resourcesRedesignEmptyText}>No resources yet.</div>
                  <div className={styles.resourcesRedesignEmptySubtext}>Upload resources and documents related to this event.</div>
                </div>
              )}

              {isAddingResourceInline && (
                <div className={styles.redesignAddResourceForm}>
                  <input
                    placeholder="Resource Name"
                    className={styles.redesignFieldInput}
                    value={newResource.name}
                    onChange={e => setNewResource({ ...newResource, name: e.target.value })}
                  />
                  <input
                    placeholder="URL"
                    className={styles.redesignFieldInput}
                    value={newResource.url}
                    onChange={e => setNewResource({ ...newResource, url: e.target.value })}
                  />
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
                    <button type="button" className={styles.inlineResCancelBtn} onClick={() => setIsAddingResourceInline(false)}>Cancel</button>
                    <button type="button" className={styles.inlineResAddBtn} onClick={handleAddResource}>Add</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'tasks' && selectedEvent && (
        <EventRoadmapTab
          eventName={selectedEvent.name}
          stages={stages}
          initiativeTasks={initiativeTasks}
          selectedEvent={selectedEvent}
          teamMembers={teamMembers}
          selectedStageId={activeStageId}
          onSelectStage={setActiveStageId}
          onOpenTask={openTaskPanel}
          onUpdateTask={handleUpdateTask}
          onAddTask={() => setCreateTaskOpen(true)}
          governanceLocked={governanceLocked}
        />
      )}

      {false && activeTab === 'tasks' && (
        <div className={styles.tasksTabContainer}>
          <div className={styles.stageTimelineStrip}>
            {(() => {
              const currentStage = stages.find((s) => String(s.id) === String(activeStageId));
              return (
                <div className={styles.activeStageBlock}>
                  <span className={styles.activeStageLabel}>Active Stage</span>
                  <span className={styles.activeStagePill}>
                    <span className={styles.activeStageDot} />
                    {currentStage?.name}
                  </span>
                </div>
              );
            })()}

            {(() => {
              const todayStr = getTodayYMD();
              const roadmapStages = getRoadmapStages(stages);

              return (
                <div className={styles.roadmapSteps}>
                  {roadmapStages.map((stage, idx) => {
                    const isActive = String(activeStageId) === String(stage.id);
                    const stageTasks = (initiativeTasks || []).filter(
                      (t: any) => String(t.stageId) === String(stage.id)
                    );
                    const progress = getStageConnectorProgress(
                      selectedEvent,
                      stage.id,
                      initiativeTasks
                    );
                    const stageComplete = isStageComplete(
                      selectedEvent,
                      stage.id,
                      initiativeTasks
                    );
                    const isSkippedStage = isStageVisuallySkipped(
                      selectedEvent,
                      stage.id,
                      initiativeTasks
                    );
                    const isCompleted = stageComplete && !isSkippedStage;
                    const explicitlySkipped = isStageExplicitlySkipped(
                      selectedEvent,
                      stage.id
                    );
                    const canSkipStage = !stageComplete && !governanceLocked;
                    const canUnskipStage = explicitlySkipped && !governanceLocked;

                    const deadlineStr = selectedEvent.stageDeadlines?.[stage.id];
                    const isStageIncomplete =
                      stageTasks.length > 0 &&
                      stageTasks.some((t: any) => !isTaskFinishedStatus(t.status));
                    const isOverdue =
                      !!deadlineStr && deadlineStr < todayStr && isStageIncomplete;

                    return (
                      <div
                        key={stage.id}
                        className={`${styles.step} ${isActive ? styles.activeStep : ''} ${isCompleted ? styles.completedStep : ''} ${isSkippedStage ? styles.skippedStep : ''} ${isOverdue ? styles.overdueStep : ''}`}
                        onClick={() => setActiveStageId(stage.id)}
                        onMouseEnter={() =>
                          handleStepMouseEnter(stage.id, { canSkip: canSkipStage, canUnskip: canUnskipStage })
                        }
                        onMouseLeave={handleStepMouseLeave}
                      >
                        {idx < roadmapStages.length - 1 && (
                          <div className={styles.stepConnector}>
                            <div
                              className={styles.stepConnectorFill}
                              style={{
                                width: `${progress * 100}%`,
                                backgroundColor: isOverdue ? '#ef4444' : undefined,
                              }}
                            />
                          </div>
                        )}
                        <div className={styles.stepCircle}>
                          {stageComplete ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                          ) : (
                            stage.icon as React.ReactNode
                          )}
                          {skipPromptStageId === String(stage.id) && skipPromptAction ? (
                            <button
                              type="button"
                              className={
                                skipPromptAction === 'unskip'
                                  ? styles.unskipStageBtn
                                  : styles.skipStageBtn
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                if (skipPromptAction === 'unskip') {
                                  void handleUnskipStage(stage.id);
                                } else {
                                  void handleSkipStage(stage.id);
                                }
                              }}
                            >
                              {skipPromptAction === 'unskip' ? 'Unskip step' : 'Skip step'}
                            </button>
                          ) : null}
                        </div>
                        <div className={styles.stepLabel} title={stage.name}>
                          {shortStageLabel(stage)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {(() => {
              const taskStats = countVisibleEventTasks(initiativeTasks, stages);
              const { total: totalTasks, finished: completedTasks, percent: overallProgress } = taskStats;
              return (
                <div className={styles.eventTimelineProgress}>
                  <div className={styles.eventTimelineProgressBar}>
                    <div className={styles.eventTimelineProgressFill} style={{ width: `${overallProgress}%` }} />
                  </div>
                  <span className={styles.eventTimelineDonePercent}>{overallProgress}% Done</span>
                  <span className={styles.eventTimelineTaskBadge}>{completedTasks}/{totalTasks} Tasks</span>
                </div>
              );
            })()}
          </div>

          <div className={styles.tasksArea}>
            <div className={styles.tasksMain}>
            <div className={styles.tasksHdr}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div className={styles.tasksTitle}>
                  {stages.find(s => s.id === activeStageId)?.name} Tasks
                </div>
                {(() => {
                  const activeStageDeadlineStr = selectedEvent.stageDeadlines?.[activeStageId];
                  if (!activeStageDeadlineStr) return null;
                  const todayStr = getTodayYMD();
                  const activeStageTasks = (initiativeTasks || []).filter((t: any) => String(t.stageId) === String(activeStageId));
                  const isActiveStageIncomplete = activeStageTasks.length > 0 && activeStageTasks.some((t: any) => {
                    const s = t.status.toLowerCase();
                    return s !== 'done' && s !== 'skipped';
                  });
                  const isActiveStageOverdue = activeStageDeadlineStr < todayStr && isActiveStageIncomplete;
                  return (
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        color: isActiveStageOverdue ? '#ef4444' : 'var(--text3)'
                      }}
                    >
                      Step Deadline: {formatEventDateDMY(activeStageDeadlineStr)}
                    </div>
                  );
                })()}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 700, color: 'var(--text2)' }}>
                  <span>Deadline:</span>
                  {(() => {
                    const activeStageDeadlineStr = selectedEvent.stageDeadlines?.[activeStageId];
                    const todayStr = getTodayYMD();
                    const activeStageTasks = (initiativeTasks || []).filter((t: any) => String(t.stageId) === String(activeStageId));
                    const isActiveStageIncomplete = activeStageTasks.length > 0 && activeStageTasks.some((t: any) => {
                      const s = t.status.toLowerCase();
                      return s !== 'done' && s !== 'skipped';
                    });
                    const isActiveStageOverdue = !!activeStageDeadlineStr && activeStageDeadlineStr < todayStr && isActiveStageIncomplete;

                    return (
                      marketingCanEditDeadlines ? (
                      <input
                        type="date"
                        className={styles.premiumDateInput}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '6px',
                          border: isActiveStageOverdue ? '1px solid #ef4444' : '1px solid var(--border)',
                          background: isActiveStageOverdue ? 'var(--red-bg)' : 'transparent',
                          color: isActiveStageOverdue ? '#ef4444' : 'inherit',
                          fontSize: '11px',
                          fontWeight: 700
                        }}
                        value={activeStageDeadlineStr || ''}
                        onChange={async (e) => {
                          if (governanceLocked) {
                            showToast(governanceLockMessage, 'error');
                            return;
                          }
                          const updatedDeadlines = {
                            ...(selectedEvent.stageDeadlines || {}),
                            [activeStageId]: e.target.value
                          };
                          await updateEvent(selectedEvent.id, { stageDeadlines: updatedDeadlines });
                        }}
                      />
                      ) : (
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>
                          {activeStageDeadlineStr || '—'}
                        </span>
                      )
                    );
                  })()}
                </div>
                <button
                  className={styles.addTaskBtn}
                  onClick={() => setCreateTaskOpen(true)}
                  disabled={governanceLocked}
                  style={governanceLocked ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                >
                  + Add Task
                </button>
              </div>
            </div>

            <div className={styles.stageCategoryList}>
              {(() => {
                const grouped = groupTasksByCategoryId(stageTasks, taskCategories);

                const renderTaskRow = (task: any, isFinished: boolean) => {
                  // Legacy tasks store a plain-name owner; tasks assigned via the
                  // detail panel instead populate assignees[] with an email.
                  const fallbackAssignee =
                    task.owner || (Array.isArray(task.assignees) ? task.assignees[0] : '') || '';
                  let assigneeDisplay = fallbackAssignee;
                  if (fallbackAssignee && !task.owner) {
                    const member = findMemberByToken(fallbackAssignee, teamMembers);
                    const resolved = displayMemberName(member?.email || fallbackAssignee, teamMembers);
                    assigneeDisplay = resolved.includes('@') ? resolved.split('@')[0] : resolved;
                  }

                  return (
                    <StageBoardTaskRow
                      key={task.id}
                      task={task}
                      isFinished={isFinished}
                      assigneeDisplay={assigneeDisplay}
                      users={users}
                      onOpen={openTaskPanel}
                      onDelete={(id) =>
                        setConfirmConfig({
                          isOpen: true,
                          title: 'Delete Task',
                          message: 'Are you sure you want to delete this task?',
                          onConfirm: () => handleDeleteTask(id),
                        })
                      }
                      onUpdate={handleUpdateTask}
                      onAddResource={(id) => {
                        setActiveTaskId(id);
                        setIsTaskResourcesModalOpen(true);
                      }}
                    />
                  );
                };

                return grouped.map((group) => {
                  const sortedTasks = sortTasksActiveFirst(group.tasks);
                  const owner =
                    resolveCategoryOwner(
                      group.categoryId,
                      taskCategories,
                      selectedEvent as MarketingParent
                    ) || group.owner || '';
                  const ownerMember = owner
                    ? findMemberByToken(owner, teamMembers)
                    : undefined;
                  const ownerLabel = owner
                    ? displayMemberName(
                        ownerMember?.email || owner,
                        teamMembers
                      )
                    : 'Unassigned';

                  return (
                    <section key={group.categoryId} className={styles.stageCategoryGroup}>
                      <header className={styles.stageCategoryHeaderRow}>
                        <h4 className={styles.stageCategoryHeader}>{group.name}</h4>
                        <div
                          className={styles.categoryOwnerPill}
                          title={`Category owner (default from configuration: ${
                            taskCategories.find((c) => c.id === group.categoryId)?.owner ||
                            'Unassigned'
                          })`}
                        >
                          <div className={styles.cardAssigneePillInner}>
                            <div
                              className={`${styles.pillIconCircle} ${styles.categoryColumnOwnerAvatar}`}
                            >
                              {owner ? getInitials(ownerLabel) : '?'}
                            </div>
                            <span className={styles.categoryColumnOwnerName}>
                              {owner ? ownerLabel : 'Assign owner...'}
                            </span>
                            <svg
                              className={styles.pillChevron}
                              viewBox="0 0 24 24"
                              width="12"
                              height="12"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                          <select
                            className={styles.categoryOwnerSelect}
                            value={owner || ''}
                            onChange={(e) =>
                              void handleCategoryOwnerChange(
                                group.categoryId,
                                e.target.value
                              )
                            }
                          >
                            <option value="">Unassigned</option>
                            {users.map((u) => (
                              <option
                                key={u.id}
                                value={u.displayName || u.email || u.name || ''}
                              >
                                {u.displayName || u.name || u.email}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className={styles.stageCategoryColumnLabels}>
                          <span className={styles.priorityLabelCol}>Priority</span>
                          <span className={styles.assigneeLabelCol}>Assignee</span>
                          <span className={styles.statusLabelCol}>Status</span>
                        </div>
                      </header>

                      <div className={styles.stageCategoryTableWrap}>
                        <div className={styles.stageCategoryTable} role="table">
                          <div role="rowgroup">
                            {sortedTasks.map((task) =>
                              renderTaskRow(task, isTaskFinishedStatus(task.status))
                            )}
                          </div>
                        </div>
                      </div>
                    </section>
                  );
                });
              })()}
            </div>
            </div>

            {(() => {
              const isMine = (t: any): boolean => {
                const assignees = Array.isArray(t.assignees) ? t.assignees : [];
                if (userEmail && assignees.some((a: any) => String(a).toLowerCase() === userEmail)) {
                  return true;
                }
                if (t.owner) {
                  if (String(t.owner).toLowerCase() === userEmail) return true;
                  const m = findMemberByToken(String(t.owner), teamMembers);
                  if (m?.email?.toLowerCase() === userEmail) return true;
                }
                return false;
              };
              const currentStageName =
                stages.find((s) => String(s.id) === String(activeStageId))?.name || '';
              const myTasks = stageTasks.filter(isMine);
              const sorted = [...myTasks].sort(
                (a, b) =>
                  Number(isTaskFinishedStatus(a.status)) - Number(isTaskFinishedStatus(b.status))
              );
              const doneCount = myTasks.filter((t: any) => isTaskFinishedStatus(t.status)).length;

              return (
                <aside className={styles.myTasksPanel}>
                  <button
                    type="button"
                    className={styles.myTasksHeader}
                    onClick={() => setMyTasksCollapsed((c) => !c)}
                    aria-expanded={!myTasksCollapsed}
                  >
                    <span className={styles.myTasksTitle}>
                      My Tasks {doneCount}/{myTasks.length}
                    </span>
                    <span className={styles.myTasksChevron} aria-hidden>
                      {myTasksCollapsed ? '▶' : '▼'}
                    </span>
                  </button>

                  {!myTasksCollapsed && (
                    <div className={styles.myTasksList}>
                      {sorted.length === 0 ? (
                        <p className={styles.myTasksEmpty}>
                          No tasks assigned to you in this stage.
                        </p>
                      ) : (
                        sorted.map((t: any) => {
                          const done = isTaskFinishedStatus(t.status);
                          return (
                            <label
                              key={t.id}
                              className={`${styles.myTaskRow} ${done ? styles.myTaskRowDone : ''}`}
                            >
                              <input
                                type="checkbox"
                                className={styles.myTaskCheckbox}
                                checked={done}
                                disabled={governanceLocked}
                                onChange={(e) =>
                                  void handleUpdateTask(t.id, {
                                    status: e.target.checked ? 'done' : 'todo',
                                  })
                                }
                              />
                              <span className={styles.myTaskText}>
                                <span className={styles.myTaskTitle}>
                                  {t.title || t.name || 'Untitled task'}
                                </span>
                                <span className={styles.myTaskStage}>{currentStageName}</span>
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  )}
                </aside>
              );
            })()}
          </div>
        </div>
      )}

      {activeTab === 'budget' && (
        <div className={styles.budgetTabContainer}>
          <div className={styles.budgetHeader}>
            <h3>{config.budgetTabTitle}</h3>
            <div className={styles.budgetSummary}>
              <div className={styles.budgetStat}>
                <span className={styles.budgetStatLabel}>Total Budget</span>
                {isEditingBudget ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                    <input
                      type="number"
                      className={styles.budgetInputInline}
                      value={tempBudget}
                      onChange={e => setTempBudget(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          handleUpdateBudget(parseFloat(String(tempBudget)) || 0);
                          setIsEditingBudget(false);
                        } else if (e.key === 'Escape') {
                          setIsEditingBudget(false);
                        }
                      }}
                      autoFocus
                    />
                    <button
                      className={styles.budgetInlineSaveBtn}
                      onClick={() => {
                        handleUpdateBudget(parseFloat(String(tempBudget)) || 0);
                        setIsEditingBudget(false);
                      }}
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className={styles.budgetStatValue}>
                      {selectedEvent.budget ? `₹${Number(selectedEvent.budget).toLocaleString()}` : '—'}
                    </span>
                    <button
                      className={styles.editBudgetBtn}
                      onClick={() => {
                        setTempBudget(selectedEvent.budget || '');
                        setIsEditingBudget(true);
                      }}
                      title="Edit Budget"
                      style={{ opacity: 0.9 }}
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                    </button>
                  </div>
                )}
              </div>
              <div className={styles.budgetStat}>
                <span className={styles.budgetStatLabel}>Total Spent</span>
                <span className={styles.budgetStatValue}>
                  {selectedEvent.spent ? `₹${Number(selectedEvent.spent).toLocaleString()}` : '₹0'}
                </span>
              </div>
              <div className={styles.budgetStat}>
                <span className={styles.budgetStatLabel}>Remaining</span>
                <span className={`${styles.budgetStatValue} ${(selectedEvent.budget || 0) - (selectedEvent.spent || 0) < 0 ? styles.budgetNegative : ''}`}>
                  {selectedEvent.budget ? `₹${(Number(selectedEvent.budget) - Number(selectedEvent.spent || 0)).toLocaleString()}` : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.budgetMain}>
            <div className={styles.expensesSection}>
              <div className={styles.expensesHeader}>
                <h4>Expenses</h4>
                {!isAddingExpense && (
                  <button className={styles.addExpenseBtn} onClick={() => setIsAddingExpense(true)}>+ Add Expense</button>
                )}
              </div>

              {isAddingExpense && (
                <div className={styles.addExpenseFormContainer}>
                  <div className={styles.addExpenseFormRow}>
                    <input
                      type="text"
                      className={styles.expenseInput}
                      placeholder="Expense name (Required)"
                      value={newExpense.name}
                      onChange={e => setNewExpense({ ...newExpense, name: e.target.value })}
                    />
                    <input
                      type="number"
                      className={styles.expenseInput}
                      placeholder="Amount in ₹ (Required)"
                      value={newExpense.amount}
                      onChange={e => setNewExpense({ ...newExpense, amount: e.target.value })}
                    />
                  </div>
                  <div className={styles.addExpenseFormRow} style={{ marginTop: '10px' }}>
                    <input
                      type="date"
                      className={styles.expenseInput}
                      placeholder="Date (Optional)"
                      value={newExpense.date}
                      onChange={e => setNewExpense({ ...newExpense, date: e.target.value })}
                    />
                    <input
                      type="text"
                      className={styles.expenseInput}
                      placeholder="Tags e.g. marketing, food (Optional)"
                      value={newExpense.tags}
                      onChange={e => setNewExpense({ ...newExpense, tags: e.target.value })}
                    />
                  </div>
                  <div style={{ marginTop: '12px', display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button className={styles.cancelBtn} onClick={() => setIsAddingExpense(false)}>Cancel</button>
                    <button className={styles.saveBtn} onClick={handleAddExpense}>Save Expense</button>
                  </div>
                </div>
              )}

              <div className={styles.expensesList}>
                {(selectedEvent.expenses || []).length === 0 ? (
                  <div className={styles.emptyExpenses}>No expenses tracked yet.</div>
                ) : (
                  (selectedEvent.expenses || []).map((exp: any) => {
                    const isEditingThis = editingExpenseId === exp.id;

                    if (isEditingThis) {
                      return (
                        <div key={exp.id} className={styles.editExpenseItemContainer}>
                          <div className={styles.addExpenseFormRow}>
                            <input
                              type="text"
                              className={styles.expenseInput}
                              placeholder="Expense name"
                              value={editExpenseData.name}
                              onChange={e => setEditExpenseData({ ...editExpenseData, name: e.target.value })}
                            />
                            <input
                              type="number"
                              className={styles.expenseInput}
                              placeholder="Amount (₹)"
                              value={editExpenseData.amount}
                              onChange={e => setEditExpenseData({ ...editExpenseData, amount: e.target.value })}
                            />
                          </div>
                          <div className={styles.addExpenseFormRow} style={{ marginTop: '10px' }}>
                            <input
                              type="date"
                              className={styles.expenseInput}
                              value={editExpenseData.date}
                              onChange={e => setEditExpenseData({ ...editExpenseData, date: e.target.value })}
                            />
                            <input
                              type="text"
                              className={styles.expenseInput}
                              placeholder="Tags"
                              value={editExpenseData.tags}
                              onChange={e => setEditExpenseData({ ...editExpenseData, tags: e.target.value })}
                            />
                          </div>
                          <div style={{ marginTop: '10px', display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                            <button className={styles.cancelBtn} onClick={() => setEditingExpenseId(null)}>Cancel</button>
                            <button className={styles.saveBtn} onClick={() => handleSaveEditExpense(exp.id)}>Update</button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={exp.id} className={styles.expenseItem}>
                        <div className={styles.expenseInfo}>
                          <div className={styles.expenseName}>{exp.name}</div>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap' }}>
                            <span className={styles.expenseDate}>
                              {exp.date ? new Date(exp.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : new Date(exp.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                            {exp.tags && exp.tags.split(',').map((tag: string, index: number) => {
                              const trimmedTag = tag.trim();
                              if (!trimmedTag) return null;
                              return (
                                <span key={index} className={styles.expenseTag}>
                                  {trimmedTag}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                          <div className={styles.expenseAmount}>₹{Number(exp.amount).toLocaleString()}</div>
                          <button className={styles.editExpenseBtnIcon} onClick={() => handleStartEditExpense(exp)} title="Edit expense" style={{ opacity: 0.9 }}>
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                          </button>
                          <button className={styles.removeExpenseBtn} onClick={() => handleRemoveExpense(exp.id)} title="Delete expense" style={{ opacity: 0.9 }}>
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'analytics' && (() => {
        const lumaStats = resolveLumaAnalytics(selectedEvent);
        return (
          <div className={styles.analyticsTabContainer}>
            <div className={styles.analyticsHeader}>
              <div>
                <h3>Luma Analytics</h3>
                <p>Registration and attendance synced from Luma</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text3)' }}>Luma Event ID:</span>
                  {isEditingLumaId ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <input
                        type="text"
                        placeholder="e.g. evt-RzLuuHUK5..."
                        value={tempLumaId}
                        onChange={e => setTempLumaId(e.target.value)}
                        style={{
                          fontSize: '11px',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          width: '180px',
                          background: 'var(--bg2)',
                          color: 'var(--text)'
                        }}
                      />
                      <button
                        style={{
                          background: 'var(--purple, #8b5cf6)',
                          color: '#fff',
                          border: 'none',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          cursor: 'pointer',
                          fontWeight: 600
                        }}
                        onClick={async () => {
                          await updateEvent(selectedEvent.id, {
                            lumaEventId: tempLumaId.trim(),
                            luma: { ...(selectedEvent.luma || {}), lumaEventId: tempLumaId.trim() }
                          });
                          setIsEditingLumaId(false);
                          showToast('Luma ID updated');
                        }}
                      >
                        Save
                      </button>
                      <button
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--text3)',
                          fontSize: '11px',
                          cursor: 'pointer'
                        }}
                        onClick={() => {
                          setTempLumaId(selectedEvent.lumaEventId || '');
                          setIsEditingLumaId(false);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <code className={styles.inlineCode}>
                        {selectedEvent.lumaEventId || 'Not Linked'}
                      </code>
                      <button
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--purple, #8b5cf6)',
                          fontSize: '11px',
                          cursor: 'pointer',
                          padding: 0,
                          fontWeight: 600
                        }}
                        onClick={() => setIsEditingLumaId(true)}
                      >
                        ✏️ Edit
                      </button>
                    </div>
                  )}
                </div>
              </div>
              {lumaStats.lastSyncedAt && (
                <span className={styles.analyticsSyncedAt}>
                  Last synced {new Date(lumaStats.lastSyncedAt).toLocaleString('en-GB', {
                    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            <div className={styles.analyticsKpiRow}>
              <div className={styles.analyticsKpiCard}>
                <div className={styles.analyticsKpiValue}>{lumaStats.approved}</div>
                <div className={styles.analyticsKpiLabel}>Audience going approved</div>
              </div>
              <div className={styles.analyticsKpiCard}>
                <div className={styles.analyticsKpiValue}>{lumaStats.checkedIn}</div>
                <div className={styles.analyticsKpiLabel}>Checked in</div>
              </div>
              <div className={styles.analyticsKpiCard}>
                <div className={styles.analyticsKpiValue}>{lumaStats.totalRegistration}</div>
                <div className={styles.analyticsKpiLabel}>Total registration</div>
              </div>
              <div className={styles.analyticsKpiCard}>
                <div className={styles.analyticsKpiValue}>{lumaStats.pendingApproval}</div>
                <div className={styles.analyticsKpiLabel}>Pending approval</div>
              </div>
            </div>

            <div className={styles.analyticsChartsRow}>
              <div className={styles.analyticsChartPanel}>
                <h4 className={styles.analyticsChartTitle}>Registration status</h4>
                <LumaBreakdownBars
                  items={lumaStats.statusBreakdown}
                  emptyLabel="Sync from Luma to load registration status breakdown."
                />
              </div>
              <div className={styles.analyticsChartPanel}>
                <h4 className={styles.analyticsChartTitle}>UTM tracking links</h4>
                <LumaBreakdownBars
                  items={lumaStats.utmBreakdown}
                  emptyLabel="No custom ?utm_source= tracking links were used for this event."
                />
                <p className={styles.analyticsChartHint}>
                  Only shown when guests registered via a URL with <code>?utm_source=</code>.
                  For page-view Sources and Cities, use Luma Insights.
                </p>
              </div>
            </div>

            <LumaRegistrationSummaryPanel
              eventId={selectedEvent.id}
              lumaEventId={selectedEvent.lumaEventId || selectedEvent.luma?.lumaEventId}
              luma={selectedEvent.luma}
            />

            <div className={styles.analyticsActions}>
              {lumaStats.insightsUrl && (
                <a
                  href={lumaStats.insightsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.analyticsInsightsBtn}
                >
                  Open Luma Insights
                </a>
              )}
              <button
                className={styles.analyticsSyncBtn}
                onClick={handleSyncLuma}
                disabled={isSyncingLuma}
              >
                {isSyncingLuma ? 'Syncing…' : 'Sync from Luma'}
              </button>
            </div>
          </div>
        );
      })()}

      {isTaskResourcesModalOpen && activeTaskId && (
        <div className={styles.modalOverlay} onClick={() => setIsTaskResourcesModalOpen(false)}>
          <div className={styles.modal} style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>Task Resources</h2>
              <button className={styles.closeBtn} onClick={() => setIsTaskResourcesModalOpen(false)}>×</button>
            </div>
            <div className={styles.modalContent}>
              <div className={styles.addResourceForm}>
                <input
                  placeholder="Resource Name"
                  value={newResource.name}
                  onChange={e => setNewResource({ ...newResource, name: e.target.value })}
                />
                <input
                  placeholder="URL"
                  value={newResource.url}
                  onChange={e => setNewResource({ ...newResource, url: e.target.value })}
                />
                <button onClick={() => {
                  if (!newResource.name || !newResource.url) return;
                  const task = initiativeTasks.find((t: any) => t.id === activeTaskId);
                  if (!task) return;
                  const updatedRes = [...(task.resources || []), { id: Date.now().toString(), ...newResource }];
                  handleUpdateTask(activeTaskId, { resources: updatedRes });
                  setNewResource({ name: '', url: '' });
                }}>Add</button>
              </div>

              <div className={styles.resourceList}>
                {(initiativeTasks.find((t: any) => t.id === activeTaskId)?.resources || []).map((res: any) => (
                  <div key={res.id} className={styles.resourceItem}>
                    <div className={styles.resIcon}>{getResourceIcon(res.url)}</div>
                    <div className={styles.resInfo}>
                      <div className={styles.resName}>{res.name}</div>
                      <a href={res.url} target="_blank" rel="noopener noreferrer" className={styles.resUrl}>{res.url}</a>
                    </div>
                    <button
                      className={styles.removeBtn}
                      onClick={() => {
                        const task = initiativeTasks.find((t: any) => t.id === activeTaskId);
                        if (!task) return;
                        const updatedRes = (task.resources || []).filter((r: any) => r.id !== res.id);
                        handleUpdateTask(activeTaskId, { resources: updatedRes });
                      }}
                    >×</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}


      {isResourcesModalOpen && (
        <div className={styles.modalOverlay} onClick={() => setIsResourcesModalOpen(false)}>
          <div className={styles.modal} style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>Event Resources</h2>
              <button className={styles.closeBtn} onClick={() => setIsResourcesModalOpen(false)}>×</button>
            </div>
            <div className={styles.modalContent}>
              <div className={styles.addResourceForm}>
                <input
                  placeholder="Resource Name"
                  value={newResource.name}
                  onChange={e => setNewResource({ ...newResource, name: e.target.value })}
                />
                <input
                  placeholder="URL"
                  value={newResource.url}
                  onChange={e => setNewResource({ ...newResource, url: e.target.value })}
                />
                <button onClick={handleAddResource}>{editingResourceId ? 'Update' : 'Add'}</button>
              </div>

              <div className={styles.resourceList}>
                {(selectedEvent.resources || []).map((res: any) => (
                  <div key={res.id} className={styles.resourceItem}>
                    <div className={styles.resIcon}>{getResourceIcon(res.url)}</div>
                    <div className={styles.resInfo}>
                      <div className={styles.resName}>{res.name}</div>
                      <a href={res.url} target="_blank" rel="noopener noreferrer" className={styles.resUrl}>{res.url}</a>
                    </div>
                    <div className={styles.resActions}>
                      <button onClick={() => handleEditResource(res)}>✏️</button>
                      <button onClick={() => handleRemoveResource(res.id)}>🗑️</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <TaskDetailPanel
        key={selectedCommandTask?.id || 'none'}
        task={selectedCommandTask}
        statusColumns={DEFAULT_STATUS_COLUMNS}
        teamMembers={teamMembers}
        currentUserName={userName}
        canDelete
        onClose={closeTaskPanel}
        onUpdate={handlePanelUpdate}
        onDelete={handlePanelDelete}
        taskCategoryOptions={panelTaskCategories}
        onAddComment={async (taskId, text) => {
          const task = selectedCommandTask;
          if (!task || !isFullMarketingCommandTask(task)) {
            showToast('Comments are only available on marketing tasks', 'info');
            return;
          }
          await addMarketingComment(taskId, text, userName);
        }}
      />

      <TaskCreateModal
        isOpen={createTaskOpen}
        onClose={() => setCreateTaskOpen(false)}
        onSubmit={handleCreateTaskFromModal}
        teamMembers={teamMembers}
        defaultStatus="todo"
        createdBy={userEmail}
        taskCategorySuggestions={stageTaskCategorySuggestions}
      />

      <GovernanceConfirmModal
        isOpen={!!lateCompletionRequest}
        title="Late completion approval required"
        message="This stage deadline has passed. Marking the task complete requires approval from a privileged user."
        confirmLabel="Request approval"
        onClose={() => setLateCompletionRequest(null)}
        onConfirm={async (reason) => {
          if (!lateCompletionRequest || !selectedEvent) return;
          try {
            await createGovernanceRequest({
              type: 'late_completion',
              initiativeKind: entityKind,
              initiativeId: selectedEvent.id,
              requestedBy: userEmail || user?.email || 'unknown',
              reason,
              metadata: {
                taskId: lateCompletionRequest.taskId,
                proposedStatus: lateCompletionRequest.proposedStatus,
                stageId: String(activeStageId),
                initiativeName: selectedEvent.name,
                eventDate: selectedEvent.date,
              },
            });
            showToast('Approval request sent to privileged users', 'info');
            setLateCompletionRequest(null);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Request failed', 'error');
          }
        }}
      />
    </div>
  );
};

export default EventBoard;