'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CommandTask } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberDisplayName, findMemberByToken } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { formatAvengerDisplay } from '@/lib/avengersMode';
import {
  getAssigneeMomentumEvents,
  getAssigneeRankToday,
  getMomentumStreak,
  getTodayPointsLeaderboard,
} from '@/lib/taskMomentumStats';
import { calendarToday } from '@/lib/taskDashboard';
import { useOwnerInitiativeScope } from '@/lib/useOwnerInitiativeScope';
import type { OwnerScopeItem } from '@/lib/ownerInitiativeScope';
import { isSameInitiativeFilter, type InitiativeFilter } from '@/lib/initiativeFilter';
import InitiativeHealthBadge from '@/components/InitiativeHealth/InitiativeHealthBadge';
import TaskMyDayDrawer, { type DrawerTab } from './TaskMyDayDrawer';
import styles from './TaskDailyProgress.module.css';

export interface TaskDashboardStatPill {
  id: string;
  label: string;
  count: number;
  accent: string;
}

export interface TaskDashboardStats {
  total: number;
  statusPills: TaskDashboardStatPill[];
  priorityPills: TaskDashboardStatPill[];
}

interface TaskDailyProgressProps {
  allTasks: CommandTask[];
  /** Logged-in user — drives the "You" leaderboard entry and the My Day drawer. */
  userEmail: string;
  /** Selected/viewed employee (dropdown). Drives points, streak, activity, and initiative chips. */
  viewAsEmail?: string;
  userDisplayName: string;
  teamMembers: TeamMember[];
  onTaskClick: (taskId: string) => void;
  taskStats?: TaskDashboardStats;
  /** Month (YYYY-MM) for the viewed employee's initiative scope. */
  month: string;
  /** Currently active initiative task-filter (highlights the matching chip). */
  selectedInitiativeFilter: InitiativeFilter | null;
  /** Toggle the initiative task-filter — same behavior as the old OwnerInitiativesSection cards. */
  onToggleInitiativeFilter: (item: OwnerScopeItem) => void;
}

const LEADERBOARD_TOP = 3;

/** Neutral fallback + health-derived accent for initiative chips. */
const HEALTH_ACCENT: Record<string, string> = {
  green: 'var(--green, #0e8a62)',
  amber: 'var(--amber, #b86e00)',
  red: 'var(--red, #dc2626)',
};

/** "Fri, 18 July" — compact form (the filter bar already shows the full date). */
function compactDateLabel(): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
}

function avatarInitial(name: string): string {
  return (name.trim()[0] || '?').toUpperCase();
}

