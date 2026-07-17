'use client';

import React, { useState } from 'react';
import styles from './PromptModal.module.css';

interface PromptModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  placeholder?: string;
  onClose: () => void;
  onSubmit: (value: string) => void;
}

const PromptModal: React.FC<PromptModalProps> = ({ isOpen, title, message, placeholder, onClose, onSubmit }) => {
  const [value, setValue] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value.trim()) {
      onSubmit(value);
      setValue('');
      onClose();
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <h3>{title}</h3>
          <button className={styles.closeBtn} onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit} className={styles.body}>
          <p className={styles.message}>{message}</p>
          <input 
            autoFocus
            className={styles.input}
            value={value}
            onChange={e => setValue(e.target.value)}
            placeholder={placeholder}
          />
          <div className={styles.footer}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button type="submit" className={styles.submitBtn}>Submit</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PromptModal;
