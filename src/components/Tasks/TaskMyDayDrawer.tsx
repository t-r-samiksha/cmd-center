'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { CommandTask } from '@/types/task';
import {
  DAILY_POINTS_GOAL,
  getAssigneeMomentumEvents,
  getDayMomentumStats,
  getImpactGroups,
  getTopCompletedTaskToday,
} from '@/lib/taskMomentumStats';
import {
  BADGE_TRACKS,
  countEarnedBadges,
  countUnlockedBadgeSlots,
  getBadgeBoard,
  type BadgeView,
} from '@/lib/taskAchievements';
import {
  buildDailyWrapUp,
  getImpactSummaryLine,
} from '@/lib/taskDailyWrapUp';
import { calendarToday } from '@/lib/taskDashboard';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberDisplayName } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { formatAvengerDisplay } from '@/lib/avengersMode';
import MomentumActivityRow from './MomentumActivityRow';
import styles from './TaskMyDayDrawer.module.css';

export type DrawerTab = 'activity' | 'impact' | 'badges' | 'wrapup' | 'settings';

interface TaskMyDayDrawerProps {
  open: boolean;
  onClose: () => void;
  allTasks: CommandTask[];
  userEmail: string;
  firstName: string;
  teamMembers: TeamMember[];
  onTaskClick: (taskId: string) => void;
  initialTab?: DrawerTab;
}

function groupBadgesByTrack(badges: BadgeView[]): { label: string; items: BadgeView[] }[] {
  const sections: { label: string; items: BadgeView[] }[] = [];

  const daily = badges.filter((b) => b.isDaily);
  if (daily.length > 0) {
    sections.push({ label: 'Today', items: daily });
  }

  for (const track of BADGE_TRACKS) {
    const items = badges.filter((b) => b.trackId === track.id);
    if (items.length > 0) {
      sections.push({ label: track.label, items });
    }
  }

  return sections;
}

function BadgeCard({ badge }: { badge: BadgeView }) {
  const statusClass =
    badge.status === 'earned'
      ? styles.badgeCardEarned
      : badge.status === 'next'
        ? styles.badgeCardNext
        : styles.badgeCardLocked;

  const pillClass =
    badge.status === 'earned'
      ? styles.badgePillEarned
      : badge.status === 'next'
        ? styles.badgePillNext
        : styles.badgePillLocked;

  return (
    <div className={`${styles.badgeCard} ${statusClass}`}>
      <div className={styles.badgeCardTop}>
        <span className={styles.badgeEmoji} aria-hidden>
          {badge.emoji}
        </span>
        <span className={`${styles.badgePill} ${pillClass}`}>
          {badge.status === 'earned'
            ? 'Achieved'
            : badge.status === 'next'
              ? badge.isDaily
                ? 'Available'
                : 'Next up'
              : 'Locked'}
        </span>
      </div>
      <p className={styles.badgeTitle}>{badge.title}</p>
      <p className={styles.badgeDesc}>{badge.description}</p>
      {badge.status === 'next' ? (
        <div className={styles.badgeProgressBlock}>
          <div className={styles.badgeProgressTrack}>
            <span
              className={styles.badgeProgressFill}
              style={{ width: `${badge.progressPercent}%` }}
            />
          </div>
          <span className={styles.badgeProgressMeta}>
            {badge.currentValue}/{badge.target}
          </span>
        </div>
      ) : badge.status === 'earned' ? (
        <p className={styles.badgeEarnedNote}>
          {badge.repeatable && badge.earnCount > 1
            ? `${badge.statusLabel} · ${badge.earnCount}× all time`
            : badge.isDaily
              ? badge.statusLabel
              : `Unlocked at ${badge.target}`}
        </p>
      ) : badge.repeatable && badge.earnCount > 0 ? (
        <p className={styles.badgeEarnedNote}>
          Earned {badge.earnCount}× before · {badge.statusLabel}
        </p>
      ) : (
        <p className={styles.badgeLockedNote}>Reach previous tier first</p>
      )}
    </div>
  );
}

