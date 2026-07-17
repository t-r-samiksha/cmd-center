'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { getDefaultAppRoute } from '@/lib/salesAccess';
import { useRouter } from 'next/navigation';
import styles from './login.module.css';
import ThemeToggle from '@/components/ThemeToggle/ThemeToggle';

export default function LoginPage() {
  const { user, signIn, loading, mockMode, allowedEmails } = useAuth();
  const router = useRouter();
  const [selected, setSelected] = useState('');

  useEffect(() => {
    if (!loading && user) {
      router.push(getDefaultAppRoute(user.email));
    }
  }, [user, loading, router]);

  if (loading) return <div className={styles.container}>Loading...</div>;

  return (
    <div className={styles.container}>
      <div className={styles.themeWrap}>
        <ThemeToggle />
      </div>
      <div className={styles.card}>
        <div className={styles.logoMark}>Hi<span>Devs</span></div>
        <h1 className={styles.title}>Command Center</h1>
        <p className={styles.subtitle}>Sign in to access your dashboard</p>

        {mockMode ? (
          <>
            <label className={styles.subtitle} htmlFor="mock-email" style={{ display: 'block', marginBottom: 8 }}>
              Sign in as
            </label>
            <select
              id="mock-email"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              style={{
                width: '100%',
                marginBottom: 16,
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--border, #ddd)',
                background: 'var(--bg, #fff)',
                color: selected ? 'var(--text, #111)' : 'var(--text3, #888)',
              }}
            >
              <option value="" disabled>
                Select
              </option>
              {allowedEmails.map((email) => (
                <option key={email} value={email}>
                  {email}
                </option>
              ))}
            </select>
            <button
              className={styles.googleBtn}
              disabled={!selected}
              onClick={() => selected && signIn(selected)}
            >
              Continue
            </button>
          </>
        ) : (
          <button className={styles.googleBtn} onClick={() => signIn()}>
            <svg width="18" height="18" viewBox="0 0 18 18">
              <path fill="#4285F4" d="M17.64 9.2c0-.63-.06-1.25-.16-1.84H9v3.49h4.84a4.14 4.14 0 0 1-1.8 2.71v2.26h2.91a8.78 8.78 0 0 0 2.69-6.62z"/>
              <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.8.54-1.83.86-3.05.86-2.34 0-4.33-1.58-5.04-3.71H.95v2.33A8.99 8.99 0 0 0 9 18z"/>
              <path fill="#FBBC05" d="M3.96 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.95a8.99 8.99 0 0 0 0 8.08l3.01-2.33z"/>
              <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35L15 2.46A8.99 8.99 0 0 0 9 0 8.99 8.99 0 0 0 .95 4.96l3.01 2.33c.71-2.13 2.7-3.71 5.04-3.71z"/>
            </svg>
            Sign in with Google
          </button>
        )}
      </div>
    </div>
  );
}
