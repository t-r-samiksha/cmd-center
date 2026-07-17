'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { formatMonthLabel } from '@/lib/monthlyBurning';
import { hasPrivilegedAccess } from '@/lib/privilegedAccess';
import { useMarketingMonthlyGoals } from '@/lib/useMarketingMonthlyGoals';
import styles from './MarketingPlaybook.module.css';

interface Props {
  month: string;
  compact?: boolean;
  collapsible?: boolean;
}

export default function MarketingPlaybook({
  month,
  compact = false,
  collapsible = false,
}: Props) {
  const { user } = useAuth();
  const canEdit = hasPrivilegedAccess(user?.email);
  const { record, loading, saving, save } = useMarketingMonthlyGoals(month);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>(['', '', '', '', '']);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const items = record.items.length ? record.items : [];
    const padded = [...items, '', '', '', '', ''].slice(0, 5);
    setDraft(padded);
    setEditing(false);
  }, [record.items]);

  if (loading) return null;

  const hasItems = record.items.some((s) => s.trim());
  const itemCount = record.items.filter((s) => s.trim()).length;
  const monthLabel = formatMonthLabel(month);

  const handleSave = async () => {
    await save(draft.filter((s) => s.trim()), user?.email ?? undefined);
    setEditing(false);
  };

  if (collapsible && !open) {
    return (
      <button
        type="button"
        className={styles.collapsedTrigger}
        onClick={() => setOpen(true)}
        aria-expanded={false}
      >
        🎯 Monthly Goals
        {itemCount > 0 ? ` · ${itemCount} for ${monthLabel}` : ''}
      </button>
    );
  }

  return (
    <section
      className={`${styles.playbook} ${compact ? styles.compact : ''} ${collapsible ? styles.collapsible : ''}`}
      aria-label={`Marketing monthly goals for ${monthLabel}`}
    >
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h2 className={styles.title}>
            <span className={styles.badge} aria-hidden>
              🎯
            </span>
            Monthly Goals
          </h2>
          {!compact && !collapsible && (
            <p className={styles.sub}>Top 5 priorities for the marketing team this month</p>
          )}
          <p className={styles.monthLabel}>{monthLabel}</p>
        </div>
        <div className={styles.actions}>
          {collapsible && (
            <button type="button" className={styles.collapseBtn} onClick={() => setOpen(false)}>
              Hide
            </button>
          )}
          {canEdit && !editing && (
            <button type="button" className={styles.editBtn} onClick={() => setEditing(true)}>
              {hasItems ? 'Edit' : 'Add'}
            </button>
          )}
          {canEdit && editing && (
            <>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => {
                  const items = record.items.length ? record.items : [];
                  setDraft([...items, '', '', '', '', ''].slice(0, 5));
                  setEditing(false);
                }}
              >
                Cancel
              </button>
              <button type="button" className={styles.saveBtn} onClick={() => void handleSave()} disabled={saving}>
                Save
              </button>
            </>
          )}
        </div>
      </div>

      {editing ? (
        <ol className={styles.editList}>
          {draft.map((line, i) => (
            <li key={i}>
              <input
                type="text"
                value={line}
                onChange={(e) => {
                  const next = [...draft];
                  next[i] = e.target.value;
                  setDraft(next);
                }}
                placeholder={`Goal ${i + 1}`}
                className={styles.input}
              />
            </li>
          ))}
        </ol>
      ) : hasItems ? (
        <ol className={`${styles.list} ${collapsible ? styles.listInline : ''}`}>
          {record.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>
          {canEdit
            ? `No monthly goals for ${monthLabel} yet — click Add to set team priorities.`
            : 'No monthly goals configured for this month yet.'}
        </p>
      )}
    </section>
  );
}
