'use client';

import React, { createContext, useContext, useState, useCallback } from 'react';
import styles from './Toast.module.css';

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
  position: 'bottom-right' | 'top-right';
  compact: boolean;
}

interface ToastOptions {
  durationMs?: number;
  position?: 'bottom-right' | 'top-right';
  compact?: boolean;
}

interface ToastContextType {
  showToast: (
    message: string,
    type?: 'success' | 'error' | 'info',
    options?: ToastOptions
  ) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'success', options?: ToastOptions) => {
      const id = Math.random().toString(36).substr(2, 9);
      const durationMs = options?.durationMs ?? (message.includes('\n') ? 10000 : 3000);
      const position = options?.position ?? 'bottom-right';
      const compact = options?.compact ?? false;
      setToasts((prev) => [...prev, { id, message, type, position, compact }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className={styles.containerBottom}>
        {toasts
          .filter((toast) => toast.position === 'bottom-right')
          .map((toast) => (
          <div
            key={toast.id}
            className={`${styles.toast} ${styles[toast.type]} ${toast.compact ? styles.toastCompact : ''}`}
          >
            <div className={styles.icon}>
              {toast.type === 'success' && '✓'}
              {toast.type === 'error' && '✕'}
              {toast.type === 'info' && 'ℹ'}
            </div>
            <div className={styles.message}>{toast.message}</div>
          </div>
        ))}
      </div>
      <div className={styles.containerTop}>
        {toasts
          .filter((toast) => toast.position === 'top-right')
          .map((toast) => (
          <div
            key={toast.id}
            className={`${styles.toast} ${styles[toast.type]} ${toast.compact ? styles.toastCompact : ''}`}
          >
            <div className={styles.icon}>
              {toast.type === 'success' && '✓'}
              {toast.type === 'error' && '✕'}
              {toast.type === 'info' && 'ℹ'}
            </div>
            <div className={styles.message}>{toast.message}</div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
};
