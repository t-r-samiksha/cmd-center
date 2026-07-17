'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import styles from './MultiSelectDropdown.module.css';
import type { MultiSelectOption } from './MultiSelectDropdown';

const TYPEAHEAD_RESET_MS = 500;

interface SelectDropdownProps {
  id?: string;
  value: string;
  options: MultiSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  size?: 'default' | 'compact' | 'modal';
  onBlur?: () => void;
}

function findTypeaheadMatches(buffer: string, options: MultiSelectOption[]): MultiSelectOption[] {
  if (!buffer) return [];
  const query = buffer.toLowerCase();
  return options.filter((opt) => opt.label.toLowerCase().startsWith(query));
}

export default function SelectDropdown({
  id,
  value,
  options,
  onChange,
  placeholder = 'Select…',
  disabled = false,
  size = 'default',
  onBlur,
}: SelectDropdownProps) {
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

  const closeMenu = useCallback(() => {
    setOpen(false);
    onBlur?.();
  }, [onBlur]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        closeMenu();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, closeMenu]);

  useEffect(() => {
    if (!open) return;
    const selectedIndex = options.findIndex((opt) => opt.value === value);
    const nextIndex = selectedIndex >= 0 ? selectedIndex : 0;
    setHighlightIndex(nextIndex);
    requestAnimationFrame(() => scrollToIndex(nextIndex));
  }, [open, options, value, scrollToIndex]);

  const pickValue = (next: string) => {
    onChange(next);
    setOpen(false);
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

    pickValue(matches[cycleIndex].value);
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (event.key === 'Tab') {
      if (open) closeMenu();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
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
      if (option) pickValue(option.value);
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

  const selectedLabel =
    options.find((opt) => opt.value === value)?.label || value || placeholder;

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
          className={`${styles.triggerLabel} ${!value ? styles.placeholder : ''}`.trim()}
        >
          {selectedLabel}
        </span>
        <span className={styles.chevron} aria-hidden />
      </button>

      {open ? (
        <ul className={styles.menu} role="listbox">
          {options.map((option, index) => {
            const selected = option.value === value;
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
                  onClick={() => pickValue(option.value)}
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
