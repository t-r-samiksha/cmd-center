'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  formatAvengerDisplay,
  getStoredAvengersMode,
  realNameShortLabel,
  storeAvengersMode,
  type AvengersModePreference,
} from './avengersMode';
import {
  memberDisplayName,
  type TeamMember,
} from './teamMemberUtils';

interface AvengersModeContextValue {
  enabled: boolean;
  needsIntro: boolean;
  setEnabled: (on: boolean) => void;
  dismissIntro: (choice: AvengersModePreference) => void;
  displayMemberName: (emailOrName: string, members: TeamMember[]) => string;
  /** First token for motivation — codename only when assigned, else real first name */
  memberFirstName: (emailOrName: string, members: TeamMember[]) => string;
}

const AvengersModeContext = createContext<AvengersModeContextValue | null>(null);

export function AvengersModeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<AvengersModePreference | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPreference(getStoredAvengersMode());
    setHydrated(true);
  }, []);

  const enabled = preference === 'on';
  const needsIntro = hydrated && preference === null;

  const setEnabled = useCallback((on: boolean) => {
    const mode: AvengersModePreference = on ? 'on' : 'off';
    storeAvengersMode(mode);
    setPreference(mode);
  }, []);

  const dismissIntro = useCallback((choice: AvengersModePreference) => {
    storeAvengersMode(choice);
    setPreference(choice);
  }, []);

  const resolveMember = useCallback(
    (emailOrName: string, members: TeamMember[]) => {
      const search = emailOrName.toLowerCase().trim();
      const m = members.find(
        (u) =>
          u.email.toLowerCase() === search || u.name.toLowerCase() === search
      );
      const real = memberDisplayName(emailOrName, members);
      return { real, avengerName: m?.avengerName };
    },
    []
  );

  const displayMemberName = useCallback(
    (emailOrName: string, members: TeamMember[]) => {
      const { real, avengerName } = resolveMember(emailOrName, members);
      return formatAvengerDisplay(real, avengerName, enabled);
    },
    [enabled, resolveMember]
  );

  const memberFirstName = useCallback(
    (emailOrName: string, members: TeamMember[]) => {
      const { real, avengerName } = resolveMember(emailOrName, members);
      if (enabled && avengerName?.trim()) {
        return avengerName.trim().split(/\s+/)[0];
      }
      return realNameShortLabel(real) || real.split(/\s+/)[0] || 'there';
    },
    [enabled, resolveMember]
  );

  const value = useMemo(
    () => ({
      enabled,
      needsIntro,
      setEnabled,
      dismissIntro,
      displayMemberName,
      memberFirstName,
    }),
    [enabled, needsIntro, setEnabled, dismissIntro, displayMemberName, memberFirstName]
  );

  return (
    <AvengersModeContext.Provider value={value}>
      {children}
    </AvengersModeContext.Provider>
  );
}

export function useAvengersMode() {
  const ctx = useContext(AvengersModeContext);
  if (!ctx) {
    throw new Error('useAvengersMode must be used within AvengersModeProvider');
  }
  return ctx;
}

/** Safe fallback when provider is not mounted (e.g. tests). */
export function useAvengersModeOptional() {
  return useContext(AvengersModeContext);
}
