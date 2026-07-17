'use client';

import React from 'react';
import { formatDueDateLabel } from '@/lib/taskDashboard';
import FilterSelect from './FilterSelect';
import styles from './Tasks.module.css';

export type DueDateFilterValue = 'all' | 'today' | string;

interface TaskDueDateFilterProps {
  value: DueDateFilterValue;
  onChange: (value: DueDateFilterValue) => void;
  compact?: boolean;
}

function isSpecificDueDate(value: string): boolean {
  return value !== 'all' && value !== 'today';
}

export default function TaskDueDateFilter({
  value,
  onChange,
  compact = false,
}: TaskDueDateFilterProps) {
  const specificDate = isSpecificDueDate(value);
  const selectValue = specificDate ? 'custom' : value;

  const options = [
    { value: 'all', label: 'All dates' },
    { value: 'today', label: 'Today' },
    ...(specificDate ? [{ value: 'custom', label: formatDueDateLabel(value) }] : []),
  ];

  return (
    <>
      <FilterSelect
        compact={compact}
        ariaLabel="Filter by due date"
        value={selectValue}
        onChange={(v) => {
          if (v === 'all' || v === 'today') {
            onChange(v);
          }
        }}
        options={options}
      />
      <input
        type="date"
        className={`${styles.dateInput} ${compact ? styles.dateInputCompact : ''}`}
        aria-label="Pick a specific due date"
        value={specificDate ? value : ''}
        onChange={(e) => {
          const picked = e.target.value;
          if (picked) onChange(picked);
        }}
      />
    </>
  );
}
