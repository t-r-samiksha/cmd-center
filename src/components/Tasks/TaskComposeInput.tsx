'use client';

import React, { useRef, useState } from 'react';
import type { CommandTaskInput } from '@/types/task';
import { DEPARTMENTS } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberDisplayName, memberInitials } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import type { ComposeDraft } from '@/lib/taskQuickCompose';
import { parseTasksWithAi, type AiTaskDraft } from '@/lib/taskAiParser';
import { useToast } from '@/components/Toast/ToastContext';
import styles from './Tasks.module.css';

interface TaskComposeInputProps {
  teamMembers: TeamMember[];
  onAddTask: (input: CommandTaskInput) => Promise<void>;
  createdBy?: string;
}

export default function TaskComposeInput({
  teamMembers,
  onAddTask,
  createdBy,
}: TaskComposeInputProps) {
  const { displayMemberName } = useAvengersMode();
  const { showToast } = useToast();
  const [aiLoading, setAiLoading] = useState(false);
  const [aiInput, setAiInput] = useState('');
  const [reviewDrafts, setReviewDrafts] = useState<AiTaskDraft[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const aiTextareaRef = useRef<HTMLTextAreaElement>(null);

  const resetCompose = () => {
    setReviewDrafts([]);
    setAiInput('');
  };

  const computeMissing = (d: {
    title?: string;
    assignees?: string[];
    department?: ComposeDraft['department'] | null;
    dueDate?: string | null;
  }) => {
    const missing: string[] = [];
    if (!d.title?.trim()) missing.push('title');
    if (!d.assignees?.length) missing.push('assignee');
    if (!d.department) missing.push('department');
    if (!d.dueDate) missing.push('dueDate');
    return missing;
  };

  const updateReviewDraft = (id: string, patch: Partial<AiTaskDraft>) => {
    setReviewDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updated = { ...d, ...patch };
        const missing = computeMissing(updated);
        return {
          ...updated,
          missingFields: missing,
          approved: missing.length === 0,
        };
      })
    );
  };

  const runAiParse = async () => {
    const text = aiInput.trim();
    if (!text) {
      showToast('Paste or type tasks for AI to parse', 'info');
      return;
    }
    setAiLoading(true);
    try {
      const drafts = await parseTasksWithAi(text, teamMembers);
      setReviewDrafts(drafts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI parse failed', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const importApproved = async () => {
    const approved = reviewDrafts.filter((d) => d.approved);
    if (!approved.length) {
      showToast('Complete all required fields before adding', 'info');
      return;
    }
    let count = 0;
    for (const d of approved) {
      if (d.missingFields.length) continue;
      await onAddTask({
        title: d.title,
        description: d.description,
        status: d.status || 'todo',
        priority: d.priority,
        assignees: d.assignees,
        department: d.department!,
        dueDate: d.dueDate!,
        tags: d.tags,
        subtasks: d.subtasks.filter((s) => s.title.trim()),
        checklist: [],
        createdBy,
      });
      count++;
    }
    showToast(`Added ${count} task(s)`, 'success');
    closeCompose();
  };

  const openCompose = () => {
    setIsOpen(true);
    requestAnimationFrame(() => aiTextareaRef.current?.focus());
  };

  const closeCompose = () => {
    setIsOpen(false);
    resetCompose();
  };

  const updateSubtaskTitle = (draftId: string, subtaskId: string, title: string) => {
    setReviewDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== draftId) return d;
        const subtasks = d.subtasks.map((s) => (s.id === subtaskId ? { ...s, title } : s));
        return { ...d, subtasks };
      })
    );
  };

  const addAssignee = (draftId: string, email: string) => {
    if (!email) return;
    setReviewDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== draftId || d.assignees.includes(email)) return d;
        const updated = { ...d, assignees: [...d.assignees, email] };
        const missing = computeMissing(updated);
        return { ...updated, missingFields: missing, approved: missing.length === 0 };
      })
    );
  };

  const removeAssignee = (draftId: string, email: string) => {
    setReviewDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== draftId) return d;
        const updated = { ...d, assignees: d.assignees.filter((a) => a !== email) };
        const missing = computeMissing(updated);
        return { ...updated, missingFields: missing, approved: missing.length === 0 };
      })
    );
  };

  const addSubtask = (draftId: string) => {
    setReviewDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== draftId) return d;
        return {
          ...d,
          subtasks: [
            ...d.subtasks,
            { id: `sub-${Math.random().toString(36).slice(2, 9)}`, title: '', done: false },
          ],
        };
      })
    );
  };

  const removeSubtask = (draftId: string, subtaskId: string) => {
    setReviewDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== draftId) return d;
        return { ...d, subtasks: d.subtasks.filter((s) => s.id !== subtaskId) };
      })
    );
  };

  const renderAiReview = () => (
    <div className={styles.reviewList}>
      {reviewDrafts.map((d, index) => {
        const availableAssignees = teamMembers.filter((m) => !d.assignees.includes(m.email));

        return (
        <div
          key={d.id}
          className={`${styles.reviewItem} ${d.missingFields.length ? styles.reviewItemMissing : ''}`}
        >
          <div className={styles.reviewItemHeader}>
            <span className={styles.reviewItemTitle}>Task {index + 1}</span>
            <button
              type="button"
              className={styles.composeBtn}
              onClick={() => setReviewDrafts((prev) => prev.filter((x) => x.id !== d.id))}
            >
              Remove
            </button>
          </div>
          <div className={styles.reviewFields}>
            <div className={`${styles.previewField} ${styles.reviewFieldWide}`}>
              <span className={styles.previewChipLabel}>Title</span>
              <input
                className={styles.previewInput}
                value={d.title}
                onChange={(e) => updateReviewDraft(d.id, { title: e.target.value })}
              />
            </div>
            {d.description.trim() ? (
              <div className={`${styles.previewField} ${styles.reviewFieldWide}`}>
                <span className={styles.previewChipLabel}>Description</span>
                <textarea
                  className={`${styles.previewTextarea} ${styles.previewTextareaAuto}`}
                  value={d.description}
                  rows={Math.min(8, Math.max(2, d.description.split('\n').length))}
                  onChange={(e) => updateReviewDraft(d.id, { description: e.target.value })}
                />
              </div>
            ) : null}
            <div className={`${styles.previewField} ${styles.reviewFieldWide}`}>
              <span className={styles.previewChipLabel}>Assignees</span>
              {d.assignees.length > 0 ? (
                <div className={styles.assigneeList}>
                  {d.assignees.map((email) => {
                    const name = displayMemberName(email, teamMembers);
                    const realName = memberDisplayName(email, teamMembers);
                    const member = teamMembers.find((m) => m.email === email);
                    return (
                      <span key={email} className={styles.assigneeChip}>
                        <span
                          className={styles.assigneeChipAvatar}
                          style={{ background: member?.av || 'var(--purple)' }}
                        >
                          {memberInitials(realName)}
                        </span>
                        {name}
                        <button
                          type="button"
                          className={styles.assigneeChipRemove}
                          onClick={() => removeAssignee(d.id, email)}
                          aria-label={`Remove ${name}`}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <span className={styles.reviewFieldHint}>No assignees yet</span>
              )}
              {availableAssignees.length > 0 ? (
                <select
                  className={styles.previewSelect}
                  value=""
                  onChange={(e) => {
                    addAssignee(d.id, e.target.value);
                    e.target.value = '';
                  }}
                  aria-label="Add assignee"
                >
                  <option value="">Add assignee…</option>
                  {availableAssignees.map((m) => (
                    <option key={m.email} value={m.email}>
                      {displayMemberName(m.email, teamMembers)}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <div className={styles.previewField}>
              <span className={styles.previewChipLabel}>Dept</span>
              <select
                className={styles.previewSelect}
                value={d.department || ''}
                onChange={(e) =>
                  updateReviewDraft(d.id, {
                    department: (e.target.value || null) as ComposeDraft['department'],
                  })
                }
              >
                <option value="">Select…</option>
                {DEPARTMENTS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.previewField}>
              <span className={styles.previewChipLabel}>Due</span>
              <input
                type="date"
                className={styles.previewInput}
                value={d.dueDate || ''}
                onChange={(e) => updateReviewDraft(d.id, { dueDate: e.target.value || null })}
              />
            </div>
            <div className={`${styles.previewField} ${styles.reviewFieldWide}`}>
              <span className={styles.previewChipLabel}>
                Subtasks{d.subtasks.length ? ` (${d.subtasks.length})` : ''}
              </span>
              {d.subtasks.length > 0 ? (
                <ul className={styles.reviewSubtasksList}>
                  {d.subtasks.map((subtask) => (
                    <li key={subtask.id} className={styles.reviewSubtaskRow}>
                      <span className={styles.reviewSubtaskBullet} aria-hidden>
                        •
                      </span>
                      <input
                        className={styles.reviewSubtaskInput}
                        value={subtask.title}
                        placeholder="Subtask title"
                        onChange={(e) => updateSubtaskTitle(d.id, subtask.id, e.target.value)}
                      />
                      <button
                        type="button"
                        className={styles.reviewSubtaskRemove}
                        onClick={() => removeSubtask(d.id, subtask.id)}
                        aria-label="Remove subtask"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className={styles.reviewFieldHint}>No subtasks yet</span>
              )}
              <button
                type="button"
                className={styles.reviewAddBtn}
                onClick={() => addSubtask(d.id)}
              >
                + Add subtask
              </button>
            </div>
          </div>
        </div>
        );
      })}
    </div>
  );

  return (
    <>
      {!isOpen ? (
        <button
          type="button"
          className={styles.composeFab}
          onClick={openCompose}
          aria-expanded={false}
          aria-label="Parse tasks with AI"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M12 5v14M5 12h14" strokeLinecap="round" />
          </svg>
        </button>
      ) : (
        <>
          <div className={styles.composeBackdrop} onClick={closeCompose} role="presentation" />
          <div
            className={`${styles.composeDock} ${reviewDrafts.length ? styles.composeDockReview : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="AI task parse"
          >
            <div className={styles.composeHeader}>
              <div className={styles.composeHeaderLeft}>
                <span className={styles.composeHeaderTitle}>
                  {reviewDrafts.length ? 'Review parsed tasks' : 'AI parse'}
                </span>
              </div>
              <button
                type="button"
                className={styles.composeCloseBtn}
                onClick={closeCompose}
                aria-label="Close AI parse"
              >
                ×
              </button>
            </div>

            {reviewDrafts.length > 0 ? (
              <>
                <div className={styles.composeDockBody}>{renderAiReview()}</div>
                <div className={styles.composeActions} style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                  <button
                    type="button"
                    className={styles.composeBtn}
                    onClick={() => {
                      setReviewDrafts([]);
                      requestAnimationFrame(() => aiTextareaRef.current?.focus());
                    }}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className={`${styles.composeBtn} ${styles.composeBtnPrimary}`}
                    onClick={() => void importApproved()}
                  >
                    Add tasks
                  </button>
                </div>
              </>
            ) : (
              <>
                <textarea
                  ref={aiTextareaRef}
                  className={styles.composeAiTextarea}
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  placeholder="Describe the work in plain language — goals, owners, deadlines, subtasks…"
                  rows={5}
                />
                <div className={styles.composeActions} style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                  <button
                    type="button"
                    className={`${styles.composeBtn} ${styles.composeBtnPrimary}`}
                    onClick={() => void runAiParse()}
                    disabled={aiLoading || !aiInput.trim()}
                  >
                    {aiLoading ? 'Parsing…' : 'Parse with AI'}
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
