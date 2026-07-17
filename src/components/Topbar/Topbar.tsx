import React, { useEffect, useState } from 'react';
import styles from './Topbar.module.css';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  MARKETING_ACTION_STATE_EVENT,
  MARKETING_GENERATE_INSIGHTS_EVENT,
  MARKETING_LUMA_SYNC_EVENT,
  type MarketingActionState,
} from '@/lib/marketingTopbarEvents';
import { currentMonthKey } from '@/lib/calendarDateUtils';

export const TASKS_NEW_TASK_EVENT = 'hidevs:tasks-new-task';

interface TopbarProps {
  title: string;
  onNewEvent?: () => void;
  onExport?: () => void;
  showMonth?: boolean;
  showSync?: boolean;
  showNew?: boolean;
  showExport?: boolean;
  /** Tasks page — opens create-task modal in page content */
  showNewTask?: boolean;
  /** Tasks page — search bar synced to ?q= URL param */
  showTaskSearch?: boolean;
  /** Marketing dashboard — Luma sync + AI insights (handlers live in page) */
  showMarketingActions?: boolean;
}

const Topbar: React.FC<TopbarProps> = ({
  title,
  onNewEvent,
  onExport,
  showMonth = true,
  showSync = true,
  showNew = true,
  showExport = true,
  showNewTask = false,
  showTaskSearch = false,
  showMarketingActions = false,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const monthValue = searchParams.get('month') || currentMonthKey();
  const urlSearch = searchParams.get('q') || '';
  const [taskSearch, setTaskSearch] = useState(urlSearch);
  const [marketingActions, setMarketingActions] = useState<MarketingActionState>({
    lumaSyncing: false,
    generating: false,
    generateProgress: null,
  });

  useEffect(() => {
    setTaskSearch(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    if (!showMarketingActions) return;
    const onState = (e: Event) => {
      const detail = (e as CustomEvent<MarketingActionState>).detail;
      if (detail) setMarketingActions(detail);
    };
    window.addEventListener(MARKETING_ACTION_STATE_EVENT, onState);
    return () => window.removeEventListener(MARKETING_ACTION_STATE_EVENT, onState);
  }, [showMarketingActions]);

  useEffect(() => {
    if (!showTaskSearch) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      const trimmed = taskSearch.trim();
      if (trimmed) params.set('q', trimmed);
      else params.delete('q');
      const next = params.toString();
      const current = searchParams.toString();
      if (next === current) return;
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [taskSearch, showTaskSearch, pathname, router, searchParams]);

  const handleMonthChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set('month', value);
    else params.delete('month');
    router.replace(`${pathname}?${params.toString()}`);
  };

  return (
    <div className={styles.topbar}>
      <div className={styles.title}>{title}</div>
      {showTaskSearch && (
        <div className={styles.taskSearchWrap}>
          <svg
            className={styles.taskSearchIcon}
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            className={styles.taskSearchInput}
            value={taskSearch}
            onChange={(e) => setTaskSearch(e.target.value)}
            placeholder="Search tasks, assignees, events…"
            aria-label="Search tasks"
          />
          {taskSearch && (
            <button
              type="button"
              className={styles.taskSearchClear}
              onClick={() => setTaskSearch('')}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>
      )}
      <div className={styles.right}>
        {showMonth && (
          <div className={styles.monthFilterWrap}>
            <input
              type="month"
              className={styles.monthFilter}
              title="Time filter"
              aria-label="Time filter"
              value={monthValue}
              onChange={(e) => handleMonthChange(e.target.value)}
            />
            <span className={styles.timezoneTag}>(IST)</span>
          </div>
        )}
        {showNew && <button className="btn btn-event" onClick={onNewEvent}>+ New event</button>}
        {showNewTask && (
          <button
            type="button"
            className={styles.newTaskBtn}
            onClick={() => window.dispatchEvent(new CustomEvent(TASKS_NEW_TASK_EVENT))}
          >
            + New task
          </button>
        )}
        {showExport && <button className="btn btn-primary" onClick={onExport}>Export CSV</button>}
        {showMarketingActions && (
          <>
            <button
              type="button"
              className={styles.marketingSecondaryBtn}
              disabled={marketingActions.lumaSyncing}
              onClick={() => window.dispatchEvent(new CustomEvent(MARKETING_LUMA_SYNC_EVENT))}
            >
              {marketingActions.lumaSyncing ? 'Syncing Luma…' : 'Sync Luma'}
            </button>
            <button
              type="button"
              className={styles.marketingPrimaryBtn}
              disabled={marketingActions.generating}
              onClick={() =>
                window.dispatchEvent(new CustomEvent(MARKETING_GENERATE_INSIGHTS_EVENT))
              }
            >
              {marketingActions.generating
                ? marketingActions.generateProgress || 'Generating…'
                : 'Generate AI insights'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default Topbar;
