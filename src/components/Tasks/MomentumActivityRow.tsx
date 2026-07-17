'use client';

import React from 'react';
import type { MomentumEvent } from '@/lib/taskMomentumStats';
import { formatEventTime } from '@/lib/taskMomentumStats';
import { getEventDisplay } from '@/lib/taskMomentumDisplay';
import styles from './TaskDailyProgress.module.css';

interface MomentumActivityRowProps {
  event: MomentumEvent;
  onClick: (taskId: string) => void;
  fullWidth?: boolean;
}

export default function MomentumActivityRow({
  event,
  onClick,
  fullWidth = false,
}: MomentumActivityRowProps) {
  const display = getEventDisplay(event);

  return (
    <button
      type="button"
      className={`${styles.row} ${fullWidth ? styles.rowFull : ''}`}
      onClick={() => onClick(event.taskId)}
    >
      <span className={styles.rowEmoji} aria-hidden>
        {display.emoji}
      </span>
      <span className={styles.rowMeta}>
        <span className={styles.rowTitle}>{event.taskTitle}</span>
        <span className={styles.rowLabel}>{display.label}</span>
      </span>
      <span
        className={`${styles.rowPoints} ${event.points < 0 ? styles.rowPointsNeg : ''}`}
      >
        {event.points > 0 ? `+${event.points}` : event.points}
      </span>
      <span className={styles.rowTime}>{formatEventTime(event.at)}</span>
    </button>
  );
}
