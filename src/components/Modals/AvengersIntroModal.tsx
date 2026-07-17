'use client';

import React from 'react';
import Modal from '@/components/Modal/Modal';
import styles from './AvengersIntroModal.module.css';

interface AvengersIntroModalProps {
  isOpen: boolean;
  onAssemble: () => void;
  onKeepRealNames: () => void;
}

export default function AvengersIntroModal({
  isOpen,
  onAssemble,
  onKeepRealNames,
}: AvengersIntroModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onKeepRealNames} title="New: Avengers codenames">
      <div className={styles.body}>
        <p className={styles.lead}>
          Your admin can assign Marvel codenames to teammates. When you turn this on,
          names across the app show as <strong>Iron Man (Alex)</strong> so you
          learn who is who — real names stay in the database.
        </p>
        <p className={styles.hint}>
          You can change this anytime from <strong>My day → Settings</strong> on the
          Tasks dashboard.
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondaryBtn} onClick={onKeepRealNames}>
            Keep real names
          </button>
          <button type="button" className={styles.primaryBtn} onClick={onAssemble}>
            Assemble codenames
          </button>
        </div>
      </div>
    </Modal>
  );
}
