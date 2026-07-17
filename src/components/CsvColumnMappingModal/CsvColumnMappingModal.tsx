'use client';

import React, { useEffect, useMemo, useState } from 'react';
import styles from './CsvColumnMappingModal.module.css';

interface CsvColumnMappingModalProps {
  isOpen: boolean;
  title: string;
  headers: string[];
  rowCount: number;
  /** Existing visible columns when extending schema */
  initialVisible?: string[];
  initialPrimary?: string;
  newHeadersOnly?: string[];
  onClose: () => void;
  onConfirm: (visibleColumns: string[], primaryColumn: string) => void;
}

const CsvColumnMappingModal: React.FC<CsvColumnMappingModalProps> = ({
  isOpen,
  title,
  headers,
  rowCount,
  initialVisible,
  initialPrimary,
  newHeadersOnly,
  onClose,
  onConfirm,
}) => {
  const displayHeaders = useMemo(() => {
    if (newHeadersOnly && newHeadersOnly.length > 0) {
      return Array.from(new Set([...(initialVisible ?? []), ...newHeadersOnly]));
    }
    return headers;
  }, [headers, initialVisible, newHeadersOnly]);

  const [visible, setVisible] = useState<Set<string>>(new Set());
  const [primary, setPrimary] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const nextVisible = new Set(
      initialVisible?.length
        ? [...initialVisible, ...(newHeadersOnly ?? [])]
        : headers
    );
    setVisible(nextVisible);
    setPrimary(initialPrimary && nextVisible.has(initialPrimary) ? initialPrimary : '');
    setError('');
  }, [isOpen, headers, initialVisible, initialPrimary, newHeadersOnly]);

  if (!isOpen) return null;

  const toggle = (header: string) => {
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(header)) {
        next.delete(header);
        if (primary === header) setPrimary('');
      } else {
        next.add(header);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    const visibleColumns = displayHeaders.filter((h) => visible.has(h));
    if (visibleColumns.length === 0) {
      setError('Select at least one column to include.');
      return;
    }
    if (!primary || !visible.has(primary)) {
      setError('Choose a primary column (used as the card title).');
      return;
    }
    onConfirm(visibleColumns, primary);
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2>{title}</h2>
          <p>
            {rowCount} row{rowCount === 1 ? '' : 's'} in file · pick columns to show and one primary
            field
          </p>
        </div>
        <div className={styles.body}>
          <div className={styles.preview}>
            {newHeadersOnly?.length
              ? `New columns detected: ${newHeadersOnly.join(', ')}`
              : 'Include only the columns you want on cards and the table.'}
          </div>
          <div className={styles.columnList}>
            {displayHeaders.map((header) => (
              <div key={header} className={styles.columnRow}>
                <input
                  type="checkbox"
                  checked={visible.has(header)}
                  onChange={() => toggle(header)}
                  id={`col-${header}`}
                />
                <label htmlFor={`col-${header}`}>{header}</label>
                <input
                  type="radio"
                  name="primaryColumn"
                  checked={primary === header}
                  disabled={!visible.has(header)}
                  onChange={() => setPrimary(header)}
                  title="Primary column"
                />
              </div>
            ))}
          </div>
          {error && <p className={styles.error}>{error}</p>}
        </div>
        <div className={styles.footer}>
          <button type="button" className={styles.btnSecondary} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={styles.btnPrimary} onClick={handleConfirm}>
            Continue import
          </button>
        </div>
      </div>
    </div>
  );
};

export default CsvColumnMappingModal;