export default function TaskMyDayDrawer({
  open,
  onClose,
  allTasks,
  userEmail,
  firstName,
  teamMembers,
  onTaskClick,
  initialTab = 'activity',
}: TaskMyDayDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const { enabled, setEnabled, displayMemberName } = useAvengersMode();

  const [generatingOtp, setGeneratingOtp] = useState(false);
  const [telegramOtp, setTelegramOtp] = useState<string | null>(null);

  const handleGenerateTelegramOtp = async () => {
    setGeneratingOtp(true);
    setTelegramOtp(null);
    try {
      const res = await fetch('/api/telegram/generate-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: userEmail })
      });
      if (!res.ok) throw new Error('Failed to generate OTP');
      const data = await res.json();
      setTelegramOtp(data.code);
    } catch (e) {
      console.error('Error generating Telegram OTP:', e);
      alert('Failed to generate Telegram OTP');
    } finally {
      setGeneratingOtp(false);
    }
  };
  const today = calendarToday();

  const myMember = teamMembers.find(
    (m) => m.email.toLowerCase() === userEmail.toLowerCase()
  );
  const myRealName = memberDisplayName(userEmail, teamMembers);
  const myAvengerPreview = myMember?.avengerName
    ? formatAvengerDisplay(myRealName, myMember.avengerName, true)
    : null;

  const assignedRoster = useMemo(
    () =>
      teamMembers
        .filter((m) => m.avengerName?.trim())
        .sort((a, b) => a.name.localeCompare(b.name)),
    [teamMembers]
  );

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const events = useMemo(
    () => getAssigneeMomentumEvents(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  const stats = useMemo(() => getDayMomentumStats(events), [events]);

  const impact = useMemo(
    () => getImpactGroups(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  const badges = useMemo(
    () => getBadgeBoard(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  const badgeSections = useMemo(() => groupBadgesByTrack(badges), [badges]);

  const earnedCount = useMemo(
    () => countEarnedBadges(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  const unlockedSlots = useMemo(
    () => countUnlockedBadgeSlots(allTasks, userEmail, today),
    [allTasks, userEmail, today]
  );

  const unlocked = useMemo(
    () =>
      badges
        .filter((b) => b.status === 'earned')
        .map((b) => ({
          id: b.id,
          emoji: b.emoji,
          title: b.title,
          description: b.description,
          unlockedToday: b.isDaily,
        })),
    [badges]
  );

  const wrapUp = useMemo(
    () =>
      buildDailyWrapUp({
        stats,
        impact,
        topCompleted: getTopCompletedTaskToday(events),
        achievements: unlocked,
        firstName,
        goalReached: stats.points >= DAILY_POINTS_GOAL,
      }),
    [stats, impact, events, unlocked, firstName]
  );

  const impactNote = useMemo(() => getImpactSummaryLine(impact), [impact]);

  if (!open) return null;

  const tabs: { id: DrawerTab; label: string }[] = [
    { id: 'activity', label: 'Activity' },
    { id: 'impact', label: 'Impact' },
    { id: 'badges', label: 'Badges' },
    { id: 'wrapup', label: 'Wrap-up' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <>
      <div className={styles.overlay} onClick={onClose} aria-hidden />
      <aside className={styles.drawer} role="dialog" aria-label="My day">
        <header className={styles.header}>
          <h2 className={styles.title}>My day</h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </header>

        <div className={styles.tabs} role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`${styles.tab} ${tab === t.id ? styles.tabActive : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className={styles.body}>
          {tab === 'activity' && (
            <>
              <h3 className={styles.sectionTitle}>Today&apos;s timeline</h3>
              {events.length === 0 ? (
                <p className={styles.empty}>
                  No activity yet — move a task forward to see it here.
                </p>
              ) : (
                <div className={styles.list}>
                  {events.map((event) => (
                    <MomentumActivityRow
                      key={event.id}
                      event={event}
                      fullWidth
                      onClick={(id) => {
                        onClose();
                        onTaskClick(id);
                      }}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'impact' && (
            <>
              <h3 className={styles.sectionTitle}>Where effort went</h3>
              {impact.length === 0 ? (
                <p className={styles.empty}>
                  Complete or advance tasks to see impact by project or team.
                </p>
              ) : (
                <>
                  <ul className={styles.impactList}>
                    {impact.map((group) => (
                      <li key={group.key} className={styles.impactItem}>
                        <span className={styles.impactLabel}>{group.label}</span>
                        <span className={styles.impactMeta}>
                          {group.completedCount} done · {group.pointsEarned} pts
                        </span>
                      </li>
                    ))}
                  </ul>
                  {impactNote ? (
                    <p className={styles.impactNote}>{impactNote}</p>
                  ) : null}
                </>
              )}
            </>
          )}

          {tab === 'badges' && (
            <>
              <div className={styles.badgeSummary}>
                <span className={styles.badgeSummaryCount}>
                  {earnedCount} earned
                </span>
                <span className={styles.badgeSummaryTotal}>
                  · {unlockedSlots} of {badges.length} badge types unlocked
                </span>
              </div>
              {badgeSections.map((section) => (
                <div key={section.label} className={styles.badgeSection}>
                  <h3 className={styles.sectionTitle}>{section.label}</h3>
                  <div className={styles.badgeGrid}>
                    {section.items.map((badge) => (
                      <BadgeCard key={badge.id} badge={badge} />
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}

          {tab === 'wrapup' && (
            <>
              <h3 className={styles.sectionTitle}>Daily wrap-up</h3>
              <div className={styles.wrapCard}>
                <p className={styles.wrapHeadline}>{wrapUp.headline}</p>
                <ul className={styles.wrapStats}>
                  {wrapUp.statsLines.map((line) => (
                    <li key={line} className={styles.wrapStat}>
                      {line}
                    </li>
                  ))}
                </ul>
                {wrapUp.topProjectLine ? (
                  <p className={styles.wrapHighlight}>{wrapUp.topProjectLine}</p>
                ) : null}
                {wrapUp.topAchievementLine ? (
                  <p className={styles.wrapHighlight}>
                    {wrapUp.topAchievementLine}
                  </p>
                ) : null}
                <p className={styles.wrapSummary}>{wrapUp.summary}</p>
              </div>
            </>
          )}

          {tab === 'settings' && (
            <>
              <h3 className={styles.sectionTitle}>Dashboard settings</h3>
              <div className={styles.settingsCard}>
                <div className={styles.settingsRow}>
                  <div>
                    <p className={styles.settingsLabel}>Avengers codenames</p>
                    <p className={styles.settingsDesc}>
                      Show Marvel codenames with first names, e.g. Iron Man (Alex).
                      Admins assign codenames in the team roster.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    className={`${styles.toggle} ${enabled ? styles.toggleOn : ''}`}
                    onClick={() => setEnabled(!enabled)}
                  >
                    <span className={styles.toggleKnob} />
                  </button>
                </div>
                {enabled && myAvengerPreview ? (
                  <p className={styles.settingsYou}>
                    You appear as <strong>{myAvengerPreview}</strong>
                  </p>
                ) : null}
                {enabled && assignedRoster.length > 0 ? (
                  <div className={styles.settingsRoster}>
                    <p className={styles.settingsRosterTitle}>Team codenames</p>
                    <ul className={styles.settingsRosterList}>
                      {assignedRoster.map((m) => (
                        <li key={m.email} className={styles.settingsRosterItem}>
                          {displayMemberName(m.email, teamMembers)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : enabled ? (
                  <p className={styles.settingsEmpty}>
                    No codenames assigned yet — ask an admin to set them up.
                  </p>
                ) : null}
              </div>

              {(userEmail.toLowerCase() === 'samayasri2005@gmail.com' || userEmail.toLowerCase() === 'rakesh@hidevs.xyz') && (
                <>
                  <h3 className={styles.sectionTitle} style={{ marginTop: '24px' }}>Telegram Bot Integration</h3>
                  <div className={styles.settingsCard}>
                    <div className={styles.settingsRow}>
                      <div>
                        <p className={styles.settingsLabel}>Link Telegram Account</p>
                        <p className={styles.settingsDesc}>
                          Generate an OTP to link your Telegram account for task updates.
                        </p>
                      </div>
                      <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={handleGenerateTelegramOtp}
                        disabled={generatingOtp}
                      >
                        {generatingOtp ? 'Generating...' : 'Generate OTP'}
                      </button>
                    </div>
                    {telegramOtp && (
                      <div className={styles.settingsNotice}>
                        Send <strong>/start {telegramOtp}</strong> to our Telegram bot to link your account.
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
