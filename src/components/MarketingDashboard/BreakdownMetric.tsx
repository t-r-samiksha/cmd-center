'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import type { BreakdownLine } from '@/lib/marketingAggregations';
import styles from './BreakdownMetric.module.css';

const HOVER_CLOSE_DELAY_MS = 500;

interface Props {
  label: string;
  value: string | number;
  subValue?: string;
  icon?: React.ReactNode;
  iconClass?: string;
  breakdown?: BreakdownLine[];
  formatValue?: (v: number | string) => string;
}

export default function BreakdownMetric({
  label,
  value,
  subValue,
  icon,
  iconClass,
  breakdown = [],
  formatValue,
}: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimerRef.current = setTimeout(() => setOpen(false), HOVER_CLOSE_DELAY_MS);
  }, [cancelClose]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('mousedown', onClick);
      cancelClose();
    };
  }, [cancelClose]);

  const [activeLineKey, setActiveLineKey] = useState<string | null>(null);
  const [pinnedLineKey, setPinnedLineKey] = useState<string | null>(null);

  const display = formatValue ? formatValue(value) : String(value);
  const hasBreakdown = breakdown.length > 0;
  const hasNestedExpenses = breakdown.some((line) => line.expenses && line.expenses.length > 0);
  const shownLineKey = pinnedLineKey ?? activeLineKey;

  const handleEnter = () => {
    if (!hasBreakdown) return;
    cancelClose();
    setOpen(true);
  };

  const handleLeave = () => {
    if (!hasBreakdown) return;
    scheduleClose();
  };

  useEffect(() => {
    if (!open) {
      setActiveLineKey(null);
      setPinnedLineKey(null);
    }
  }, [open]);

  return (
    <div
      className={styles.wrap}
      ref={ref}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <button
        type="button"
        className={styles.card}
        onClick={() => hasBreakdown && setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup={hasBreakdown ? 'true' : undefined}
      >
        {icon && <div className={`${styles.icon} ${iconClass ?? ''}`}>{icon}</div>}
        <div className={styles.body}>
          <div className={styles.label}>{label}</div>
          <div className={styles.value}>{display}</div>
          {subValue && <div className={styles.sub}>{subValue}</div>}
          {hasBreakdown && <div className={styles.hint}>View breakdown</div>}
        </div>
      </button>

      {open && hasBreakdown && (
        <div
          className={`${styles.popover} ${hasNestedExpenses ? styles.popoverWide : ''}`}
          role="dialog"
          aria-label={`${label} breakdown`}
          onMouseEnter={handleEnter}
          onMouseLeave={handleLeave}
        >
          <div className={styles.popoverTitle}>{label}</div>
          {hasNestedExpenses && (
            <p className={styles.popoverHint}>Hover or click an initiative to see its expenses</p>
          )}
          <ul className={styles.list}>
            {breakdown.map((line, i) => {
              const lineKey = line.eventId || `${line.label}-${i}`;
              const hasExpenses = Boolean(line.expenses?.length);
              const isActive = shownLineKey === lineKey;

              return (
                <li
                  key={lineKey}
                  className={`${styles.line} ${hasExpenses ? styles.lineInteractive : ''} ${isActive ? styles.lineActive : ''}`}
                  onMouseEnter={() => hasExpenses && setActiveLineKey(lineKey)}
                  onMouseLeave={() => !pinnedLineKey && setActiveLineKey(null)}
                  onClick={() => {
                    if (!hasExpenses) return;
                    setPinnedLineKey((prev) => (prev === lineKey ? null : lineKey));
                    setActiveLineKey(lineKey);
                  }}
                >
                  <span className={styles.lineLabel}>
                    {hasExpenses && <span className={styles.lineChevron}>{isActive ? '▾' : '▸'}</span>}
                    {line.href ? (
                      <Link
                        href={line.href}
                        onClick={(e) => {
                          if (hasExpenses) e.preventDefault();
                          else setOpen(false);
                        }}
                      >
                        {line.label}
                      </Link>
                    ) : (
                      line.label
                    )}
                  </span>
                  <span className={styles.lineValue}>
                    {formatValue ? formatValue(line.value) : line.value}
                  </span>
                  {line.sublabel && <span className={styles.lineSub}>{line.sublabel}</span>}
                  {isActive && hasExpenses && (
                    <ul className={styles.expenseSublist}>
                      {line.expenses!.map((exp, j) => (
                        <li key={`${exp.label}-${j}`} className={styles.expenseSubline}>
                          <span>
                            {exp.label}
                            {exp.sublabel ? ` · ${exp.sublabel}` : ''}
                          </span>
                          <span>₹{exp.value.toLocaleString('en-IN')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
