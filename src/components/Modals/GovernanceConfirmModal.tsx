'use client';

import React, { useState } from 'react';
import styles from './Modal.module.css';

interface GovernanceConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

const GovernanceConfirmModal: React.FC<GovernanceConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Submit for approval',
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <div className={styles.modalHeader}>
          <h2>{title}</h2>
          <button type="button" className={styles.closeBtn} onClick={onClose}>×</button>
        </div>
        <div className={styles.form}>
          <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--text2)', lineHeight: 1.5 }}>
            {message}
          </p>
          <div className={styles.field}>
            <label>Reason (optional)</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this needed on short notice?"
              rows={3}
            />
          </div>
          <div className={styles.footer}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.submitBtn}
              onClick={() => onConfirm(reason)}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GovernanceConfirmModal;
