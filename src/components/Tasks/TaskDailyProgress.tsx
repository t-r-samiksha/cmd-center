'use client';

import React, { useMemo, useState } from 'react';
import type { CommandTask } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberDisplayName } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { formatAvengerDisplay } from '@/lib/avengersMode';
import {
  DAILY_POINTS_GOAL,
  getAssigneeMomentumEvents,
  getMomentumStreak,
  getTodayPointsLeaderboard,
} from '@/lib/taskMomentumStats';
import { countEarnedBadges } from '@/lib/taskAchievements';
import { getMotivationMessage } from '@/lib/taskMotivation';
import { calendarToday } from '@/lib/taskDashboard';
import MomentumActivityRow from './MomentumActivityRow';
import TaskMyDayDrawer, { type DrawerTab } from './TaskMyDayDrawer';
import TeamHealthPanel from './TeamHealthPanel';
import taskStyles from './Tasks.module.css';
import styles from './TaskDailyProgress.module.css';

const PREVIEW_EVENT_COUNT = 2;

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
  userEmail: string;
  userDisplayName: string;
  teamMembers: TeamMember[];
  onTaskClick: (taskId: string) => void;
  onSelectMember?: (email: string) => void;
  taskStats?: TaskDashboardStats;
}

export default function TaskDailyProgress({
  allTasks,
  userEmail,
  userDisplayName,
  teamMembers,
  onTaskClick,
  onSelectMember,
  taskStats,
}: TaskDailyProgressProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('activity');
  const { enabled: avengersEnabled, displayMemberName } = useAvengersMode();

  const openDrawer = (tab: DrawerTab = 'activity') => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };
  const today = calendarToday();

  const myEvents = useMemo(
    () => getAssigneeMomentumEvents(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  const myPoints = useMemo(
    () => myEvents.reduce((sum, e) => sum + e.points, 0),
    [myEvents]
  );

  const goalReached = myPoints >= DAILY_POINTS_GOAL;
  const goalProgress = Math.min(100, (myPoints / DAILY_POINTS_GOAL) * 100);

  const progressMoves = useMemo(
    () =>
      myEvents.filter(
        (e) =>
          e.points > 0 &&
          (e.status === 'progress' || e.status === 'review')
      ).length,
    [myEvents]
  );

  const completedMoves = useMemo(
    () => myEvents.filter((e) => e.points > 0 && e.status === 'done').length,
    [myEvents]
  );

  const streak = useMemo(
    () => getMomentumStreak(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  const leaderboard = useMemo(
    () => getTodayPointsLeaderboard(allTasks, today, 5),
    [allTasks, today]
  );

  const firstName = useMemo(() => {
    const real = memberDisplayName(userEmail, teamMembers);
    const member = teamMembers.find(
      (m) => m.email.toLowerCase() === userEmail.toLowerCase()
    );
    if (avengersEnabled && member?.avengerName) {
      return formatAvengerDisplay(real, member.avengerName, true);
    }
    const fromDisplay = userDisplayName.split(/\s+/)[0];
    if (fromDisplay && fromDisplay !== userEmail) return fromDisplay;
    return real.split(/\s+/)[0] || 'there';
  }, [userDisplayName, userEmail, teamMembers, avengersEnabled]);

  const motivation = useMemo(
    () =>
      getMotivationMessage({
        pointsToday: myPoints,
        progressMoves,
        completedToday: completedMoves,
        streak,
        firstName,
        goalReached,
      }),
    [myPoints, progressMoves, completedMoves, streak, firstName, goalReached]
  );

  const previewEvents = useMemo(
    () => myEvents.slice(-PREVIEW_EVENT_COUNT),
    [myEvents]
  );

  const hiddenEventCount = Math.max(0, myEvents.length - previewEvents.length);

  const earnedBadgeCount = useMemo(
    () => countEarnedBadges(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  return (
    <>
      <section className={styles.panel} aria-label="Today's momentum">
        <div className={styles.grid}>
          <div className={styles.leftCol}>
            <div className={styles.headerRow}>
              <div className={styles.headerLeft}>
                <div className={styles.titleRow}>
                  <h2 className={styles.title}>Today&apos;s momentum</h2>
                  <span className={styles.countBadge}>{myPoints} pts</span>
                  <div className={styles.inlineGoal}>
                    <span className={styles.goalLabel}>
                      {myPoints}/{DAILY_POINTS_GOAL}
                    </span>
                    <span
                      className={styles.goalTrack}
                      role="progressbar"
                      aria-valuenow={myPoints}
                      aria-valuemin={0}
                      aria-valuemax={DAILY_POINTS_GOAL}
                      aria-label="Daily points goal"
                    >
                      <span
                        className={`${styles.goalFill} ${goalReached ? styles.goalFillDone : ''}`}
                        style={{ width: `${goalProgress}%` }}
                      />
                    </span>
                  </div>
                </div>
                <p className={styles.motivation}>{motivation}</p>
              </div>

              <div className={styles.headerActions}>
                <div className={styles.headerBtnRow}>
                  <button
                    type="button"
                    className={styles.badgeCountBtn}
                    onClick={() => openDrawer('badges')}
                    title="View badges"
                    aria-label={`${earnedBadgeCount} badges achieved`}
                  >
                    <span aria-hidden>🏆</span>
                    <span>{earnedBadgeCount}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.myDayBtn}
                    onClick={() => openDrawer('activity')}
                  >
                    My day
                  </button>
                  {streak > 0 ? (
                    <span
                      className={styles.streakBadge}
                      title="Consecutive days with momentum points"
                    >
                      {streak}d
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <TeamHealthPanel
              compact
              allTasks={allTasks}
              teamMembers={teamMembers}
              onSelectMember={onSelectMember}
            />

            {taskStats ? (
              <div className={styles.statsRow} aria-label="Task counts by status and priority">
                <div className={styles.statTotalInline}>
                  <span className={styles.statTotalInlineLabel}>Total</span>
                  <span className={styles.statTotalInlineVal}>{taskStats.total}</span>
                </div>

                <div className={styles.statGroup}>
                  <span className={styles.statGroupLabel}>Status</span>
                  <div className={styles.statGroupPills}>
                    {taskStats.statusPills.map((pill) => (
                      <div
                        key={pill.id}
                        className={styles.statPill}
                        style={{ ['--stat-accent' as string]: pill.accent }}
                      >
                        <span
                          className={taskStyles.colDot}
                          style={{ background: pill.accent }}
                        />
                        <span className={styles.statPillLabel}>{pill.label}</span>
                        <span className={styles.statPillVal}>{pill.count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={styles.statGroup}>
                  <span className={styles.statGroupLabel}>Priority</span>
                  <div className={styles.statGroupPills}>
                    {taskStats.priorityPills.map((pill) => (
                      <div
                        key={pill.id}
                        className={styles.statPill}
                        style={{ ['--stat-accent' as string]: pill.accent }}
                      >
                        <span
                          className={taskStyles.colDot}
                          style={{ background: pill.accent }}
                        />
                        <span className={styles.statPillLabel}>{pill.label}</span>
                        <span className={styles.statPillVal}>{pill.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {myEvents.length > 0 ? (
              <div className={styles.sectionBlock}>
                <h3 className={styles.sectionTitle}>Today&apos;s activity</h3>
                <div className={styles.list}>
                  {previewEvents.map((event) => (
                    <MomentumActivityRow
                      key={event.id}
                      event={event}
                      onClick={onTaskClick}
                    />
                  ))}
                  {hiddenEventCount > 0 ? (
                    <button
                      type="button"
                      className={styles.moreBtn}
                      onClick={() => openDrawer('activity')}
                    >
                      +{hiddenEventCount} more in My day
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <aside className={styles.leaderboard}>
            <h3 className={styles.leaderboardTitle}>Team today</h3>
            {leaderboard.length === 0 ? (
              <p className={styles.leaderboardEmpty}>No points yet today</p>
            ) : (
              <ul className={styles.leaderboardList}>
                {leaderboard.map((entry, i) => {
                  const isYou = entry.email === userEmail;
                  const name = displayMemberName(entry.email, teamMembers);
                  return (
                    <li key={entry.email} className={styles.leaderboardItem}>
                      <span className={styles.leaderboardRank}>{i + 1}</span>
                      <span
                        className={`${styles.leaderboardName} ${isYou ? styles.leaderboardNameYou : ''}`}
                        title={isYou ? name : undefined}
                      >
                        {isYou ? 'You' : name}
                      </span>
                      <span className={styles.leaderboardCount}>
                        {entry.points} pts
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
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
