'use client';

import React, { useState, useEffect } from 'react';
import styles from './EventSpreadsheetView.module.css';
import { db } from '@/lib/firebase';
import { doc, getDoc, getDocs, collection } from '@/lib/fs';
import { resolveEventColor } from '@/lib/eventColors';
import { resolveEventMode } from '@/lib/eventMode';
import {
  getAudienceOptions,
  getFundingOptions,
  getChannelOptions,
  resolveAudience,
  resolveFunding,
} from '@/lib/acquisitionFields';
import { filterAssigneeDropdownUsers } from '@/lib/assigneeUsers';
import { getInitiativeConfig, getDefaultStagesList, type InitiativeEntityKind } from '@/lib/initiativeEntity';

interface EventSpreadsheetViewProps {
  events: any[];
  updateEvent: (id: string, updates: any) => Promise<void>;
  loading: boolean;
  onOpenEvent?: (id: string) => void;
  formConfig?: any[];
  entityKind?: InitiativeEntityKind;
}

const EventSpreadsheetView: React.FC<EventSpreadsheetViewProps> = ({
  events,
  updateEvent,
  loading,
  onOpenEvent,
  formConfig = [],
  entityKind = 'event',
}) => {
  const config = getInitiativeConfig(entityKind);
  const [users, setUsers] = useState<any[]>([]);
  const [stages, setStages] = useState<any[]>([]);
  const [editingCell, setEditingCell] = useState<{ eventId: string; field: string } | null>(null);

  // Fetch users and stages for dropdowns
  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        // Fetch stages
        const stagesSnap = await getDoc(doc(db, 'settings', config.stagesSettingsDoc));
        if (stagesSnap.exists()) {
          setStages(stagesSnap.data().stages || []);
        } else {
          setStages(getDefaultStagesList(entityKind));
        }

        // Fetch active users + whitelist (same as board assignee pickers)
        const [userSnap, whitelistSnap] = await Promise.all([
          getDocs(collection(db, 'users')),
          getDocs(collection(db, 'whitelist')),
        ]);
        const activeUsers = filterAssigneeDropdownUsers(
          userSnap.docs.map((docSnap: any) => ({
            id: docSnap.id,
            displayName: docSnap.data().displayName || docSnap.data().email || 'User',
            status: docSnap.data().status || 'active',
            email: docSnap.data().email,
          }))
        );
        const combined = [...activeUsers];
        whitelistSnap.docs.forEach((d: any) => {
          const email = d.data().email;
          const displayName = d.data().name || email || 'User';
          if (!combined.some((u: any) => u.email?.toLowerCase() === email?.toLowerCase())) {
            combined.push({ id: d.id, displayName, status: 'pending', email });
          }
        });
        setUsers(combined);
      } catch (err) {
        console.error('Error fetching spreadsheet dropdown options:', err);
      }
    };
    fetchDropdownData();
  }, [entityKind, config.stagesSettingsDoc]);

  if (loading) return <div style={{ padding: '40px' }}>Loading spreadsheet view...</div>;

  const initiativePool = events.map((e) => ({ raw: e as Record<string, unknown> })) as any[];
  const fundingOptions = getFundingOptions(formConfig, initiativePool);
  const audienceOptions = getAudienceOptions(formConfig, initiativePool);
  const eventModeOptions = getChannelOptions(formConfig, initiativePool);

  const getDayOfWeek = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return '';
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    
    const d = new Date(year, month, day);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { weekday: 'long' });
  };

  const handleCellChange = async (eventId: string, field: string, value: any) => {
    await updateEvent(eventId, { [field]: value });
  };

  return (
    <div className={styles.spreadsheetWrapper}>
      <div className={styles.tableScroll}>
        <table className={styles.spreadsheetTable}>
          <thead>
            <tr>
              <th className={`${styles.th} ${styles.colStatus}`}>Overall Status of the stage</th>
              <th className={`${styles.th} ${styles.colDate}`}>Date</th>
              <th className={`${styles.th} ${styles.colDay}`}>Day</th>
              <th className={`${styles.th} ${styles.colHost}`}>Host By</th>
              <th className={`${styles.th} ${styles.colName}`}>Event Name</th>
              <th className={`${styles.th} ${styles.colPlace}`}>Place Name</th>
              <th className={`${styles.th} ${styles.colCompany}`}>Company/Community</th>
              <th className={`${styles.th} ${styles.colPlatform}`}>Platform connect</th>
              <th className={`${styles.th} ${styles.colType}`}>Online/Offline</th>
              <th className={`${styles.th} ${styles.colFunding}`}>Funding</th>
              <th className={`${styles.th} ${styles.colAudience}`}>Audience</th>
              <th className={`${styles.th} ${styles.colEventType}`}>Type of Event</th>
              <th className={`${styles.th} ${styles.colLuma}`}>luma link</th>
              <th className={`${styles.th} ${styles.colKpi}`}>Kpi/goal</th>
              <th className={`${styles.th} ${styles.colCollab}`}>Collaboration</th>
              <th className={`${styles.th} ${styles.colTiming}`}>Timing</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr>
                <td colSpan={16} className={styles.emptyRow}>
                  No events found.
                </td>
              </tr>
            ) : (
              events.map((event) => {
                const day = getDayOfWeek(event.date);
                
                // Mappings from the existing event doc schema
                const statusValue = event.phase || 'p1';
                const dateValue = event.date || '';
                const hostValue = event.owner || 'self';
                const nameValue = event.name || '';
                const placeValue = event.partneredLocations || event.city || event.if3 || '';
                const companyValue = event.collaborations || event.if1 || '';
                const platformValue = event.platformConnect || 'no';
                const typeValue = resolveEventMode(event as Record<string, unknown>);
                const fundingValue = resolveFunding(event as Record<string, unknown>, formConfig, initiativePool);
                const audienceValue = resolveAudience(event as Record<string, unknown>, formConfig, initiativePool);
                const eventTypeValue = event.eventType || '';
                const lumaValue = event.eventLink || event.if6 || '';
                const kpiValue = event.targetKpi || '';
                const collabValue = event.collaborations || event.if1 || '';
                const timingValue = event.timing || event.if2 || '';
                const eventColor = resolveEventColor(event, formConfig);

                const hostField = formConfig.find((f: any) => f.id === 'if8' || f.label.toLowerCase() === 'host by');
                const hostOptions = hostField ? (hostField.options || []) : ['self'];

                const placeField = formConfig.find((f: any) => f.id === 'if3' || f.label.toLowerCase() === 'partnered locations' || f.label.toLowerCase() === 'place name');
                const placeOptions = placeField ? (placeField.options || []) : ['AI House', 'Ojone', 'Platform', 'third part ...'];

                const eventTypeField = formConfig.find((f: any) => f.id === 'eventType' || f.label?.toLowerCase() === 'type of event');
                const eventTypeOptions = eventTypeField ? (eventTypeField.options || []) : ['Workshop', 'Talk', 'Meetup'];

                return (
                  <tr 
                    key={event.id} 
                    className={styles.row}
                    style={eventColor ? { borderLeft: `4px solid ${eventColor}` } : {}}
                  >
                    {/* Status Phase Dropdown */}
                    <td className={`${styles.td} ${styles.colStatus}`}>
                      <select
                        className={`${styles.select} ${styles[`status-${statusValue}`] || ''}`}
                        value={statusValue}
                        onChange={(e) => handleCellChange(event.id, 'phase', e.target.value)}
                      >
                        {stages.map((stg) => (
                          <option key={stg.id} value={stg.id}>
                            {stg.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Date picker cell */}
                    <td className={`${styles.td} ${styles.colDate}`}>
                      <input
                        type="date"
                        className={styles.inputDate}
                        value={dateValue}
                        onChange={(e) => handleCellChange(event.id, 'date', e.target.value)}
                      />
                    </td>

                    {/* Day of Week (Derived/Read-only) */}
                    <td className={`${styles.td} ${styles.colDay} ${styles.readOnly}`}>
                      {day || '—'}
                    </td>

                    {/* Host By Dropdown/Select */}
                    <td className={`${styles.td} ${styles.colHost}`}>
                      <select
                        className={styles.select}
                        value={hostValue}
                        onChange={(e) => handleCellChange(event.id, 'owner', e.target.value)}
                      >
                        {hostOptions.map((opt: string) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                        {users.map((u) => (
                          <option key={u.id} value={u.displayName}>
                            {u.displayName}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Event Name Input/Link */}
                    <td className={`${styles.td} ${styles.colName}`}>
                      <div 
                        className={styles.clickableName} 
                        style={{ cursor: 'pointer', color: 'var(--purple, #8b5cf6)', fontWeight: 600, textDecoration: 'underline' }}
                        onClick={() => onOpenEvent && onOpenEvent(event.id)}
                      >
                        {nameValue || 'Unnamed Event'}
                      </div>
                    </td>

                    {/* Place Name Select / Custom Input */}
                    <td className={`${styles.td} ${styles.colPlace}`}>
                      <select
                        className={styles.select}
                        value={placeValue}
                        onChange={(e) => handleCellChange(event.id, 'partneredLocations', e.target.value)}
                      >
                        <option value="">Select Place...</option>
                        {placeOptions.map((opt: string) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                        {placeValue && !placeOptions.includes(placeValue) && (
                          <option value={placeValue}>{placeValue}</option>
                        )}
                      </select>
                    </td>

                    {/* Company/Community Input */}
                    <td className={`${styles.td} ${styles.colCompany}`}>
                      <textarea
                        className={styles.textareaText}
                        value={companyValue}
                        placeholder="N/A"
                        onChange={(e) => handleCellChange(event.id, 'collaborations', e.target.value)}
                      />
                    </td>

                    {/* Platform Connect Select */}
                    <td className={`${styles.td} ${styles.colPlatform}`}>
                      <select
                        className={styles.select}
                        value={platformValue}
                        onChange={(e) => handleCellChange(event.id, 'platformConnect', e.target.value)}
                      >
                        <option value="no">no</option>
                        <option value="yes">yes</option>
                        <option value="maybe">maybe</option>
                      </select>
                    </td>

                    {/* Type of Event Select (Online/Offline) */}
                    <td className={`${styles.td} ${styles.colType}`}>
                      <select
                        className={styles.select}
                        value={typeValue}
                        onChange={(e) => handleCellChange(event.id, 'eventMode', e.target.value)}
                      >
                        {eventModeOptions.map((opt) => (
                          <option key={opt} value={opt.toLowerCase()}>{opt}</option>
                        ))}
                      </select>
                    </td>

                    <td className={`${styles.td} ${styles.colFunding}`}>
                      <select
                        className={styles.select}
                        value={fundingValue}
                        onChange={(e) => handleCellChange(event.id, 'funding', e.target.value)}
                      >
                        {fundingOptions.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </td>

                    <td className={`${styles.td} ${styles.colAudience}`}>
                      <select
                        className={styles.select}
                        value={audienceValue}
                        onChange={(e) => handleCellChange(event.id, 'audience', e.target.value)}
                      >
                        {audienceOptions.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </td>

                    {/* New Type of Event Dropdown */}
                    <td className={`${styles.td} ${styles.colEventType}`}>
                      <select
                        className={styles.select}
                        value={eventTypeValue}
                        onChange={(e) => handleCellChange(event.id, 'eventType', e.target.value)}
                      >
                        <option value="">Select Type...</option>
                        {eventTypeOptions.map((opt: string) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </td>

                    {/* Luma Link Link */}
                    <td className={`${styles.td} ${styles.colLuma}`}>
                      {lumaValue ? (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                          <a 
                            href={lumaValue.startsWith('http') ? lumaValue : `https://${lumaValue}`}
                            target="_blank" 
                            rel="noopener noreferrer"
                            style={{ color: 'var(--purple, #8b5cf6)', textDecoration: 'underline', fontWeight: 600, fontSize: '13px' }}
                          >
                            Luma
                          </a>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#9ca3af', fontSize: '12px' }}>
                          -
                        </div>
                      )}
                    </td>

                    {/* KPI Input */}
                    <td className={`${styles.td} ${styles.colKpi}`}>
                      <textarea
                        className={styles.textareaText}
                        value={kpiValue}
                        placeholder="Target / Achieved"
                        onChange={(e) => handleCellChange(event.id, 'targetKpi', e.target.value)}
                      />
                    </td>

                    {/* Collaboration Input */}
                    <td className={`${styles.td} ${styles.colCollab}`}>
                      <textarea
                        className={styles.textareaText}
                        value={collabValue}
                        placeholder="Collaboration info"
                        onChange={(e) => handleCellChange(event.id, 'collaborations', e.target.value)}
                      />
                    </td>

                    {/* Timing Input */}
                    <td className={`${styles.td} ${styles.colTiming}`}>
                      <textarea
                        className={styles.textareaText}
                        value={timingValue}
                        placeholder="e.g. 18:00 - 21:00"
                        onChange={(e) => handleCellChange(event.id, 'timing', e.target.value)}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default EventSpreadsheetView;
