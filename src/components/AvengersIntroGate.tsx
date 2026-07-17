'use client';

import React from 'react';
import { useAvengersMode } from '@/lib/avengers-mode-context';
import AvengersIntroModal from '@/components/Modals/AvengersIntroModal';

export default function AvengersIntroGate() {
  const { needsIntro, dismissIntro } = useAvengersMode();

  return (
    <AvengersIntroModal
      isOpen={needsIntro}
      onAssemble={() => dismissIntro('on')}
      onKeepRealNames={() => dismissIntro('off')}
    />
  );
}
