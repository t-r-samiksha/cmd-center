'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  buildMomentumFeedback,
  burstTone,
  type MomentumBurstVariant,
} from '@/lib/taskMomentumCelebrate';
import { normalizeMomentumStatus } from '@/lib/taskMomentumStats';
import type { MomentumTransitionContext } from '@/lib/taskMomentumStats';
import { useToast } from '@/components/Toast/ToastContext';
import styles from './MomentumCelebration.module.css';

interface MomentumCelebrationContextValue {
  celebrateStatusChange: (
    oldStatus: string,
    newStatus: string,
    pointsTodayBefore?: number,
    context?: MomentumTransitionContext
  ) => void;
}

interface ConfettiPiece {
  id: string;
  side: 'left' | 'right';
  color: string;
  shape: 'rect' | 'circle';
  tx: number;
  ty: number;
  rot: number;
  delayMs: number;
  size: number;
}

interface CornerBadge {
  id: string;
  side: 'left' | 'right';
  label: string;
  variant: MomentumBurstVariant;
}

const MomentumCelebrationContext =
  createContext<MomentumCelebrationContextValue | null>(null);

const PIECE_LIFETIME_MS = 2800;

function uid(): string {
  return Math.random().toString(36).slice(2, 11);
}

function badgeLabel(variant: MomentumBurstVariant): string | null {
  switch (variant) {
    case 'done':
      return 'Done!';
    case 'review':
      return 'Review!';
    case 'progress':
      return 'Chalo!';
    default:
      return null;
  }
}

function spawnConfetti(variant: MomentumBurstVariant): ConfettiPiece[] {
  const tone = burstTone(variant);
  const palette = [tone.primary, tone.secondary, '#ffffff', tone.primary];
  const count = variant === 'done' ? 34 : variant === 'review' ? 26 : 20;

  return Array.from({ length: count }, (_, i) => {
    const side: 'left' | 'right' = i % 2 === 0 ? 'left' : 'right';
    const spread = 40 + (i % 9) * 22;
    const lift = 120 + (i % 7) * 38;
    return {
      id: uid(),
      side,
      color: palette[i % palette.length],
      shape: i % 3 === 0 ? 'circle' : 'rect',
      tx: side === 'left' ? spread : -spread,
      ty: -lift,
      rot: -180 + (i % 12) * 32,
      delayMs: (i % 5) * 35,
      size: variant === 'done' ? 10 + (i % 4) * 2 : 8 + (i % 3) * 2,
    };
  });
}

function spawnBadges(variant: MomentumBurstVariant): CornerBadge[] {
  const label = badgeLabel(variant);
  if (!label) return [];
  return [
    { id: uid(), side: 'left', label, variant },
    { id: uid(), side: 'right', label, variant },
  ];
}

export function MomentumCelebrationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { showToast } = useToast();
  const [mounted, setMounted] = useState(false);
  const [pieces, setPieces] = useState<ConfettiPiece[]>([]);
  const [badges, setBadges] = useState<CornerBadge[]>([]);
  const cleanupRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const celebrateStatusChange = useCallback(
    (
      oldStatus: string,
      newStatus: string,
      pointsTodayBefore?: number,
      context?: MomentumTransitionContext
    ) => {
      const from = normalizeMomentumStatus(oldStatus);
      const to = normalizeMomentumStatus(newStatus);
      const feedback = buildMomentumFeedback(from, to, pointsTodayBefore, context);
      if (!feedback) return;

      showToast(
        feedback.toastMessage,
        feedback.delta > 0 ? 'success' : 'info',
        { position: 'top-right', durationMs: 2400, compact: true }
      );

      if (feedback.delta <= 0) return;

      const batch = spawnConfetti(feedback.burstVariant);
      const badgeBatch = spawnBadges(feedback.burstVariant);

      setPieces((prev) => [...prev, ...batch]);
      setBadges((prev) => [...prev, ...badgeBatch]);

      if (cleanupRef.current) clearTimeout(cleanupRef.current);
      cleanupRef.current = setTimeout(() => {
        const removePieceIds = new Set(batch.map((p) => p.id));
        const removeBadgeIds = new Set(badgeBatch.map((b) => b.id));
        setPieces((prev) => prev.filter((p) => !removePieceIds.has(p.id)));
        setBadges((prev) => prev.filter((b) => !removeBadgeIds.has(b.id)));
        cleanupRef.current = null;
      }, PIECE_LIFETIME_MS);
    },
    [showToast]
  );

  const overlay =
    mounted && (pieces.length > 0 || badges.length > 0) ? (
      <div className={styles.stage} aria-hidden>
        {badges.map((badge) => (
          <div
            key={badge.id}
            className={`${styles.cornerBadge} ${badge.side === 'left' ? styles.cornerBadgeLeft : styles.cornerBadgeRight} ${styles[`badge_${badge.variant}`]}`}
          >
            {badge.label}
          </div>
        ))}
        {pieces.map((piece) => (
          <span
            key={piece.id}
            className={`${styles.piece} ${piece.side === 'left' ? styles.pieceLeft : styles.pieceRight} ${piece.shape === 'circle' ? styles.pieceCircle : styles.pieceRect}`}
            style={
              {
                '--tx': `${piece.tx}px`,
                '--ty': `${piece.ty}px`,
                '--rot': `${piece.rot}deg`,
                '--delay': `${piece.delayMs}ms`,
                '--size': `${piece.size}px`,
                '--color': piece.color,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    ) : null;

  return (
    <MomentumCelebrationContext.Provider value={{ celebrateStatusChange }}>
      {children}
      {mounted && overlay ? createPortal(overlay, document.body) : null}
    </MomentumCelebrationContext.Provider>
  );
}

export function useMomentumCelebration(): MomentumCelebrationContextValue {
  const ctx = useContext(MomentumCelebrationContext);
  if (!ctx) {
    throw new Error(
      'useMomentumCelebration must be used within MomentumCelebrationProvider'
    );
  }
  return ctx;
}
