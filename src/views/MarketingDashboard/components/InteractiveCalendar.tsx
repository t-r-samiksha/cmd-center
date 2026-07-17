import React, { useState, useEffect } from 'react';
import styles from '../MarketingDashboard.module.css';

interface CalendarEvent {
  id: string;
  name: string;
  date: string;
  location: string;
  collaborators: string;
  type: string;
  lumaLink: string;
  phase?: string;
}

interface InteractiveCalendarProps {
  events: CalendarEvent[];
  selectedMonth: string;
}

const InteractiveCalendar: React.FC<InteractiveCalendarProps> = ({ events, selectedMonth }) => {
  const [hoveredEvent, setHoveredEvent] = useState<CalendarEvent | null>(null);
  const [hoverTimer, setHoverTimer] = useState<NodeJS.Timeout | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [selectedDay, setSelectedDay] = useState<{ date: string; events: CalendarEvent[] } | null>(null);

  // Generate calendar grid for the selected month
  const getDaysInMonth = () => {
    if (!selectedMonth) return [];
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month - 1, 1);
    const days = [];
    
    // Fill leading empty days
    const firstDayIndex = date.getDay();
    for (let i = 0; i < firstDayIndex; i++) {
      days.push(null);
    }
    
    while (date.getMonth() === month - 1) {
      days.push(new Date(date));
      date.setDate(date.getDate() + 1);
    }
    
    return days;
  };

  const days = getDaysInMonth();
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const handleMouseEnter = (e: React.MouseEvent, evt: CalendarEvent) => {
    const x = e.clientX;
    const y = e.clientY;
    
    const timer = setTimeout(() => {
      setHoveredEvent(evt);
      setTooltipPos({ x, y });
    }, 2000); // 2 second delay requirement
    
    setHoverTimer(timer);
  };

  const handleMouseLeave = () => {
    if (hoverTimer) clearTimeout(hoverTimer);
    setHoveredEvent(null);
  };

  const handleDayClick = (date: Date, dayEvents: CalendarEvent[]) => {
    if (dayEvents.length > 0) {
      setSelectedDay({ date: date.toISOString(), events: dayEvents });
    }
  };

  // Ensure tooltips don't clip off screen roughly
  const safeX = Math.min(tooltipPos.x + 15, typeof window !== 'undefined' ? window.innerWidth - 260 : tooltipPos.x + 15);
  const safeY = Math.min(tooltipPos.y + 15, typeof window !== 'undefined' ? window.innerHeight - 150 : tooltipPos.y + 15);

  return (
    <div className={styles.calendarSection}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Event Deployment Grid</h2>
      </div>
      
      <div className={styles.calendarGrid}>
        {dayNames.map(name => (
          <div key={name} className={styles.calendarHeader}>{name}</div>
        ))}
        
        {days.map((date, i) => {
          if (!date) return <div key={`empty-${i}`} className={styles.calendarCell} style={{ background: 'transparent', border: 'none' }} />;
          
          const dateStr = date.toISOString().split('T')[0];
          const dayEvents = events.filter(e => e.date.startsWith(dateStr));
          const isToday = new Date().toISOString().split('T')[0] === dateStr;
          
          return (
            <div 
              key={i} 
              className={`${styles.calendarCell} ${dayEvents.length > 0 ? styles.hasEvents : ''} ${isToday ? styles.today : ''}`}
              onClick={() => handleDayClick(date, dayEvents)}
            >
              <div className={styles.calendarDate}>{date.getDate()}</div>
              {dayEvents.map(evt => (
                <div 
                  key={evt.id} 
                  className={`${styles.eventPill} ${evt.phase === 'completed' ? styles.success : ''}`}
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    handleMouseEnter(e, evt);
                  }}
                  onMouseLeave={handleMouseLeave}
                  onClick={(e) => e.stopPropagation()} // Prevent day click when clicking directly on event if needed
                >
                  {evt.name}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {hoveredEvent && (
        <div className={styles.tooltipOverlay}>
          <div className={styles.tooltipContent} style={{ left: safeX, top: safeY }}>
            <div className={styles.tooltipTitle}>{hoveredEvent.name}</div>
            <div className={styles.tooltipRow}><div className={styles.tooltipLabel}>LOC:</div> {hoveredEvent.location}</div>
            <div className={styles.tooltipRow}><div className={styles.tooltipLabel}>COL:</div> {hoveredEvent.collaborators}</div>
            <div className={styles.tooltipRow}><div className={styles.tooltipLabel}>TYP:</div> {hoveredEvent.type}</div>
            {hoveredEvent.lumaLink && (
              <div className={styles.tooltipRow}>
                <div className={styles.tooltipLabel}>LNK:</div>
                <a href={hoveredEvent.lumaLink} target="_blank" rel="noopener noreferrer" className={styles.tooltipLink} style={{ pointerEvents: 'auto' }}>
                  Open Luma
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {selectedDay && (
        <div className={styles.modalBackdrop} onClick={() => setSelectedDay(null)}>
          <div className={styles.modalContent} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <span>OPERATIONS: {new Date(selectedDay.date).toLocaleDateString()}</span>
              <button className={styles.closeBtn} onClick={() => setSelectedDay(null)}>✕</button>
            </div>
            {selectedDay.events.map(evt => (
              <div key={evt.id} className={styles.modalEventCard}>
                <div className={styles.modalEventTitle}>{evt.name}</div>
                <div className={styles.modalEventDetail}>Location: {evt.location} | Type: {evt.type}</div>
                <div className={styles.modalEventDetail}>Collabs: {evt.collaborators}</div>
                {evt.lumaLink && (
                  <div style={{ marginTop: '8px' }}>
                     <a href={evt.lumaLink} target="_blank" rel="noopener noreferrer" className={styles.tooltipLink}>
                      Luma Link →
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default InteractiveCalendar;
