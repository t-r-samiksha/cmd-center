'use client';

import React, { useState } from 'react';
import styles from './EventList.module.css';
import { useInitiativeEntity } from '@/lib/useInitiativeEntity';
import {
  getInitiativeConfig,
  getDefaultStagesList,
  getDefaultBundledTemplate,
  withCompletedStage,
  type InitiativeEntityKind,
} from '@/lib/initiativeEntity';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc } from '@/lib/fs';
import { ensureInitiativeArsFields } from '@/lib/eventFormConfig';
import EventSpreadsheetView from './EventSpreadsheetView';
import NewEventModal from '@/components/Modals/NewEventModal';
import { useToast } from '@/components/Toast/ToastContext';
import { useSearchParams } from 'next/navigation';
import { resolveEventColor } from '@/lib/eventColors';
import {
  formatOthersLabel,
  parseInitiativeOwnership,
} from '@/lib/initiativeOwnership';
import { computeInitiativeHealth } from '@/lib/initiativeHealth';
import InitiativeHealthBadge from '@/components/InitiativeHealth/InitiativeHealthBadge';
import { isInitiativeGovernancePending, isInitiativeGovernanceRejected, matchesInitiativeMonthFilter } from '@/lib/marketingGovernance';
import { getInitiativeTaskProgressPercent, computeInitiativePhase, getRoadmapStages } from '@/lib/eventStageProgress';

interface EventListProps {
  onOpenEvent: (id: string) => void;
  initialView?: 'board' | 'table' | 'spreadsheet';
  hideToggle?: boolean;
  layout?: 'vertical' | 'kanban';
  entityKind?: InitiativeEntityKind;
}

