'use client';

import React from 'react';
import styles from './EventTable.module.css';
import { useEvents } from '@/lib/useEvents';
import { formatIstDate } from '@/lib/dateTime';

interface EventTableProps {
  onOpen: (id: string) => void;
  events: any[];
  loading: boolean;
}

const EventTableView: React.FC<EventTableProps> = ({ onOpen, events, loading }) => {

  if (loading) return <div style={{ padding: '40px' }}>Loading events...</div>;

  const getProgress = (event: any) => {
    if (event.detailedTasks && event.detailedTasks.length > 0) {
      const done = event.detailedTasks.filter((t: any) => t.status === 'Done').length;
      return Math.round((done / event.detailedTasks.length) * 100);
    }
    const tasks = event.tasks as Record<string, number>;
    if (!tasks) return 0;
    const values = Object.values(tasks);
    if (values.length === 0) return 0;
    const sum = values.reduce((a, b) => a + b, 0);
    return Math.round(sum / values.length);
  };

  const formatDate = (dateStr: string) => {
    return `${formatIstDate(`${dateStr}T12:00:00.000+05:30`)} (IST)`;
  };

  const getStageStyle = (phase: string) => {
    switch (phase) {
      case 'p1': return { id: 'p1', bg: '#EEECFB', color: '#5B52C8', label: 'Planning' };
      case 'p2': return { id: 'p2', bg: '#E8F1FB', color: '#1A5FA8', label: 'Pre-event' };
      case 'p3': return { id: 'p3', bg: '#E6F5EF', color: '#0E8A62', label: 'Live' };
      case 'p4': return { id: 'p4', bg: '#FFF4E5', color: '#B86E00', label: 'Post-event' };
      case 'p5': return { id: 'p5', bg: '#F4F2EE', color: '#A39E93', label: 'Analysed' };
      default: return { id: 'p1', bg: '#EEECFB', color: '#5B52C8', label: 'Planning' };
    }
  };

  const getProgressColor = (p: number) => {
    if (p < 20) return '#D14343';
    if (p < 60) return '#B86E00';
    return '#0E8A62';
  };

  return (
    <div className={styles.container}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.th}>Event Name</th>
            <th className={styles.th}>Type</th>
            <th className={styles.th}>Linked Lead</th>
            <th className={styles.th}>Date</th>
            <th className={styles.th}>City</th>
            <th className={styles.th}>Stage</th>
            <th className={styles.th}>Owner</th>
            <th className={styles.th}>Progress</th>
            <th className={styles.th}>Registrations</th>
            <th className={styles.th}>Budget</th>
            <th className={styles.th}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {events.length === 0 ? (
            <tr>
              <td colSpan={11} style={{ textAlign: 'center', padding: '40px', color: 'var(--text3)', fontSize: '14px' }}>
                No events found matching your criteria.
              </td>
            </tr>
          ) : events.map(event => {
            const p = getProgress(event);
            const stage = getStageStyle(event.phase || 'p1');
            const pColor = getProgressColor(p);
            const budgetVal = Number(event.budget || 0);
            
            return (
              <tr key={event.id} className={styles.row}>
                <td className={styles.td} style={{ fontWeight: 600 }}>{event.name || 'Unnamed Event'}</td>
                <td className={styles.td}>
                  <span className={styles.typeTag} style={{ background: 'var(--bg3)', color: 'var(--text2)', border: 'none' }}>
                    {event.type || 'Event'}
                  </span>
                </td>
                <td className={styles.td} style={{ color: 'var(--text3)' }}>{event.linkedLead || 'Infosys DevRel'}</td>
                <td className={styles.td}>{formatDate(event.date)}</td>
                <td className={styles.td}>{event.city || 'N/A'}</td>
                <td className={styles.td}>
                  <span className={styles.typeTag} style={{ background: stage.bg, color: stage.color, borderColor: 'transparent', borderRadius: '12px', padding: '2px 12px' }}>
                    {stage.label}
                  </span>
                </td>
                <td className={styles.td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div className={styles.avSmall} style={{ background: 'var(--purple-bg)', color: 'var(--purple)' }}>{event.owner?.[0] || 'D'}</div>
                    <span style={{ fontSize: '11px', fontWeight: 600 }}>{event.owner || 'Unassigned'}</span>
                  </div>
                </td>
                <td className={styles.td}>
                  <div className={styles.progressWrap}>
                    <div className={styles.percent}>
                      <div className={styles.badge} style={{ fontSize: '9px', marginRight: '4px' }}>PHASE {stage.id.replace('p', '')}</div>
                      <div className={styles.dot} style={{ background: pColor }}></div>
                      {p}%
                    </div>
                    <div className={styles.bar}>
                      <div className={styles.fill} style={{ width: `${p}%`, background: pColor }}></div>
                    </div>
                  </div>
                </td>
                <td className={styles.td} style={{ fontWeight: 600 }}>
                  {event.attendees || 0}/{event.capacity || 100}
                </td>
                <td className={styles.td} style={{ fontWeight: 600 }}>
                  ₹{budgetVal >= 100000 ? `${(budgetVal/100000).toFixed(1)}L` : `${(budgetVal/1000).toFixed(0)}K`}
                </td>
                <td className={styles.td}>
                  <button className={styles.openBtn} onClick={() => onOpen(event.id)}>Open</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default EventTableView;
