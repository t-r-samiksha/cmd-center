'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import styles from './MonthlyBurningBanner.module.css';
import { useAuth } from '@/lib/auth-context';
import { hasPrivilegedAccess } from '@/lib/privilegedAccess';
import {
  BurningProblem,
  createBurningProblem,
  formatMonthLabel,
  hasBurningProblems,
} from '@/lib/monthlyBurning';
import { useMonthlyBurning } from '@/lib/useMonthlyBurning';

const ROTATE_MS = 3500;

const MonthlyBurningBanner: React.FC = () => {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const month = searchParams.get('month') || new Date().toISOString().slice(0, 7);
  const canEdit = hasPrivilegedAccess(user?.email);

  const { record, loading, saving, save } = useMonthlyBurning(month);
  const [editing, setEditing] = useState(false);
  const [draftProblems, setDraftProblems] = useState<BurningProblem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const problems = record.problems;
  const problemCount = problems.length;

  useEffect(() => {
    setDraftProblems(problems.length ? problems : [createBurningProblem(0)]);
    setEditing(false);
    setActiveIndex(0);
  }, [record.updatedAt, month, problems]);

  useEffect(() => {
    if (editing || paused || problemCount <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((i) => (i + 1) % problemCount);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [editing, paused, problemCount]);

  useEffect(() => {
    if (activeIndex >= problemCount && problemCount > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, problemCount]);

  const goPrev = useCallback(() => {
    if (problemCount <= 1) return;
    setActiveIndex((i) => (i - 1 + problemCount) % problemCount);
  }, [problemCount]);

  const goNext = useCallback(() => {
    if (problemCount <= 1) return;
    setActiveIndex((i) => (i + 1) % problemCount);
  }, [problemCount]);

  if (loading) return null;

  const hasContent = hasBurningProblems(problems);
  if (!hasContent && !canEdit) return null;

  const handleSave = async () => {
    const cleaned = draftProblems.filter(
      (p) =>
        p.title.trim() ||
        p.description.trim() ||
        p.challenge?.trim() ||
        p.reward?.trim()
    );
    await save(cleaned.length ? cleaned : [createBurningProblem(0)], user?.email ?? undefined);
    setEditing(false);
  };

  const updateDraft = (index: number, patch: Partial<BurningProblem>) => {
    setDraftProblems((prev) =>
      prev.map((p, i) => (i === index ? { ...p, ...patch } : p))
    );
  };

  const addProblem = () => {
    setDraftProblems((prev) => [...prev, createBurningProblem(prev.length)]);
  };

  const removeProblem = (index: number) => {
    setDraftProblems((prev) => {
      if (prev.length <= 1) return [createBurningProblem(0)];
      return prev.filter((_, i) => i !== index);
    });
  };

  const activeProblem = problems[activeIndex];

  return (
    <section
      className={styles.banner}
      aria-label={`Burning priorities for ${formatMonthLabel(month)}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className={styles.header}>
        <div className={styles.labelRow}>
          <span className={styles.flame} aria-hidden>
            🔥
          </span>
          <h2 className={styles.label}>Burning this month</h2>
          <span className={styles.monthTag}>{formatMonthLabel(month)}</span>
        </div>
        {canEdit && !editing && (
          <div className={styles.actions}>
            {saving && <span className={styles.saving}>Saving…</span>}
            <button type="button" className={styles.editBtn} onClick={() => setEditing(true)}>
              {hasContent ? 'Edit' : 'Add'}
            </button>
          </div>
        )}
        {canEdit && editing && (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={() => {
                setDraftProblems(problems.length ? problems : [createBurningProblem(0)]);
                setEditing(false);
              }}
            >
              Cancel
            </button>
            <button type="button" className={styles.saveBtn} onClick={() => void handleSave()} disabled={saving}>
              Save
            </button>
          </div>
        )}
      </div>

      {editing ? (
        <div className={styles.editor}>
          {draftProblems.map((problem, index) => (
            <div key={problem.id} className={styles.editorCard}>
              <div className={styles.editorCardHdr}>
                <input
                  className={styles.titleInput}
                  value={problem.title}
                  onChange={(e) => updateDraft(index, { title: e.target.value })}
                  placeholder={`Problem ${index + 1}`}
                  aria-label={`Problem ${index + 1} title`}
                />
                {draftProblems.length > 1 && (
                  <button
                    type="button"
                    className={styles.removeProblemBtn}
                    onClick={() => removeProblem(index)}
                    aria-label={`Remove ${problem.title}`}
                  >
                    Remove
                  </button>
                )}
              </div>
              <textarea
                className={styles.fieldInput}
                value={problem.description}
                onChange={(e) => updateDraft(index, { description: e.target.value })}
                placeholder="Describe the problem…"
                rows={2}
              />
              <textarea
                className={styles.fieldInput}
                value={problem.challenge || ''}
                onChange={(e) => updateDraft(index, { challenge: e.target.value })}
                placeholder="The challenge (optional)…"
                rows={2}
              />
              <input
                className={styles.fieldInput}
                value={problem.reward || ''}
                onChange={(e) => updateDraft(index, { reward: e.target.value })}
                placeholder="Reward (optional)…"
              />
            </div>
          ))}
          <button type="button" className={styles.addProblemBtn} onClick={addProblem}>
            + Add another problem
          </button>
        </div>
      ) : hasContent && activeProblem ? (
        <div className={styles.carousel}>
          <div className={styles.carouselBody}>
            <div
              className={styles.problemSlide}
              key={activeProblem.id}
              aria-live="polite"
            >
              <div className={styles.slideMain}>
                <h3 className={styles.problemTitle}>{activeProblem.title}</h3>
                {activeProblem.description && (
                  <p className={styles.problemDesc} title={activeProblem.description}>
                    {activeProblem.description}
                  </p>
                )}
              </div>
              {(activeProblem.challenge || activeProblem.reward) && (
                <div className={styles.slideStats}>
                  {activeProblem.challenge && (
                    <div className={styles.statBox}>
                      <span className={styles.statLabel}>The Challenge</span>
                      <p className={styles.statValue} title={activeProblem.challenge}>
                        {activeProblem.challenge}
                      </p>
                    </div>
                  )}
                  {activeProblem.reward && (
                    <div className={styles.statBox}>
                      <span className={styles.statLabel}>Reward</span>
                      <p className={styles.statValue} title={activeProblem.reward}>
                        {activeProblem.reward}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {problemCount > 1 && (
            <div className={styles.carouselNav}>
              <button
                type="button"
                className={styles.navBtn}
                onClick={goPrev}
                aria-label="Previous problem"
              >
                ↑
              </button>
              <span className={styles.navCounter}>
                {activeIndex + 1} / {problemCount}
              </span>
              <button
                type="button"
                className={styles.navBtn}
                onClick={goNext}
                aria-label="Next problem"
              >
                ↓
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className={styles.emptyHint}>No burning priority set yet — click Add to set this month&apos;s focus.</p>
      )}
    </section>
  );
};

export default MonthlyBurningBanner;