const EventList: React.FC<EventListProps> = ({ 
  onOpenEvent, 
  initialView = 'board', 
  hideToggle = false,
  layout: initialLayout = 'kanban',
  entityKind = 'event',
}) => {
  const config = getInitiativeConfig(entityKind);
  const dragDataKey = config.dragDataKey;

  const { items: events, loading, update: updateEvent, add: addEvent } = useInitiativeEntity(entityKind);
  const [view, setView] = useState<'board' | 'spreadsheet'>(initialView === 'table' ? 'spreadsheet' : (initialView as any));
  const [layout, setLayout] = useState<'vertical' | 'kanban'>(initialLayout);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [stages, setStages] = useState<any[]>([]);
  const [formConfig, setFormConfig] = useState<any[]>([]);
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const monthFilter = searchParams.get('month') || new Date().toISOString().slice(0, 7);

  React.useEffect(() => {
    const savedView = localStorage.getItem(config.listViewStorageKey);
    if (savedView === 'board' || savedView === 'spreadsheet') {
      setView(savedView as 'board' | 'spreadsheet');
    }
  }, [config.listViewStorageKey]);

  const handleViewChange = (newView: 'board' | 'spreadsheet') => {
    setView(newView);
    localStorage.setItem(config.listViewStorageKey, newView);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(config.listViewChangeEvent, { detail: newView }));
    }
  };

  React.useEffect(() => {
    const fetchStages = async () => {
      try {
        const [stagesSnap, formConfigSnap] = await Promise.all([
          getDoc(doc(db, 'settings', config.stagesSettingsDoc)),
          getDoc(doc(db, 'settings', 'initiative_form_config'))
        ]);

        if (formConfigSnap.exists()) {
          const data = formConfigSnap.data();
          const loadedFields = ensureInitiativeArsFields(
            Array.isArray(data.formFields)
              ? data.formFields.map((f: any) => ({
                  ...f,
                  options: Array.isArray(f.options)
                    ? f.options
                    : typeof f.options === 'string'
                      ? f.options.split(',').map((s: string) => s.trim())
                      : [],
                }))
              : []
          );
          setFormConfig(loadedFields);
        }

        const fallbackStages = getDefaultStagesList(entityKind);

        if (stagesSnap?.exists()) {
          const fetchedStages = stagesSnap.data().stages || [];
          if (fetchedStages.length > 0) {
            setStages(withCompletedStage(fetchedStages));
          } else {
            setStages(fallbackStages);
          }
        } else {
          setStages(fallbackStages);
          if (config.usesBundledTemplate) {
            await setDoc(doc(db, 'settings', config.stagesSettingsDoc), {
              stages: fallbackStages.filter((s) => s.id !== 'completed'),
              template: getDefaultBundledTemplate(entityKind),
            });
          }
        }
      } catch (err) {
        console.warn('Failed to fetch initiative stages, using defaults:', err);
        setStages(getDefaultStagesList(entityKind));
      }
    };
    fetchStages();
  }, [entityKind, config.stagesSettingsDoc]);

  const handleRenameStage = async (id: string, newName: string) => {
    const updatedStages = stages.map(s => s.id === id ? { ...s, name: newName } : s);
    setStages(updatedStages);
    if (config.usesBundledTemplate) {
      const snap = await getDoc(doc(db, 'settings', config.stagesSettingsDoc));
      const existingTemplate = snap.exists() ? snap.data().template || [] : [];
      await setDoc(doc(db, 'settings', config.stagesSettingsDoc), {
        stages: updatedStages,
        template: existingTemplate,
      });
    } else {
      await setDoc(doc(db, 'settings', config.stagesSettingsDoc), { stages: updatedStages });
    }
    showToast(config.columnRenameToast);
  };

  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData(dragDataKey, id);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent, phaseId: string) => {
    const id = e.dataTransfer.getData(dragDataKey);
    if (!id) return;
    await updateEvent(id, { phase: phaseId });
  };

  const handleCreateEvent = async (data: any) => {
    await addEvent({
      ...data,
      ...(config.defaultTypeLabel ? { type: config.defaultTypeLabel } : {}),
      phase: 'p1',
      budget: data.budget || 0,
      spent: data.spent || 0,
      tasks: {},
      detailedTasks: []
    });
    setIsModalOpen(false);
    showToast(config.createToast);
  };

  if (loading) return <div style={{ padding: '40px' }}>{config.loadingList}</div>;
  const getEffectivePhase = (event: { phase?: string; detailedTasks?: unknown[]; skippedStages?: string[] }) => {
    const stored = String(event.phase || 'p1');
    if (!event.detailedTasks?.length || stages.length === 0) {
      return stored;
    }

    const computed = computeInitiativePhase(event, stages, event.detailedTasks as any);
    if (computed === stored) return stored;

    const roadmap = getRoadmapStages(stages);
    const storedIdx = roadmap.findIndex((s) => String(s.id) === stored);
    const computedIdx =
      computed === 'completed'
        ? roadmap.length
        : roadmap.findIndex((s) => String(s.id) === computed);

    // Advance the board column when tasks are done; keep manual moves ahead of task progress.
    if (computed === 'completed' || (storedIdx >= 0 && computedIdx > storedIdx)) {
      return computed;
    }
    return stored;
  };

  const getEventsByPhase = (phaseId: string) => {
    return events
      .filter(e => {
        const currentPhase = getEffectivePhase(e);
        const matchesPhase = String(currentPhase) === String(phaseId);
        const matchesMonth = matchesInitiativeMonthFilter(e, monthFilter);
        return matchesPhase && matchesMonth;
      })
      .sort((a, b) => {
        const dateA = a.date ? new Date(a.date).getTime() : Infinity;
        const dateB = b.date ? new Date(b.date).getTime() : Infinity;
        return dateA - dateB;
      });
  };

  const getProgress = (item: any) => {
    if (item.detailedTasks?.length > 0 && stages.length > 0) {
      return getInitiativeTaskProgressPercent(item.detailedTasks, stages);
    }
    const tasks = item.tasks as Record<string, number>;
    if (!tasks) return 0;
    const values = Object.values(tasks);
    if (values.length === 0) return 0;
    const sum = values.reduce((a, b) => a + b, 0);
    return Math.round(sum / values.length);
  };

  return (
    <div className={styles.container}>
      {/* Initiative Roadmap Header */}
      <div className={styles.roadmapHeader}>
        <div className={styles.roadmapInfo}>
          <h2>{config.listTitle}</h2>
          <p>{config.listSubtitle}</p>
        </div>
        <div className={styles.roadmapHeaderActions}>
          <div className={styles.viewToggleGroup}>
            <button
              type="button"
              className={`${styles.viewToggleBtn} ${view === 'board' ? styles.viewToggleBtnActive : styles.viewToggleBtnInactive}`}
              onClick={() => handleViewChange('board')}
            >
              Board View
            </button>
            <button
              type="button"
              className={`${styles.viewToggleBtn} ${view === 'spreadsheet' ? styles.viewToggleBtnActive : styles.viewToggleBtnInactive}`}
              onClick={() => handleViewChange('spreadsheet')}
            >
              Table View
            </button>
          </div>
        </div>
      </div>

      {view === 'spreadsheet' ? (
        <EventSpreadsheetView
          entityKind={entityKind}
          events={events.filter(e => matchesInitiativeMonthFilter(e, monthFilter)).sort((a, b) => {
            const dateA = a.date ? new Date(a.date).getTime() : Infinity;
            const dateB = b.date ? new Date(b.date).getTime() : Infinity;
            return dateA - dateB;
          })} 
          updateEvent={updateEvent} 
          loading={loading}
          onOpenEvent={onOpenEvent}
          formConfig={formConfig}
        />
      ) : (
        <div className={layout === 'kanban' ? styles.kanbanContainer : styles.gridContainer}>
          {stages.map((phase, idx) => {
            const phaseEvents = getEventsByPhase(phase.id);
            const colors = ['#9CA3AF', '#8B5CF6', '#F59E0B', '#16A34A', '#EF4444'];
            const columnColor = colors[idx % colors.length];
            
            return (
              <div 
                key={phase.id} 
                className={layout === 'kanban' ? styles.kanbanPhaseSection : styles.phaseSection}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, phase.id)}
              >
                <div className={styles.sectionHdr}>
                  <div className={styles.sectionLine} style={{ background: columnColor }}></div>
                  <input 
                    className={styles.kanbanSectionTitleInput}
                    value={phase.name}
                    onChange={(e) => {
                      const updated = stages.map(s => s.id === phase.id ? { ...s, name: e.target.value } : s);
                      setStages(updated);
                    }}
                    onBlur={(e) => handleRenameStage(phase.id, e.target.value)}
                  />
                  <div className={styles.sectionCount}>{phaseEvents.length} items</div>
                </div>
                
                <div className={layout === 'kanban' ? styles.kanbanCardGrid : styles.cardGrid}>
                  {phaseEvents.length > 0 ? (
                    phaseEvents.map(event => {
                      const eventColor = resolveEventColor(event, formConfig);
                      const health = computeInitiativeHealth(event);
                      const isPendingApproval = isInitiativeGovernancePending(event.governanceStatus);
                      const isRejected = isInitiativeGovernanceRejected(event.governanceStatus);
                      const healthCardClass =
                        health.color === 'red'
                          ? styles.premiumCardHealthRed
                          : health.color === 'amber'
                            ? styles.premiumCardHealthAmber
                            : '';
                      const progressFillClass =
                        health.color === 'red'
                          ? styles.pProgressFillRed
                          : health.color === 'amber'
                            ? styles.pProgressFillAmber
                            : '';
                      return (
                      <div 
                        key={event.id} 
                        className={`${styles.premiumCard} ${healthCardClass}`.trim()} 
                        onClick={() => onOpenEvent(event.id)}
                        draggable
                        onDragStart={(e) => handleDragStart(e, event.id)}
                        style={eventColor ? { borderTop: `3px solid ${eventColor}` } : {}}
                      >
                        <div className={styles.cardMain}>
                          <div className={styles.cardTitleRow}>
                            <div className={styles.pCardTitle}>{event.name}</div>
                            {isPendingApproval && (
                              <span className={styles.governanceBadge}>Pending approval</span>
                            )}
                            {isRejected && (
                              <span className={`${styles.governanceBadge} ${styles.governanceBadgeRejected}`}>
                                Rejected
                              </span>
                            )}
                            <InitiativeHealthBadge health={health} />
                          </div>
                          
                          <div className={styles.pCardMeta}>
                            {config.defaultTypeLabel ? (event.type || config.entityTag) : event.city} · {event.date}
                          </div>
                          {(event.targetKpi || event.achievedKpi) && (
                            <div className={styles.pCardMeta} style={{ fontSize: '10px', marginTop: '6px', opacity: 0.9 }}>
                              Target KPI: {event.targetKpi || '—'} · Achieved: {event.achievedKpi || '—'}
                            </div>
                          )}
                          <div className={styles.pProgressWrap}>
                            <div className={styles.pProgressLabel}>
                              <span>Progress</span>
                              <span>{getProgress(event)}%</span>
                            </div>
                            <div className={styles.pProgressBar}>
                              <div
                                className={`${styles.pProgressFill} ${progressFillClass}`.trim()}
                                style={{ width: `${getProgress(event)}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className={styles.cardFooter}>
                          <div className={styles.footerLeft}>
                            {(() => {
                              const { owner, others } = parseInitiativeOwnership(
                                event.owner,
                                event.others
                              );
                              const othersLabel = formatOthersLabel(others);
                              return (
                                <>
                                  <div className={styles.avatar}>{owner?.[0] || 'U'}</div>
                                  <span>
                                    {owner || 'Unassigned'}
                                    {othersLabel ? ` +${others.length}` : ''}
                                  </span>
                                </>
                              );
                            })()}
                          </div>
                          <div className={styles.footerRight}>
                          </div>
                        </div>
                      </div>
                      );
                    })
                  ) : (
                    <div className={styles.emptyStageMsg}>
                      No initiatives currently in this stage.
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default EventList;
