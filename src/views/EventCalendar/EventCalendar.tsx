
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import styles from './EventCalendar.module.css';
import popoverStyles from './CalendarEventPopover.module.css';
import { useEvents } from '@/lib/useEvents';
import { usePrograms } from '@/lib/usePrograms';
import { db } from '@/lib/firebase';
import { useToast } from '@/components/Toast/ToastContext';
import { resolveEventColor } from '@/lib/eventColors';
import { getCalendarItemDetails } from '@/lib/calendarEventDetails';
import type { CalendarItemDetails } from '@/lib/calendarEventDetails';
import CalendarEventDetail from './CalendarEventDetail';
import { getCalendarPopoverPosition } from './calendarPopoverPosition';
import {
  parseCalendarDate,
  currentMonthKey,
  monthKeyFromDate,
  dateFromMonthKey,
} from '@/lib/calendarDateUtils';

const HOVER_CLOSE_DELAY_MS = 400;

interface EventCalendarProps {
  onOpenEvent?: (id: string) => void;
  onOpenProgram?: (id: string) => void;
}

const EventCalendar: React.FC<EventCalendarProps> = ({ onOpenEvent, onOpenProgram }) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const monthParam = searchParams.get('month') || currentMonthKey();

  const { events, loading: eventsLoading, addEvent, updateEvent } = useEvents();
  const { programs, loading: programsLoading } = usePrograms();
  const [config, setConfig] = useState<any>({ tags: [], categories: [], formFields: [], eventFormFields: [] });
  const [loadingConfig, setLoadingConfig] = useState(true);

  const [isDayDetailOpen, setIsDayDetailOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [hoveredItem, setHoveredItem] = useState<{
    details: CalendarItemDetails;
    anchorRect: DOMRect;
  } | null>(null);
  const [popoverPos, setPopoverPos] = useState({ left: 0, top: 0, width: 280 });
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mounted, setMounted] = useState(false);

  const [viewDate, setViewDate] = useState(() => dateFromMonthKey(monthParam));
  const { showToast } = useToast();

  const [tagFilter, setTagFilter] = useState('All Tags');
  const [ownerFilter, setOwnerFilter] = useState('All Owners');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const { doc, getDoc, getDocs, collection } = await import('firebase/firestore');
        
        // Individual error handling for each request to prevent one failure from blocking all
        const stagesSnap = await getDoc(doc(db, 'settings', 'event_stages')).catch(() => null);
        const calSnap = await getDoc(doc(db, 'settings', 'calendar_config')).catch(() => null);
        const initFormSnap = await getDoc(doc(db, 'settings', 'initiative_form_config')).catch(() => null);
        const usersSnap = await getDocs(collection(db, 'users')).catch(() => ({ docs: [] }));

        let categories = ['Meeting', 'Workshop', 'Hackathon'];
        if (stagesSnap && stagesSnap.exists()) {
          categories = stagesSnap.data().stages?.map((s: any) => s.name) || categories;
        }

        const eventFormFields = initFormSnap && initFormSnap.exists() ? (Array.isArray(initFormSnap.data().formFields) ? initFormSnap.data().formFields : []) : [];

        const dbUsers = usersSnap ? (usersSnap.docs || []).map((d: any) => ({
          id: d.id,
          name: d.data().displayName || d.data().email
        })) : [];

        const defaultTags = ['Internal', 'External', 'Partner'];
        const defaultFormFields = [
          { id: 'f1', label: 'Event Title', type: 'text' },
          { id: 'f2', label: 'Time', type: 'text' },
          { id: 'f3', label: 'Category', type: 'dropdown', options: categories },
          { id: 'f4', label: 'Tag', type: 'dropdown', options: defaultTags },
          { id: 'f5', label: 'Description', type: 'textarea' }
        ];

        if (calSnap && calSnap.exists()) {
          const data = calSnap.data();
          const formFields = Array.isArray(data.formFields) ? data.formFields : defaultFormFields;
          
          const catField = formFields.find((f: any) => f.label === 'Category');
          const tagField = formFields.find((f: any) => f.label === 'Tags' || f.label === 'Tag');
          
          const finalCategories = catField ? (Array.isArray(catField.options) ? catField.options : (catField.options || '').split(',')) : categories;
          const finalTags = tagField ? (Array.isArray(tagField.options) ? tagField.options : (tagField.options || '').split(',')) : defaultTags;

          setConfig({
            tags: finalTags.map((t: string) => t.trim()),
            categories: finalCategories.map((c: string) => c.trim()),
            users: dbUsers,
            formFields: formFields,
            eventFormFields
          });
        } else {
          setConfig({
            tags: defaultTags,
            categories: categories,
            users: dbUsers,
            formFields: defaultFormFields,
            eventFormFields
          });
        }
      } catch (err) {
        console.error("Critical error fetching calendar config:", err);
      } finally {
        setLoadingConfig(false);
      }
    };

    fetchConfig();
  }, []);

  const cancelPopoverClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const schedulePopoverClose = useCallback(() => {
    cancelPopoverClose();
    closeTimerRef.current = setTimeout(() => setHoveredItem(null), HOVER_CLOSE_DELAY_MS);
  }, [cancelPopoverClose]);

  useEffect(() => {
    setMounted(true);
    return () => cancelPopoverClose();
  }, [cancelPopoverClose]);

  useEffect(() => {
    const fromUrl = dateFromMonthKey(monthParam);
    setViewDate((prev) => {
      if (prev.getFullYear() === fromUrl.getFullYear() && prev.getMonth() === fromUrl.getMonth()) {
        return prev;
      }
      return fromUrl;
    });
  }, [monthParam]);

  const navigateToMonth = useCallback(
    (date: Date) => {
      setViewDate(date);
      const params = new URLSearchParams(searchParams.toString());
      params.set('month', monthKeyFromDate(date));
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    if (!hoveredItem || typeof window === 'undefined') return;
    const update = () => setPopoverPos(getCalendarPopoverPosition(hoveredItem.anchorRect));
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [hoveredItem]);

  if (eventsLoading || programsLoading || loadingConfig) return <div style={{ padding: '40px' }}>Loading calendar...</div>;

  const allItems = [
    ...events.map((e) => ({
      ...e,
      calendarType: 'event' as const,
      date: e.date || e.createdAt,
    })),
    ...programs.map((p) => ({
      ...p,
      calendarType: 'program' as const,
      date: p.date || p.createdAt,
    })),
  ];

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);
  const daysInMonth = lastDayOfMonth.getDate();
  const startDay = firstDayOfMonth.getDay();

  const calendarCells = [];
  for (let i = 0; i < startDay; i++) calendarCells.push(null);
  for (let i = 1; i <= daysInMonth; i++) calendarCells.push(i);
  while (calendarCells.length < 42) calendarCells.push(null);

  const getFilteredItems = (day: number, targetMonth?: number, targetYear?: number) => {
    const m = targetMonth !== undefined ? targetMonth : month;
    const y = targetYear !== undefined ? targetYear : year;

    return allItems
      .filter((item) => {
        if (!item.date) return false;
        const d = parseCalendarDate(item.date);
        if (!d) return false;
        return d.getDate() === day && d.getMonth() === m && d.getFullYear() === y;
      })
      .filter((item) => {
        const matchesTag =
          tagFilter === 'All Tags' || item.tag === tagFilter || item.f4 === tagFilter;
        const ownerStr = Array.isArray(item.owner) ? item.owner.join(' ') : String(item.owner || '');
        const matchesOwner = ownerFilter === 'All Owners' || ownerStr.includes(ownerFilter);
        const matchesCategory =
          categoryFilter === 'All Categories' ||
          item.eventType === categoryFilter ||
          item.f3 === categoryFilter;
        return matchesTag && matchesOwner && matchesCategory;
      });
  };

  const handleDayClick = (day: number) => {
    setSelectedDay(day);
    setIsDayDetailOpen(true);
  };

  const handleItemClick = (item: any) => {
    if (item.calendarType === 'program') {
      if (onOpenProgram) onOpenProgram(item.id);
    } else {
      if (onOpenEvent) onOpenEvent(item.id);
    }
  };

  const handleEventMouseEnter = (e: React.MouseEvent, item: any) => {
    cancelPopoverClose();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setHoveredItem({
      details: getCalendarItemDetails(item, item.calendarType === 'program' ? 'program' : 'event'),
      anchorRect: rect,
    });
    setPopoverPos(getCalendarPopoverPosition(rect));
  };

  const handleEventMouseLeave = () => {
    schedulePopoverClose();
  };

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const isToday = (day: number) => {
    const now = new Date();
    return day === now.getDate() && month === now.getMonth() && year === now.getFullYear();
  };

  const dayItems = selectedDay ? getFilteredItems(selectedDay) : [];

  const hoverPopover =
    mounted && hoveredItem
      ? createPortal(
          <div
            className={popoverStyles.popover}
            style={{ left: popoverPos.left, top: popoverPos.top, width: popoverPos.width }}
            onMouseEnter={cancelPopoverClose}
            onMouseLeave={schedulePopoverClose}
            role="tooltip"
          >
            <div className={popoverStyles.popoverHeader}>
              <div className={popoverStyles.popoverTitle}>Event details</div>
              <div className={popoverStyles.popoverEventName}>{hoveredItem.details.name}</div>
            </div>
            <div className={popoverStyles.popoverBody}>
              <CalendarEventDetail details={hoveredItem.details} />
            </div>
          </div>,
          document.body
        )
      : null;

  const dayModal =
    mounted && isDayDetailOpen && selectedDay
      ? createPortal(
          <div className={popoverStyles.modalBackdrop} onClick={() => setIsDayDetailOpen(false)}>
            <div className={popoverStyles.modalPanel} onClick={(e) => e.stopPropagation()} role="dialog">
              <div className={popoverStyles.modalHeader}>
                <h2 className={popoverStyles.modalDate}>
                  {monthNames[month]} {selectedDay}, {year}
                </h2>
                <button
                  type="button"
                  className={popoverStyles.modalClose}
                  onClick={() => setIsDayDetailOpen(false)}
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>
              <div className={popoverStyles.modalScroll}>
                {dayItems.length > 0 ? (
                  dayItems.map((item) => {
                    const details = getCalendarItemDetails(
                      item,
                      item.calendarType === 'program' ? 'program' : 'event'
                    );
                    const eventColor =
                      item.calendarType !== 'program'
                        ? resolveEventColor(item, config.eventFormFields || [])
                        : null;
                    return (
                      <div
                        key={item.id}
                        className={popoverStyles.eventCard}
                        onClick={() => handleItemClick(item)}
                      >
                        <div className={popoverStyles.eventCardInner}>
                          <div
                            className={popoverStyles.eventAccent}
                            style={{
                              background: eventColor
                                ? eventColor
                                : item.calendarType === 'program'
                                  ? '#8B5CF6'
                                  : '#10B981',
                            }}
                          />
                          <div className={popoverStyles.eventCardBody}>
                            <div className={popoverStyles.popoverEventName}>{details.name}</div>
                            <CalendarEventDetail details={details} />
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className={popoverStyles.emptyMsg}>No events or platform events on this day.</div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => navigateToMonth(new Date(year, month - 1, 1))}
          >
            ‹
          </button>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => navigateToMonth(new Date(year, month + 1, 1))}
          >
            ›
          </button>
          <button type="button" className={styles.todayBtn} onClick={() => navigateToMonth(new Date())}>
            Today
          </button>
        </div>

        <div className={styles.monthTitle}>{monthNames[month]} {year} (IST)</div>

        <div className={styles.filters}>
          <select 
            className={styles.filterSelect}
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
          >
            <option>All Owners</option>
            {config.users?.map((u: any) => (
              <option key={u.id} value={u.name}>{u.name}</option>
            ))}
          </select>

          <select 
            className={styles.filterSelect}
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
          >
            <option>All Tags</option>
            {config.tags?.map((t: string) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>

          <select 
            className={styles.filterSelect}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option>All Categories</option>
            {config.categories?.map((c: string) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.grid}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
          <div key={d} className={styles.dayHdr}>{d}</div>
        ))}
        {calendarCells.map((day, idx) => (
          <div
            key={idx}
            className={`${styles.cell} ${day && isToday(day) ? styles.cellToday : ''}`}
            onClick={() => day && handleDayClick(day)}
          >
            {day && (
              <>
                <div className={`${styles.dayNum} ${isToday(day) ? styles.todayNum : ''}`}>{day}</div>
                <div className={styles.eventStack}>
                  {getFilteredItems(day).map(item => {
                    const eventColor = item.calendarType !== 'program' ? resolveEventColor(item, config.eventFormFields || []) : null;
                    return (
                    <div 
                      key={item.id} 
                      className={`${styles.eventTag} ${item.calendarType === 'program' ? styles.programEvent : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleItemClick(item);
                      }}
                      onMouseEnter={(e) => {
                        e.stopPropagation();
                        handleEventMouseEnter(e, item);
                      }}
                      onMouseLeave={(e) => {
                        e.stopPropagation();
                        handleEventMouseLeave();
                      }}
                      style={eventColor ? { backgroundColor: eventColor, color: '#fff' } : {}}
                    >
                      {item.name || item.title || item.f1 || 'Untitled'}
                    </div>
                  )})}
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {hoverPopover}
      {dayModal}
    </div>
  );
};

export default EventCalendar;
