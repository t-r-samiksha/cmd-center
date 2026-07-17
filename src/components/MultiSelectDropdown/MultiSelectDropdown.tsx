'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import styles from './MultiSelectDropdown.module.css';

const TYPEAHEAD_RESET_MS = 500;

export interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectDropdownProps {
  id?: string;
  values: string[];
  options: MultiSelectOption[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  /** compact = event detail fields; modal = new event / forms */
  size?: 'default' | 'compact' | 'modal';
}

function summarizeSelection(
  values: string[],
  options: MultiSelectOption[],
  placeholder: string
): string {
  if (values.length === 0) return placeholder;
  const labels = values
    .map((value) => options.find((opt) => opt.value === value)?.label || value)
    .filter(Boolean);
  if (labels.length === 0) return placeholder;
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]}, ${labels[1]}`;
  return `${labels[0]} +${labels.length - 1} more`;
}

function findTypeaheadMatches(buffer: string, options: MultiSelectOption[]): MultiSelectOption[] {
  if (!buffer) return [];
  const query = buffer.toLowerCase();
  return options.filter((opt) => opt.label.toLowerCase().startsWith(query));
}

export default function MultiSelectDropdown({
  id,
  values,
  options,
  onChange,
  placeholder = 'Select…',
  disabled = false,
  size = 'default',
}: MultiSelectDropdownProps) {
  const autoId = useId();
  const controlId = id || autoId;
  const rootRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const typeaheadRef = useRef({ buffer: '', timer: 0, cycleIndex: 0 });
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);

  const scrollToIndex = useCallback((index: number) => {
    optionRefs.current[index]?.scrollIntoView({ block: 'nearest' });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const selectedIndex = options.findIndex((opt) => values.includes(opt.value));
    const nextIndex = selectedIndex >= 0 ? selectedIndex : 0;
    setHighlightIndex(nextIndex);
    requestAnimationFrame(() => scrollToIndex(nextIndex));
  }, [open, options, values, scrollToIndex]);

  const selectValue = useCallback(
    (value: string) => {
      if (!values.includes(value)) {
        onChange([...values, value]);
      }
    },
    [onChange, values]
  );

  const toggleValue = (value: string) => {
    if (values.includes(value)) {
      onChange(values.filter((v) => v !== value));
    } else {
      onChange([...values, value]);
    }
  };

  const applyTypeahead = (key: string) => {
    const state = typeaheadRef.current;
    window.clearTimeout(state.timer);

    const sameLetterRepeat =
      state.buffer.length === 1 && state.buffer.toLowerCase() === key.toLowerCase();
    let buffer = sameLetterRepeat ? key : state.buffer + key;
    let cycleIndex = sameLetterRepeat ? state.cycleIndex + 1 : 0;

    let matches = findTypeaheadMatches(buffer, options);
    if (!matches.length) {
      matches = findTypeaheadMatches(key, options);
      if (!matches.length) return;
      buffer = key;
      cycleIndex = 0;
    }

    cycleIndex %= matches.length;
    state.buffer = buffer;
    state.cycleIndex = cycleIndex;
    state.timer = window.setTimeout(() => {
      typeaheadRef.current.buffer = '';
      typeaheadRef.current.cycleIndex = 0;
    }, TYPEAHEAD_RESET_MS);

    const match = matches[cycleIndex];
    selectValue(match.value);
    setOpen(false);
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (event.key === 'Tab') {
      if (open) setOpen(false);
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = (highlightIndex + delta + options.length) % options.length;
      setHighlightIndex(next);
      scrollToIndex(next);
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const option = options[highlightIndex];
      if (option) toggleValue(option.value);
      return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      applyTypeahead(event.key);
    }
  };

  const sizeClass =
    size === 'compact'
      ? styles.compact
      : size === 'modal'
        ? styles.modal
        : styles.default;

  return (
    <div
      ref={rootRef}
      className={`${styles.root} ${sizeClass} ${open ? styles.open : ''} ${
        disabled ? styles.disabled : ''
      }`.trim()}
    >
      <button
        type="button"
        id={controlId}
        className={styles.trigger}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span
          className={`${styles.triggerLabel} ${
            values.length === 0 ? styles.placeholder : ''
          }`.trim()}
        >
          {summarizeSelection(values, options, placeholder)}
        </span>
        <span className={styles.chevron} aria-hidden />
      </button>

      {open ? (
        <ul className={styles.menu} role="listbox" aria-multiselectable>
          {options.map((option, index) => {
            const selected = values.includes(option.value);
            const highlighted = index === highlightIndex;
            return (
              <li key={option.value} role="option" aria-selected={selected}>
                <button
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  type="button"
                  className={`${styles.option} ${selected ? styles.optionSelected : ''} ${
                    highlighted ? styles.optionHighlighted : ''
                  }`.trim()}
                  onClick={() => toggleValue(option.value)}
                  onMouseEnter={() => setHighlightIndex(index)}
                >
                  <span className={styles.check} aria-hidden>
                    {selected ? '✓' : ''}
                  </span>
                  <span>{option.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
