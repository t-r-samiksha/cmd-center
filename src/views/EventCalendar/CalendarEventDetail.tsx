'use client';

import React from 'react';
import type { CalendarItemDetails } from '@/lib/calendarEventDetails';
import { formatEventHref } from '@/lib/calendarEventDetails';
import styles from './CalendarEventPopover.module.css';

interface Props {
  details: CalendarItemDetails;
  showTitle?: boolean;
}

export default function CalendarEventDetail({ details, showTitle = false }: Props) {
  const href = formatEventHref(details.eventLink);

  return (
    <>
      {showTitle && <div className={styles.popoverEventName}>{details.name}</div>}
      <div className={styles.detailRows}>
        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>Format</span>
          <span className={styles.detailValue}>{details.mode}</span>
        </div>
        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>Location</span>
          <span className={styles.detailValue}>{details.venue}</span>
        </div>
        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>Type</span>
          <span className={styles.detailValue}>{details.eventType}</span>
        </div>
        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>Link</span>
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.detailLink}
              onClick={(e) => e.stopPropagation()}
            >
              Open event link
            </a>
          ) : (
            <span className={`${styles.detailValue} ${styles.detailMuted}`}>Not added</span>
          )}
        </div>
      </div>
    </>
  );
}
