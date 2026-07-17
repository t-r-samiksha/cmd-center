'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { CommandTask, Department, StatusColumn, TaskPriority } from '@/types/task';
import { DEPARTMENTS, PRIORITIES } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import { memberDisplayName, memberInitials } from '@/lib/useTeamRoster';
import {
  assigneeEmailMatches,
  normalizeAssigneeEmails,
} from '@/lib/teamMemberUtils';
import { isFullMarketingCommandTask } from '@/lib/marketingTasks';
import {
  resolveCategoryName,
  resolveTaskCategoryId,
  type TaskCategoryDefinition,
} from '@/lib/taskCategories';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import { currentPathWithQuery, withReturnTo } from '@/lib/navigationReturn';
import {
  getDueDateChangesRemaining,
  isDueDateLocked,
} from '@/lib/taskDueDatePolicy';
import { linkifyText } from '@/lib/linkifyText';
import MultiSelectDropdown from '@/components/MultiSelectDropdown/MultiSelectDropdown';
import styles from './Tasks.module.css';

interface TaskDetailPanelProps {
  task: CommandTask | null;
  statusColumns: StatusColumn[];
  teamMembers: TeamMember[];
  currentUserName: string;
  canDelete: boolean;
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<CommandTask>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAddComment: (taskId: string, text: string) => Promise<void>;
  /** Step-scoped categories (marketing tasks on event/program boards). */
  taskCategoryOptions?: TaskCategoryDefinition[];
}

function uid(): string {
  return Math.random().toString(36).slice(2, 9);
}

