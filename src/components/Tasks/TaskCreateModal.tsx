'use client';

import React, { useEffect, useState } from 'react';
import Modal from '@/components/Modal/Modal';
import type { CommandTaskInput, Department, TaskPriority } from '@/types/task';
import { DEPARTMENTS, PRIORITIES } from '@/types/task';
import type { TeamMember } from '@/lib/useTeamRoster';
import {
  GENERAL_TASK_CATEGORY_ID,
  type TaskCategoryDefinition,
} from '@/lib/taskCategories';
import MultiSelectDropdown from '@/components/MultiSelectDropdown/MultiSelectDropdown';
import styles from './Tasks.module.css';

interface TaskCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: CommandTaskInput) => Promise<void>;
  teamMembers: TeamMember[];
  defaultStatus?: string;
  createdBy?: string;
  /** Task category catalog for this initiative type. */
  taskCategorySuggestions?: TaskCategoryDefinition[];
}

function resolveDepartments(
  departments: Department[] | undefined,
  department: Department | undefined
): Department[] {
  if (departments?.length) return departments;
  if (department) return [department];
  return [];
}

const emptyForm = (status: string, createdBy?: string): CommandTaskInput => ({
  title: '',
  description: '',
  status,
  priority: 'medium',
  assignees: [],
  department: 'product',
  departments: [],
  dueDate: new Date().toISOString().slice(0, 10),
  tags: [],
  subtasks: [],
  checklist: [],
  createdBy,
});

export default function TaskCreateModal({
  isOpen,
  onClose,
  onSubmit,
  teamMembers,
  defaultStatus = 'todo',
  createdBy,
  taskCategorySuggestions = [],
}: TaskCreateModalProps) {
  const [form, setForm] = useState<CommandTaskInput>(() => emptyForm(defaultStatus, createdBy));

  useEffect(() => {
    if (isOpen) {
      setForm(emptyForm(defaultStatus, createdBy));
      setError(null);
    }
  }, [isOpen, defaultStatus, createdBy]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleAssigneesChange = (selected: string[]) => {
    setForm((f) => ({ ...f, assignees: selected }));
  };

  const handleDepartmentsChange = (selected: Department[]) => {
    setForm((f) => ({
      ...f,
      departments: selected,
      department: selected[0] ?? f.department,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.title.trim()) {
      setError('Title is required');
      return;
    }
    if (!form.assignees.length) {
      setError('Select at least one assignee');
      return;
    }
    const departments = resolveDepartments(form.departments, form.department);
    if (!departments.length) {
      setError('Select at least one department');
      return;
    }
    if (!form.dueDate) {
      setError('Due date is required');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        ...form,
        departments,
        department: departments[0],
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add task">
      <form onSubmit={handleSubmit}>
        <div className={styles.fieldRow}>
          <label className={styles.fieldLabel} htmlFor="task-title">Title</label>
          <div className={styles.fieldValue}>
            <input
              id="task-title"
              className={styles.fieldInput}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="What needs to be done?"
              autoFocus
            />
          </div>
        </div>

        {taskCategorySuggestions.length > 0 && (
          <div className={styles.fieldRow}>
            <label className={styles.fieldLabel} htmlFor="task-category">Task category</label>
            <div className={styles.fieldValue}>
              <select
                id="task-category"
                className={styles.fieldSelect}
                value={form.taskCategoryId || GENERAL_TASK_CATEGORY_ID}
                onChange={(e) =>
                  setForm((f) => ({ ...f, taskCategoryId: e.target.value }))
                }
              >
                {taskCategorySuggestions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className={styles.fieldRow}>
          <label className={styles.fieldLabel} htmlFor="task-assignees">Assignees</label>
          <div className={styles.fieldValue}>
            <MultiSelectDropdown
              id="task-assignees"
              values={form.assignees}
              placeholder="Select assignees…"
              options={teamMembers.map((m) => ({
                value: m.email,
                label: m.name,
              }))}
              onChange={handleAssigneesChange}
            />
          </div>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.fieldLabel} htmlFor="task-dept">Departments</label>
          <div className={styles.fieldValue}>
            <MultiSelectDropdown
              id="task-dept"
              values={form.departments ?? []}
              placeholder="Select departments…"
              options={DEPARTMENTS.map((d) => ({
                value: d.id,
                label: d.label,
              }))}
              onChange={(selected) =>
                handleDepartmentsChange(selected as Department[])
              }
            />
          </div>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.fieldLabel} htmlFor="task-due">Due date</label>
          <div className={styles.fieldValue}>
            <input
              id="task-due"
              type="date"
              className={styles.fieldInput}
              value={form.dueDate}
              onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
            />
          </div>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.fieldLabel} htmlFor="task-priority">Priority</label>
          <div className={styles.fieldValue}>
            <select
              id="task-priority"
              className={styles.fieldSelect}
              value={form.priority}
              onChange={(e) =>
                setForm((f) => ({ ...f, priority: e.target.value as TaskPriority }))
              }
            >
              {PRIORITIES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.fieldLabel} htmlFor="task-desc">Description</label>
          <div className={styles.fieldValue}>
            <textarea
              id="task-desc"
              className={styles.fieldTextarea}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
            />
          </div>
        </div>

        {error && (
          <p style={{ color: 'var(--red)', fontSize: 12, marginTop: 8 }}>{error}</p>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
          <button type="button" className={styles.composeBtn} onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className={`${styles.composeBtn} ${styles.composeBtnPrimary}`}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Create task'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
