'use client';

import React from 'react';
import type { InitiativeHealth } from '@/lib/initiativeHealth';
import styles from './InitiativeHealthBadge.module.css';

const RING_COLOR: Record<InitiativeHealth['color'], string> = {
  green: 'var(--green, #0e8a62)',
  amber: 'var(--amber, #b86e00)',
  red: 'var(--red, #dc2626)',
};

interface InitiativeHealthBadgeProps {
  health: InitiativeHealth;
  showOverdueTag?: boolean;
}

export default function InitiativeHealthBadge({
  health,
  showOverdueTag = true,
}: InitiativeHealthBadgeProps) {
  const size = 34;
  const stroke = 2.75;
  const radius = (size - stroke) / 2 - 1;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(100, health.score));
  const offset = circumference - (progress / 100) * circumference;
  const center = size / 2;
  const ringColor = RING_COLOR[health.color];

  return (
    <span className={styles.badge} title={health.colorReason}>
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
        <span className={`${styles.score} ${styles[`score_${health.color}`]}`}>
          {health.score}
        </span>
      </span>
      {showOverdueTag && health.overdueCount > 0 ? (
        <span className={styles.overdueTag}>
          {health.overdueCount} overdue
        </span>
      ) : null}
    </span>
  );
}