function formatPanelDate(value?: string): string {
  if (!value) return '—';
  const d = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function deptLabel(id: string): string {
  return DEPARTMENTS.find((d) => d.id === id)?.label || id;
}

function deptLabels(task: CommandTask): string {
  const ids =
    task.departments?.length
      ? task.departments
      : task.department
        ? [task.department]
        : [];
  return ids.map((id) => deptLabel(id)).join(', ') || '—';
}

function priorityLabel(id: string): string {
  return PRIORITIES.find((p) => p.id === id)?.label || id;
}

const ACTIVITY_PREVIEW_COUNT = 2;

function AutoResizeTextarea({
  defaultValue,
  onBlur,
  placeholder,
  className,
}: {
  defaultValue: string;
  onBlur: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useEffect(() => {
    resize();
  }, [defaultValue]);

  return (
    <textarea
      ref={ref}
      className={className}
      defaultValue={defaultValue}
      rows={1}
      placeholder={placeholder}
      onInput={resize}
      onFocus={resize}
      autoFocus
      onBlur={(e) => onBlur(e.target.value)}
    />
  );
}

export default function TaskDetailPanel({
  task,
  statusColumns,
  teamMembers,
  currentUserName,
  canDelete,
  onClose,
  onUpdate,
  onDelete,
  onAddComment,
  taskCategoryOptions = [],
}: TaskDetailPanelProps) {
  const { displayMemberName } = useAvengersMode();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const returnPath = currentPathWithQuery(pathname, searchParams);
  const [comment, setComment] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [subtaskInput, setSubtaskInput] = useState('');
  const [checkInput, setCheckInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [assigneePick, setAssigneePick] = useState('');
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const [activityExpanded, setActivityExpanded] = useState(false);

  useEffect(() => {
    setDescriptionEditing(false);
    setActivityExpanded(false);
  }, [task?.id]);

  if (!task) return null;

  const title = task.title;
  const description = task.description || '';
  const activityItems = [...(task.activity || [])].reverse();
  const hiddenActivityCount = Math.max(
    0,
    activityItems.length - ACTIVITY_PREVIEW_COUNT
  );
  const visibleActivity = activityExpanded
    ? activityItems
    : activityItems.slice(0, ACTIVITY_PREVIEW_COUNT);

  const isLegacyMarketing = Boolean(task.source) && !isFullMarketingCommandTask(task);
  const assigneeEmails = normalizeAssigneeEmails(task.assignees ?? [], teamMembers);
  const dueDateLocked = isDueDateLocked(task);
  const dueDateChangesRemaining = getDueDateChangesRemaining(task);

  const addAssignee = async (email: string) => {
    const normalized = email.toLowerCase().trim();
    if (!normalized || assigneeEmailMatches(assigneeEmails, normalized)) return;
    await onUpdate(task.id, {
      assignees: [...assigneeEmails, normalized],
    });
    setAssigneePick('');
  };

  const removeAssignee = async (email: string) => {
    const target = email.toLowerCase().trim();
    await onUpdate(task.id, {
      assignees: assigneeEmails.filter((a) => a.toLowerCase() !== target),
    });
  };

  const availableAssignees = teamMembers.filter(
    (m) => !assigneeEmailMatches(assigneeEmails, m.email)
  );

  const addTag = async (raw: string) => {
    const t = raw.trim().toLowerCase();
    if (!t || (task.tags ?? []).includes(t)) return;
    await onUpdate(task.id, { tags: [...(task.tags ?? []), t] });
    setTagInput('');
  };

  const addSubtask = async () => {
    if (!subtaskInput.trim()) return;
    await onUpdate(task.id, {
      subtasks: [
        ...(task.subtasks ?? []),
        { id: uid(), title: subtaskInput.trim(), done: false },
      ],
    });
    setSubtaskInput('');
  };

  const addChecklistItem = async () => {
    if (!checkInput.trim()) return;
    await onUpdate(task.id, {
      checklist: [
        ...(task.checklist ?? []),
        { id: uid(), text: checkInput.trim(), done: false },
      ],
    });
    setCheckInput('');
  };

  return (
    <>
      <div className={styles.panelOverlay} onClick={onClose} />
      <aside className={styles.panel} role="dialog" aria-label="Task details">
        <div className={styles.panelHeader}>
          <span className={styles.panelMeta}>
            #{task.id?.slice(0, 8)} · Created{' '}
            {task.createdAt ? new Date(task.createdAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            }) : '—'}
          </span>
          <button type="button" className={styles.panelClose} onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className={styles.panelBody}>
          {task.source && (
            <div className={styles.sourcePanelBlock}>
              <span className={styles.sourcePanelLabel}>
                {task.source.type === 'event'
                  ? 'Event Marketing'
                  : task.source.type === 'campaign'
                    ? 'Campaign Marketing'
                    : task.source.type === 'sales'
                      ? 'Sales Campaign'
                      : 'Platform Event'}
              </span>
              <button
                type="button"
                className={styles.sourceGoBtn}
                onClick={() =>
                  router.push(withReturnTo(task.source!.href, returnPath))
                }
              >
                Open {task.source.parentName}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="M7 17L17 7M17 7H9M17 7v8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {task.source.stageName && (
                <span className={styles.sourcePanelMeta}>Step: {task.source.stageName}</span>
              )}
            </div>
          )}

          {isLegacyMarketing && (
            <p className={styles.sourcePanelHint}>
              Status and assignees can be updated here. Other details are managed on the event page.
            </p>
          )}

          {isLegacyMarketing ? (
            <h2 className={styles.panelTitleReadonly}>{title}</h2>
          ) : (
            <input
              className={styles.panelTitle}
              defaultValue={title}
              key={`title-${task.id}`}
              onBlur={(e) => {
                const next = e.target.value.trim();
                if (next && next !== task.title) {
                  onUpdate(task.id, { title: next });
                }
              }}
            />
          )}

          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>Status</span>
            <div className={styles.fieldValue}>
              <select
                className={styles.fieldSelect}
                value={task.status}
                onChange={(e) => onUpdate(task.id, { status: e.target.value })}
              >
                {statusColumns.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>Departments</span>
            <div className={styles.fieldValue}>
              {isLegacyMarketing ? (
                <span className={styles.fieldReadOnly}>{deptLabels(task)}</span>
              ) : (
                <MultiSelectDropdown
                  values={
                    task.departments?.length
                      ? task.departments
                      : task.department
                        ? [task.department]
                        : []
                  }
                  placeholder="Select departments…"
                  options={DEPARTMENTS.map((d) => ({
                    value: d.id,
                    label: d.label,
                  }))}
                  onChange={(selected) => {
                    const departments = selected as Department[];
                    void onUpdate(task.id, {
                      departments,
                      department: departments[0] || task.department,
                    });
                  }}
                />
              )}
            </div>
          </div>

          {task.source && taskCategoryOptions.length > 0 && (
            <div className={styles.fieldRow}>
              <span className={styles.fieldLabel}>Category</span>
              <div className={styles.fieldValue}>
                <select
                  className={styles.fieldSelect}
                  value={resolveTaskCategoryId(task, taskCategoryOptions)}
                  onChange={(e) => {
                    const categoryId = e.target.value;
                    void onUpdate(task.id, {
                      taskCategoryId: categoryId,
                      taskCategory: resolveCategoryName(categoryId, taskCategoryOptions),
                    });
                  }}
                >
                  {taskCategoryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {task.source && taskCategoryOptions.length === 0 && task.taskCategory && (
            <div className={styles.fieldRow}>
              <span className={styles.fieldLabel}>Category</span>
              <div className={styles.fieldValue}>
                <span className={styles.fieldReadOnly}>{task.taskCategory}</span>
              </div>
            </div>
          )}

          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>Assignees</span>
            <div className={styles.fieldValue}>
              <div className={styles.assigneeList}>
                {assigneeEmails.map((email) => {
                  const name = displayMemberName(email, teamMembers);
                  const realName = memberDisplayName(email, teamMembers);
                  const member = teamMembers.find(
                    (m) => m.email.toLowerCase() === email.toLowerCase()
                  );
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
                        onClick={() => void removeAssignee(email)}
                        aria-label={`Remove ${name}`}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
              {availableAssignees.length > 0 ? (
                <select
                  className={styles.fieldSelect}
                  value={assigneePick}
                  onChange={(e) => {
                    const email = e.target.value;
                    setAssigneePick(email);
                    if (email) void addAssignee(email);
                  }}
                >
                  <option value="">Add assignee…</option>
                  {availableAssignees.map((m) => (
                    <option key={m.email} value={m.email}>
                      {displayMemberName(m.email, teamMembers)}
                    </option>
                  ))}
                </select>
              ) : (
                assigneeEmails.length === 0 && (
                  <span className={styles.fieldHint}>No assignees yet</span>
                )
              )}
            </div>
          </div>

          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>Dates</span>
            <div className={styles.fieldValue}>
              {isLegacyMarketing ? (
                <span className={styles.fieldReadOnly}>
                  {task.startDate && (
                    <>
                      Start {formatPanelDate(task.startDate)}
                      {task.dueDate ? ' · ' : ''}
                    </>
                  )}
                  {task.dueDate ? `Due ${formatPanelDate(task.dueDate)}` : !task.startDate ? '—' : ''}
                </span>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="date"
                      className={styles.fieldInput}
                      value={task.startDate?.slice(0, 10) || ''}
                      onChange={(e) =>
                        onUpdate(task.id, { startDate: e.target.value || undefined })
                      }
                      aria-label="Start date"
                    />
                    <input
                      type="date"
                      className={styles.fieldInput}
                      value={task.dueDate?.slice(0, 10) || ''}
                      onChange={(e) => onUpdate(task.id, { dueDate: e.target.value })}
                      aria-label="Due date"
                      disabled={dueDateLocked}
                    />
                  </div>
                  {dueDateLocked ? (
                    <span className={styles.fieldHint}>
                      Deadline locked — you have already changed it twice.
                    </span>
                  ) : dueDateChangesRemaining < 2 ? (
                    <span className={styles.fieldHint}>
                      {dueDateChangesRemaining} deadline change
                      {dueDateChangesRemaining === 1 ? '' : 's'} remaining
                    </span>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>Priority</span>
            <div className={styles.fieldValue}>
              {isLegacyMarketing ? (
                <span className={styles.fieldReadOnly}>{priorityLabel(task.priority)}</span>
              ) : (
                <select
                  className={styles.fieldSelect}
                  value={task.priority}
                  onChange={(e) =>
                    onUpdate(task.id, { priority: e.target.value as TaskPriority })
                  }
                >
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {(isLegacyMarketing ? task.timeEstimate : true) && (
            <div className={styles.fieldRow}>
              <span className={styles.fieldLabel}>Estimate</span>
              <div className={styles.fieldValue}>
                {isLegacyMarketing ? (
                  <span className={styles.fieldReadOnly}>{task.timeEstimate || '—'}</span>
                ) : (
                  <input
                    className={styles.fieldInput}
                    value={task.timeEstimate || ''}
                    onChange={(e) => onUpdate(task.id, { timeEstimate: e.target.value })}
                    placeholder="e.g. 2h"
                  />
                )}
              </div>
            </div>
          )}

          {(isLegacyMarketing ? (task.tags ?? []).length > 0 : true) && (
            <div className={styles.fieldRow}>
              <span className={styles.fieldLabel}>Tags</span>
              <div className={styles.fieldValue}>
                {isLegacyMarketing ? (
                  <div>
                    {(task.tags ?? []).map((t) => (
                      <span key={t} className={styles.tag}>
                        {t}
                      </span>
                    ))}
                  </div>
                ) : (
                  <>
                    {(task.tags ?? []).map((t) => (
                      <span key={t} className={styles.tag}>
                        {t}
                        <button
                          type="button"
                          className={styles.tagRemove}
                          onClick={() =>
                            onUpdate(task.id, { tags: (task.tags ?? []).filter((x) => x !== t) })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <input
                      className={styles.fieldInput}
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addTag(tagInput);
                        }
                      }}
                      placeholder="Add tag"
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {(isLegacyMarketing ? Boolean(description.trim()) : true) && (
            <>
              <div className={styles.sectionTitle}>Description</div>
              {isLegacyMarketing ? (
                <div className={styles.descriptionView}>
                  {linkifyText(description, styles.descriptionLink)}
                </div>
              ) : descriptionEditing || !description.trim() ? (
                <AutoResizeTextarea
                  key={`desc-${task.id}`}
                  className={`${styles.fieldTextarea} ${styles.fieldTextareaAuto}`}
                  defaultValue={description}
                  placeholder="Add a description…"
                  onBlur={(value) => {
                    setDescriptionEditing(false);
                    if (value !== task.description) {
                      void onUpdate(task.id, { description: value });
                    }
                  }}
                />
              ) : (
                <div
                  className={styles.descriptionView}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDescriptionEditing(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDescriptionEditing(true);
                    }
                  }}
                >
                  {linkifyText(description, styles.descriptionLink)}
                </div>
              )}
            </>
          )}

          {(isLegacyMarketing ? (task.subtasks ?? []).length > 0 : true) && (
            <>
              <div className={styles.sectionTitle}>Subtasks</div>
              {isLegacyMarketing ? (
                <ul className={styles.readOnlyList}>
                  {(task.subtasks ?? []).map((s) => (
                    <li
                      key={s.id}
                      className={`${styles.readOnlyListItem}${s.done ? ` ${styles.readOnlyListItemDone}` : ''}`}
                    >
                      {s.done ? '✓ ' : '○ '}
                      {s.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  {(task.subtasks ?? []).map((s) => (
                    <div key={s.id} className={styles.checkRow}>
                      <input
                        type="checkbox"
                        checked={s.done}
                        onChange={() => {
                          onUpdate(task.id, {
                            subtasks: (task.subtasks ?? []).map((x) =>
                              x.id === s.id ? { ...x, done: !x.done } : x
                            ),
                          });
                        }}
                      />
                      <span style={{ textDecoration: s.done ? 'line-through' : 'none' }}>
                        {s.title}
                      </span>
                    </div>
                  ))}
                  <div className={styles.inlineAdd}>
                    <input
                      value={subtaskInput}
                      onChange={(e) => setSubtaskInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addSubtask()}
                      placeholder="Add subtask"
                    />
                    <button type="button" onClick={addSubtask}>
                      Add
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {(isLegacyMarketing ? (task.checklist ?? []).length > 0 : true) && (
            <>
              <div className={styles.sectionTitle}>Checklist</div>
              {isLegacyMarketing ? (
                <ul className={styles.readOnlyList}>
                  {(task.checklist ?? []).map((c) => (
                    <li
                      key={c.id}
                      className={`${styles.readOnlyListItem}${c.done ? ` ${styles.readOnlyListItemDone}` : ''}`}
                    >
                      {c.done ? '✓ ' : '○ '}
                      {c.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  {(task.checklist ?? []).map((c) => (
                    <div key={c.id} className={styles.checkRow}>
                      <input
                        type="checkbox"
                        checked={c.done}
                        onChange={() => {
                          onUpdate(task.id, {
                            checklist: (task.checklist ?? []).map((x) =>
                              x.id === c.id ? { ...x, done: !x.done } : x
                            ),
                          });
                        }}
                      />
                      <span style={{ textDecoration: c.done ? 'line-through' : 'none' }}>
                        {c.text}
                      </span>
                    </div>
                  ))}
                  <div className={styles.inlineAdd}>
                    <input
                      value={checkInput}
                      onChange={(e) => setCheckInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addChecklistItem()}
                      placeholder="Add checklist item"
                    />
                    <button type="button" onClick={addChecklistItem}>
                      Add
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {(isLegacyMarketing ? (task.comments ?? []).length > 0 : true) && (
            <>
              <div className={styles.sectionTitle}>
                Comments {(task.comments ?? []).length > 0 && `(${(task.comments ?? []).length})`}
              </div>
              {(task.comments ?? []).map((c) => (
                <div key={c.id} className={styles.comment}>
                  <div className={styles.commentAvatar}>
                    {memberInitials(c.author)}
                  </div>
                  <div>
                    <div className={styles.commentMeta}>
                      {c.author} ·{' '}
                      {new Date(c.at).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </div>
                    <div className={styles.commentText}>{c.text}</div>
                  </div>
                </div>
              ))}
              {!isLegacyMarketing && (
                <div className={styles.inlineAdd}>
                  <input
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && comment.trim()) {
                        onAddComment(task.id, comment);
                        setComment('');
                      }
                    }}
                    placeholder="Write a comment…"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (comment.trim()) {
                        onAddComment(task.id, comment);
                        setComment('');
                      }
                    }}
                  >
                    Post
                  </button>
                </div>
              )}
            </>
          )}

          {activityItems.length > 0 && (
            <>
              <div className={styles.sectionTitle}>History</div>
              {visibleActivity.map((a) => (
                <div key={a.id} className={styles.activityItem}>
                  <span className={styles.activityUser}>
                    {a.userName === currentUserName ? 'You' : a.userName || 'Someone'}
                  </span>{' '}
                  {a.text} ·{' '}
                  {new Date(a.at).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </div>
              ))}
              {hiddenActivityCount > 0 && (
                <button
                  type="button"
                  className={styles.showMoreBtn}
                  onClick={() => setActivityExpanded((open) => !open)}
                >
                  {activityExpanded
                    ? 'Show less'
                    : `Show ${hiddenActivityCount} more`}
                </button>
              )}
            </>
          )}

          {canDelete && (
            <>
              {!confirmDelete ? (
                <button
                  type="button"
                  className={styles.deleteBtn}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete task
                </button>
              ) : (
                <div style={{ marginTop: 24, display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className={styles.composeBtn}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    style={{ marginTop: 0 }}
                    onClick={() => onDelete(task.id)}
                  >
                    Confirm delete
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
