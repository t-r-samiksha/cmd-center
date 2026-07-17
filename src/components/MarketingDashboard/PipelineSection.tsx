'use client';

import React from 'react';
import shared from './MarketingDashboard.shared.module.css';
import type { StageAggregate } from '@/lib/marketingAggregations';

interface Props {
  stages: StageAggregate[];
  stagesMap: Record<string, string>;
  activePhase: string;
  onPhaseClick: (phase: string) => void;
}

export default function PipelineSection({
  stages,
  stagesMap,
  activePhase,
  onPhaseClick,
}: Props) {
  const max = Math.max(...stages.map((s) => s.count), 1);

  return (
    <section className={`${shared.section} ${shared.sectionFill}`}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Event pipeline</h2>
          <p className={shared.sectionSub}>Click a stage to filter</p>
        </div>
      </div>
      {stages.length === 0 ? (
        <div className={`${shared.sectionBody} ${shared.emptyState}`}>No initiatives in this month.</div>
      ) : (
        <div className={`${shared.sectionBody} ${shared.pipelineRow}`}>
          {stages.map((s) => (
            <button
              key={s.phase}
              type="button"
              className={`${shared.pipelineStage} ${activePhase === s.phase ? shared.pipelineStageActive : ''}`}
              onClick={() => onPhaseClick(s.phase)}
            >
              <div className={shared.pipelineCount}>{s.count}</div>
              <div className={shared.pipelineLabel}>{stagesMap[s.phase] || s.phase}</div>
              <div className={shared.progressTrack} style={{ marginTop: 8 }}>
                <div
                  className={shared.progressFill}
                  style={{ width: `${Math.round((s.count / max) * 100)}%` }}
                />
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
