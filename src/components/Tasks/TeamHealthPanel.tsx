'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CommandTask } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberInitials } from '@/lib/useTeamRoster';
import { realNameShortLabel } from '@/lib/avengersMode';
import {
  computeTeamHealth,
  type CandidateHealth,
  type HealthColor,
} from '@/lib/candidateHealth';
import styles from './TeamHealthPanel.module.css';

interface TeamHealthPanelProps {
  allTasks: CommandTask[];
  teamMembers: TeamMember[];
  onSelectMember?: (email: string) => void;
  /** Embedded inside momentum card — no outer shell, smaller chips */
  compact?: boolean;
}

const RING_COLOR: Record<HealthColor, string> = {
  green: 'var(--green)',
  amber: 'var(--amber)',
  red: 'var(--red)',
};

function HealthTooltip({ health }: { health: CandidateHealth }) {
  const { breakdown, totalAssigned, doneCount, score } = health;

  return (
    <div className={styles.tooltipBody}>
      <div className={styles.tooltipTitle}>{health.name}</div>
      <div className={styles.tooltipLine}>
        Completion: {doneCount}/{totalAssigned} tasks done → base {breakdown.completionScore}
      </div>
      {breakdown.deductions.length > 0 ? (
        <ul className={styles.tooltipList}>
          {breakdown.deductions.map((d, i) => (
            <li key={`${d.taskTitle}-${i}`}>
              −{d.points} {d.reason}
              {d.taskTitle ? `: ${d.taskTitle.slice(0, 40)}` : ''}
              {d.overdue ? ' (overdue)' : ''}
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.tooltipLine}>No overdue-task deductions</div>
      )}
      <div className={styles.tooltipFinal}>
        Final score: <strong>{score}</strong> (100 minus overdue penalties)
      </div>
      <div className={styles.tooltipReason}>{breakdown.colorReason}</div>
    </div>
  );
}

function HealthRingButton({
  health,
  label,
  initialsFrom,
  compact,
  onClick,
}: {
  health: CandidateHealth;
  label: string;
  initialsFrom: string;
  compact: boolean;
  onClick?: () => void;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [showTip, setShowTip] = useState(false);
  const [tipPos, setTipPos] = useState({ top: 0, left: 0, above: false });

  const size = compact ? 26 : 36;
  const stroke = 2.5;
  const radius = (size - stroke) / 2 - 1;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(100, health.score));
  const offset = circumference - (progress / 100) * circumference;
  const initials = memberInitials(initialsFrom);
  const ringColor = RING_COLOR[health.color];
  const center = size / 2;
  const shortName = label;

  const updateTipPosition = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const tooltipHeight = 240;
    const below = rect.bottom + 8;
    const aboveTop = rect.top - tooltipHeight - 8;
    const placeAbove = below + tooltipHeight > window.innerHeight && aboveTop > 8;
    setTipPos({
      top: placeAbove ? aboveTop : below,
      left: rect.left + rect.width / 2,
      above: placeAbove,
    });
  }, []);

  const onEnter = () => {
    updateTipPosition();
    setShowTip(true);
  };

  useEffect(() => {
    if (!showTip) return;
    const onMove = () => updateTipPosition();
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [showTip, updateTipPosition]);

  const ring = (
    <span className={styles.ringWrap} style={{ width: size, height: size }}>
      <svg
        className={styles.ringSvg}
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
      >
        <circle
          className={styles.ringTrack}
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={stroke}
        />
        <circle
          className={styles.ringProgress}
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${center} ${center})`}
        />
      </svg>
      <span
        className={`${styles.ringInitials} ${compact ? styles.ringInitialsCompact : ''}`}
      >
        {initials}
      </span>
    </span>
  );

  const tooltipPortal =
    showTip && typeof document !== 'undefined'
      ? createPortal(
          <div
            className={`${styles.tooltipPortal} ${tipPos.above ? styles.tooltipPortalAbove : ''}`}
            style={{ top: tipPos.top, left: tipPos.left }}
            role="tooltip"
          >
            <HealthTooltip health={health} />
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`${styles.ringBtn} ${compact ? styles.healthCard : ''}`}
        onClick={onClick}
        onMouseEnter={onEnter}
        onMouseLeave={() => setShowTip(false)}
        onFocus={onEnter}
        onBlur={() => setShowTip(false)}
        aria-label={`${label} health ${health.score}`}
        title={`${label} · ${health.score}`}
      >
        {ring}
        {compact ? (
          <span className={styles.healthMeta}>
            <span className={styles.healthName}>{shortName}</span>
            <span className={styles.healthScore}>{health.score}</span>
          </span>
        ) : (
          <span className={styles.ringLabel}>{shortName}</span>
        )}
      </button>
      {tooltipPortal}
    </>
  );
}

export default function TeamHealthPanel({
  allTasks,
  teamMembers,
  onSelectMember,
  compact = false,
}: TeamHealthPanelProps) {
  const healthRows = useMemo(
    () => computeTeamHealth(teamMembers, allTasks),
    [teamMembers, allTasks]
  );

  if (!teamMembers.length) return null;

  const strip = (
    <div className={`${styles.strip} ${compact ? styles.stripCompact : styles.stripRings}`}>
      {healthRows.map((health) => {
        const label = realNameShortLabel(health.name);
        return (
          <HealthRingButton
            key={health.email}
            health={health}
            label={label}
            initialsFrom={health.name}
            compact={compact}
            onClick={() => onSelectMember?.(health.email)}
          />
        );
      })}
    </div>
  );

  if (compact) {
    return (
      <div className={styles.embedded} aria-label="Team candidate health">
        {strip}
      </div>
    );
  }

  return (
    <section className={styles.panel} aria-label="Team candidate health">
      <div className={styles.header}>
        <span className={styles.headerLabel}>Candidate health</span>
        <span className={styles.headerHint}>Hover for score breakdown · click to filter</span>
      </div>
      {strip}
    </section>
  );
}