export default function TaskDailyProgress({
  allTasks,
  userEmail,
  viewAsEmail,
  userDisplayName,
  teamMembers,
  onTaskClick,
  taskStats,
  month,
  selectedInitiativeFilter,
  onToggleInitiativeFilter,
}: TaskDailyProgressProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('activity');
  const { enabled: avengersEnabled, displayMemberName } = useAvengersMode();

  const openDrawer = (tab: DrawerTab = 'activity') => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  const today = calendarToday();
  const loggedInEmail = userEmail.toLowerCase();
  const viewedEmail = (viewAsEmail || userEmail).toLowerCase();

  // Points / streak / activity follow the selected (viewed) employee.
  const myEvents = useMemo(
    () => getAssigneeMomentumEvents(allTasks, viewedEmail, today),
    [allTasks, viewedEmail, today]
  );
  const myPoints = useMemo(
    () => myEvents.reduce((sum, e) => sum + e.points, 0),
    [myEvents]
  );
  const streak = useMemo(
    () => getMomentumStreak(allTasks, viewedEmail, today),
    [allTasks, viewedEmail, today]
  );

  // Initiative chips (merged from OwnerInitiativesSection) — also follow the viewed employee.
  const { items: initiativeItems } = useOwnerInitiativeScope(
    viewedEmail,
    teamMembers,
    month
  );

  // The expanded chip is the one whose initiative matches the active task-filter, so
  // expand/collapse stays in lockstep with the existing filter (click toggles both).
  const expandedItem = useMemo(
    () =>
      initiativeItems.find((it) =>
        isSameInitiativeFilter(selectedInitiativeFilter, it.initiativeKind, it.parentId)
      ) || null,
    [initiativeItems, selectedInitiativeFilter]
  );
  // Retain the last expanded item so its content stays visible during the collapse animation.
  const [detailItem, setDetailItem] = useState<OwnerScopeItem | null>(null);
  useEffect(() => {
    if (expandedItem) setDetailItem(expandedItem);
  }, [expandedItem]);

  // Leaderboard is always global; "You" is always the logged-in user.
  const leaderboard = useMemo(
    () => getTodayPointsLeaderboard(allTasks, today, LEADERBOARD_TOP),
    [allTasks, today]
  );
  const youRank = useMemo(
    () => getAssigneeRankToday(allTasks, loggedInEmail, today),
    [allTasks, loggedInEmail, today]
  );
  const youInTop = leaderboard.some((e) => e.email.toLowerCase() === loggedInEmail);

  const firstName = useMemo(() => {
    const member = teamMembers.find((m) => m.email.toLowerCase() === loggedInEmail);
    const real = memberDisplayName(userEmail, teamMembers);
    if (avengersEnabled && member?.avengerName) {
      return formatAvengerDisplay(real, member.avengerName, true);
    }
    const fromDisplay = userDisplayName.split(/\s+/)[0];
    if (fromDisplay && fromDisplay !== userEmail) return fromDisplay;
    return real.split(/\s+/)[0] || 'there';
  }, [userDisplayName, userEmail, loggedInEmail, teamMembers, avengersEnabled]);

  const renderLeaderRow = (
    email: string,
    points: number,
    rank: number,
    opts: { isYou?: boolean; highlight?: boolean } = {}
  ) => {
    const { isYou = false, highlight = false } = opts;
    const member = teamMembers.find((m) => m.email.toLowerCase() === email.toLowerCase());
    const realName = displayMemberName(email, teamMembers);
    const name = isYou ? 'You' : realName;
    const initial = isYou ? 'Y' : avatarInitial(realName);
    return (
      <li
        key={isYou ? 'you' : email}
        className={`${styles.lbItem} ${highlight ? styles.lbItemYou : ''}`}
      >
        <span className={styles.lbRank}>{rank}</span>
        <span
          className={styles.lbAvatar}
          style={{
            background: member?.avBg || 'var(--green-bg, #e6f5ef)',
            color: member?.av || 'var(--green, #0e8a62)',
          }}
        >
          {initial}
        </span>
        <span className={styles.lbName} title={name}>
          {name}
        </span>
        <span className={styles.lbPoints}>{points} pts</span>
      </li>
    );
  };

  // Collect assignee tokens from the initiative's in-scope open tasks.
  const collectAssigneeTokens = (item: OwnerScopeItem): string[] => {
    const tokens: string[] = [];
    const push = (t?: string) => {
      const v = (t || '').trim();
      if (v) tokens.push(v);
    };
    for (const task of item.openTasks || []) {
      (task.assignees || []).forEach(push);
      push(task.owner);
    }
    return tokens;
  };

  const resolveAssignee = (token: string) => {
    const member =
      findMemberByToken(token, teamMembers) ||
      teamMembers.find((m) => m.email.toLowerCase() === token.toLowerCase());
    const name = member ? displayMemberName(member.email, teamMembers) : token;
    return {
      key: member?.email || token.toLowerCase(),
      initial: avatarInitial(name),
      name,
      av: member?.av,
      avBg: member?.avBg,
    };
  };

  const TASK_PREVIEW_LIMIT = 6;

  const renderDetailPanel = (item: OwnerScopeItem) => {
    const accent = HEALTH_ACCENT[item.health.color] || 'var(--green, #0e8a62)';
    const { openCount, doneCount, totalTasks } = item.health;
    const pct = totalTasks > 0 ? Math.round((doneCount / totalTasks) * 100) : 0;

    const seen = new Set<string>();
    const assignees: ReturnType<typeof resolveAssignee>[] = [];
    for (const token of collectAssigneeTokens(item)) {
      const a = resolveAssignee(token);
      if (seen.has(a.key)) continue;
      seen.add(a.key);
      assignees.push(a);
    }
    const shownAvatars = assignees.slice(0, 10);
    const extraAvatars = assignees.length - shownAvatars.length;

    const openTasks = item.openTasks || [];
    const previewTasks = openTasks.slice(0, TASK_PREVIEW_LIMIT);
    const hiddenTasks = Math.max(0, openTasks.length - previewTasks.length);

    return (
      <div className={styles.detailPanel}>
        <div className={styles.detailHeader}>
          <div className={styles.detailTitleWrap}>
            <span className={styles.detailName}>{item.label}</span>
            <span className={styles.detailRole}>{item.roleLabel}</span>
          </div>
          <div className={styles.detailHeaderRight}>
            <InitiativeHealthBadge health={item.health} showOverdueTag={false} />
            <button
              type="button"
              className={styles.detailClose}
              onClick={() => onToggleInitiativeFilter(item)}
              aria-label="Collapse initiative details"
              title="Clear"
            >
              ×
            </button>
          </div>
        </div>

        <div className={styles.detailSummary}>
          {openCount} open · {doneCount}/{totalTasks} done
        </div>

        <div className={styles.detailProgressTrack}>
          <div
            className={styles.detailProgressFill}
            style={{ width: `${pct}%`, background: accent }}
          />
        </div>

        {previewTasks.length > 0 ? (
          <ul className={styles.detailTaskList}>
            {previewTasks.map((task) => (
              <li key={task.id} className={styles.detailTaskItem}>
                <span className={styles.detailTaskDot} style={{ background: accent }} />
                <span className={styles.detailTaskTitle}>
                  {task.title || task.name || 'Untitled task'}
                </span>
              </li>
            ))}
            {hiddenTasks > 0 ? (
              <li className={styles.detailTaskMore}>
                +{hiddenTasks} more open task{hiddenTasks === 1 ? '' : 's'}
              </li>
            ) : null}
          </ul>
        ) : null}

        {shownAvatars.length > 0 ? (
          <div className={styles.detailAvatars} aria-label="Assignees">
            {shownAvatars.map((a) => (
              <span
                key={a.key}
                className={styles.detailAvatar}
                style={{
                  background: a.avBg || 'var(--green-bg, #e6f5ef)',
                  color: a.av || 'var(--green, #0e8a62)',
                }}
                title={a.name}
              >
                {a.initial}
              </span>
            ))}
            {extraAvatars > 0 ? (
              <span className={`${styles.detailAvatar} ${styles.detailAvatarMore}`}>
                +{extraAvatars}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <section className={styles.panel} aria-label="Today's momentum">
        <div className={styles.left}>
          <div className={styles.rowPrimary}>
            <time className={styles.date}>{compactDateLabel()}</time>

            <span className={styles.pointsPill}>{myPoints} pts</span>

            {streak > 0 ? (
              <span className={styles.streak} title="Consecutive days with momentum points">
                🔥 {streak}-day streak
              </span>
            ) : null}

            <button
              type="button"
              className={styles.activityBtn}
              onClick={() => openDrawer('activity')}
            >
              <span aria-hidden>📅</span>
              Today&apos;s Activity
              <span className={styles.activityCount}>{myEvents.length}</span>
            </button>

            {taskStats ? (
              <>
                <span className={styles.divider} aria-hidden />
                <span className={styles.counterItem}>
                  <span className={styles.counterVal}>{taskStats.total}</span>
                  <span className={styles.counterLabel}>total</span>
                </span>
                {taskStats.statusPills.map((pill) => (
                  <span key={pill.id} className={styles.counterItem}>
                    <span className={styles.dot} style={{ background: pill.accent }} />
                    <span className={styles.counterLabel}>{pill.label}</span>
                    <span className={styles.counterVal}>{pill.count}</span>
                  </span>
                ))}
              </>
            ) : null}
          </div>

          {/* Row 2: initiative chips — collapses entirely when the viewed user owns none. */}
          {initiativeItems.length > 0 ? (
            <div className={styles.initiativesBlock}>
            <div className={styles.initiativesRow}>
              <span className={styles.initiativesLabel}>Your initiatives</span>
              <span className={styles.rowDivider} aria-hidden />
              <div className={styles.chipsScroll} aria-label="Your initiatives">
                {initiativeItems.map((item) => {
                  const selected = isSameInitiativeFilter(
                    selectedInitiativeFilter,
                    item.initiativeKind,
                    item.parentId
                  );
                  const accent = HEALTH_ACCENT[item.health.color] || 'var(--green, #0e8a62)';
                  const overdue = item.health.overdueCount;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`${styles.chip} ${selected ? styles.chipSelected : ''}`}
                      style={{ ['--chip-accent' as string]: accent }}
                      onClick={() => onToggleInitiativeFilter(item)}
                      title={`${item.label} · ${item.health.openCount} open${
                        overdue > 0 ? ` · ${overdue} overdue` : ''
                      }`}
                    >
                      <span className={styles.chipTop}>
                        <span className={styles.chipName}>{item.label}</span>
                        <span
                          className={`${styles.chipCount} ${
                            overdue > 0 ? styles.chipCountOverdue : ''
                          }`}
                        >
                          {item.health.openCount}
                        </span>
                      </span>
                      <span className={styles.chipMeta}>
                        {item.health.openCount} open
                        {overdue > 0 ? ` · ${overdue} overdue` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className={`${styles.detailWrap} ${expandedItem ? styles.detailOpen : ''}`}
              aria-hidden={!expandedItem}
            >
              {detailItem ? renderDetailPanel(detailItem) : null}
            </div>
            </div>
          ) : null}
        </div>

        <aside className={styles.leaderboard} aria-label="Team leaderboard today">
          <h3 className={styles.leaderboardTitle}>Team today</h3>
          {leaderboard.length === 0 ? (
            <p className={styles.leaderboardEmpty}>No points yet today</p>
          ) : (
            <ol className={styles.leaderboardList}>
              {leaderboard.map((entry, i) =>
                renderLeaderRow(entry.email, entry.points, i + 1, {
                  highlight: entry.email.toLowerCase() === loggedInEmail,
                })
              )}
              {!youInTop && youRank.rank > 0
                ? [
                    <li key="ellipsis" className={styles.lbEllipsis} aria-hidden>
                      ⋯
                    </li>,
                    renderLeaderRow(loggedInEmail, youRank.points, youRank.rank, {
                      isYou: true,
                      highlight: true,
                    }),
                  ]
                : null}
            </ol>
          )}
        </aside>
      </section>

      <TaskMyDayDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        allTasks={allTasks}
        userEmail={userEmail}
        firstName={firstName}
        teamMembers={teamMembers}
        onTaskClick={onTaskClick}
        initialTab={drawerTab}
      />
    </>
  );
}
