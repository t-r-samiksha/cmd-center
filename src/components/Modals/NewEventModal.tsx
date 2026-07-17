'use client';

import React, { useState, useEffect } from 'react';
import styles from './Modal.module.css';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, getDoc } from '@/lib/fs';
import { useToast } from '../Toast/ToastContext';
import {
  DEFAULT_CAMPAIGN_TEMPLATE,
  DEFAULT_PROGRAM_TEMPLATE,
  DEFAULT_SALES_TEMPLATE,
} from '@/lib/initiativeEntity';
import { upgradeTemplateTasksToFull } from '@/lib/marketingTaskFields';
import MultiSelectDropdown from '@/components/MultiSelectDropdown/MultiSelectDropdown';
import {
  categoriesForStep,
  normalizeStagesWithCategories,
  resolveCategoryName,
  resolveTaskCategoryId,
} from '@/lib/taskCategories';
import {
  computeStageDeadlines,
  daysBetween,
  getMarketingGovernanceSettings,
  needsCreationApproval,
  shouldAutoComputeStageDeadlines,
} from '@/lib/marketingGovernance';
import { calendarToday } from '@/lib/taskDashboard';
import GovernanceConfirmModal from './GovernanceConfirmModal';
import type { InitiativeEntityKind } from '@/lib/initiativeEntity';
import { stripUndefinedDeep } from '@/lib/firestoreSanitize';

interface NewEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void | Promise<void>;
  type: 'event' | 'program' | 'campaign' | 'sales';
  userEmail?: string | null;
}

interface EventFormData {
  name: string;
  date: string;
  city: string;
  owner: string;
  others: string[];
  [key: string]: any;
}

interface User {
  id: string;
  displayName: string;
  email?: string;
  [key: string]: any;
}

interface FormFieldConfig {
  id: string;
  label: string;
  type: string;
  options?: string[];
}

const DEFAULT_EVENT_TEMPLATE = [
  { id: '1', stageId: 'p1', title: 'Define event name and goals', source: 'Internal', owner: '' },
  { id: '2', stageId: 'p1', title: 'Create Luma event page + registration link', source: 'Luma', owner: '' },
  { id: '3', stageId: 'p1', title: 'Confirm speakers, volunteers, photos team', source: 'Internal', owner: '' },
  { id: '4', stageId: 'p1', title: 'Design banners, posters, digital creatives', source: 'Internal', owner: '' },
  { id: '5', stageId: 'p1', title: 'Confirm venue / online platform', source: 'Internal', owner: '' },
  { id: '6', stageId: 'p1', title: 'Prepare code / PPT / workflow content', source: 'Internal', owner: '' },
  { id: '7', stageId: 'p2', title: 'WhatsApp groups promotion', source: 'WhatsApp', owner: '' },
  { id: '8', stageId: 'p2', title: 'LinkedIn announcement', source: 'LinkedIn', owner: '' },
  { id: '14', stageId: 'p3', title: 'Final event day reminders', source: 'WhatsApp', owner: '' },
  { id: '19', stageId: 'p4', title: 'Speaker introduction', source: 'Internal', owner: '' },
  { id: '22', stageId: 'p5', title: 'Send thank you emails', source: 'Email', owner: '' },
];

const TYPE_LABELS: Record<NewEventModalProps['type'], string> = {
  event: 'event',
  program: 'platform event',
  campaign: 'campaign',
  sales: 'sales campaign',
};

const NewEventModal: React.FC<NewEventModalProps> = ({ isOpen, onClose, onSubmit, type, userEmail }) => {
  const [formData, setFormData] = useState<EventFormData>({
    name: '',
    date: '',
    city: '',
    owner: '',
    others: [],
    targetKpi: '',
    achievedKpi: '',
  });
  const [users, setUsers] = useState<User[]>([]);
  const [config, setConfig] = useState<FormFieldConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [governanceConfirm, setGovernanceConfirm] = useState<{
    doc: Record<string, unknown>;
    daysGap: number;
    minDays: number;
  } | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    const fetchConfig = async () => {
      // 1. Reset basic form data
      const baseData = {
        name: '',
        date: '',
        city: '',
        owner: '',
        others: [] as string[],
        targetKpi: '',
        achievedKpi: '',
      };
      
      try {
        const snap = await getDoc(doc(db, 'settings', 'initiative_form_config'));
        let fields = [];
        
        if (snap.exists()) {
          fields = snap.data().formFields || [];
        } else {
          // Provide defaults if config hasn't been saved yet
          fields = [
            { id: 'if1', label: 'Collaborations', type: 'dropdown', options: [] },
            { id: 'if2', label: 'Rewards', type: 'dropdown', options: [] },
            { id: 'if3', label: 'Partnered Locations', type: 'dropdown', options: [] },
            { id: 'if4', label: 'Location (City)', type: 'text' },
            { id: 'if5', label: 'Expenses Limit', type: 'text' },
            { id: 'if6', label: 'Event / Program Link', type: 'text' },
            { id: 'if7', label: 'Event Data', type: 'textarea' },
            { id: 'if8', label: 'Owner', type: 'dropdown', options: ['self'] }
          ];
        }
        
        setConfig(fields);

        // 2. Initialize dynamic fields in formData
        const dynamicData: any = {};
        fields.forEach((f: any) => {
          if (!['name', 'date', 'assignee'].includes(f.label.toLowerCase())) {
            dynamicData[f.id] = '';
          }
        });
        
        setFormData({ ...baseData, ...dynamicData });
      } catch (err) {
        console.error("Error fetching initiative config:", err);
        setFormData(baseData);
      }
    };

    if (isOpen) {
      fetchConfig();
    }
  }, [isOpen]);

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const userSnap = await getDocs(collection(db, 'users'));
        const whitelistSnap = await getDocs(collection(db, 'whitelist'));

        const activeUsers: User[] = userSnap.docs.map((doc: any) => ({ 
          id: doc.id, 
          displayName: doc.data().displayName || doc.data().email,
          ...doc.data() 
        }));

        const pendingUsers: User[] = whitelistSnap.docs.map((doc: any) => ({
          id: doc.id,
          displayName: doc.data().name || doc.data().email,
          status: 'pending',
          ...doc.data()
        }));

        // Merge and avoid duplicates by email
        const combined = [...activeUsers];
        pendingUsers.forEach(p => {
          if (!combined.some(u => u.email?.toLowerCase() === p.email?.toLowerCase())) {
            combined.push(p);
          }
        });

        setUsers(combined);
      } catch (err) {
        console.error("Error fetching users:", err);
        setUsers([]);
      }
    };
    if (isOpen) fetchUsers();
  }, [isOpen]);

  if (!isOpen) return null;

  const buildNewDoc = async (): Promise<Record<string, unknown>> => {
    const templatePath =
      type === 'event'
        ? 'event_template'
        : type === 'program'
          ? 'program_template'
          : type === 'campaign'
            ? 'campaign_template'
            : 'sales_template';
    const snap = await getDoc(doc(db, 'settings', templatePath));
    let templateTasks = [];
    let stagesWithCategories = normalizeStagesWithCategories([]);

    if (type === 'event') {
      const stagesSnap = await getDoc(doc(db, 'settings', 'event_stages'));
      if (stagesSnap.exists()) {
        stagesWithCategories = normalizeStagesWithCategories(
          stagesSnap.data().stages || []
        );
      }
    } else if (snap.exists() && Array.isArray(snap.data().stages)) {
      stagesWithCategories = normalizeStagesWithCategories(snap.data().stages);
    }

    if (type === 'event') {
      templateTasks = snap.exists() ? (snap.data().tasks || []) : DEFAULT_EVENT_TEMPLATE;
      if (templateTasks.length === 0) templateTasks = DEFAULT_EVENT_TEMPLATE;
    } else if (type === 'program') {
      templateTasks = snap.exists() ? (snap.data().template || []) : DEFAULT_PROGRAM_TEMPLATE;
      if (templateTasks.length === 0) templateTasks = DEFAULT_PROGRAM_TEMPLATE;
    } else if (type === 'campaign') {
      templateTasks = snap.exists() ? (snap.data().template || []) : DEFAULT_CAMPAIGN_TEMPLATE;
      if (templateTasks.length === 0) templateTasks = DEFAULT_CAMPAIGN_TEMPLATE;
    } else {
      templateTasks = snap.exists() ? (snap.data().template || []) : DEFAULT_SALES_TEMPLATE;
      if (templateTasks.length === 0) templateTasks = DEFAULT_SALES_TEMPLATE;
    }

    const upgradedTasks = upgradeTemplateTasksToFull(
      templateTasks.map((t: Record<string, unknown>) => ({
        ...t,
        status: 'To do',
      }))
    ).map((task) => {
      const stage = stagesWithCategories.find(
        (s) => String(s.id) === String(task.stageId)
      );
      const cats = categoriesForStep(stage);
      const categoryId = resolveTaskCategoryId(task, cats);
      return {
        ...task,
        taskCategoryId: categoryId,
        taskCategory: resolveCategoryName(categoryId, cats),
      };
    });

    const { owner, others, assignees: _a, ...restForm } = formData;

    const settings = await getMarketingGovernanceSettings();
    const kind = type as InitiativeEntityKind;
    let stageDeadlines: Record<string, string> | undefined;
    if (shouldAutoComputeStageDeadlines(settings, kind)) {
      stageDeadlines = computeStageDeadlines(
        formData.date,
        settings.stageDeadlines.offsets[kind]
      );
    }

    return stripUndefinedDeep({
      ...restForm,
      name: formData.name,
      date: formData.date,
      city: formData.city,
      owner: owner || '',
      others,
      phase: 'p1',
      status: 'upcoming',
      spent: 0,
      expenses: [],
      ...(stageDeadlines ? { stageDeadlines } : {}),
      ...(type === 'event'
        ? {
            targetKpi: formData.targetKpi || '',
            achievedKpi: formData.achievedKpi || '',
            eventMode: 'offline',
            funding: 'Self-funded',
            audience: 'Open',
          }
        : {
            type:
              type === 'program'
                ? 'Platform event'
                : type === 'campaign'
                  ? 'Campaign'
                  : 'Sales campaign',
            funding: 'Self-funded',
            audience: 'Open',
          }),
      detailedTasks: upgradedTasks,
      createdAt: new Date().toISOString(),
      governanceStatus: 'approved' as const,
    });
  };

  const finalizeSubmit = async (
    newDoc: Record<string, unknown>,
    governance?: { pending: boolean; reason?: string; daysGap?: number }
  ) => {
    const payload = stripUndefinedDeep({
      ...newDoc,
      ...(governance?.pending
        ? {
            governanceStatus: 'pending_approval',
            governanceRequestedAt: new Date().toISOString(),
            _governance: {
              needsRequest: true,
              type: 'creation' as const,
              reason: governance.reason || '',
              daysGap: governance.daysGap,
              initiativeKind: type,
              requestedBy: userEmail || '',
              eventDate: formData.date,
              initiativeName: formData.name,
            },
          }
        : { governanceStatus: 'approved' }),
    });
    await onSubmit(payload);
    showToast(
      governance?.pending
        ? `${TYPE_LABELS[type]} saved as pending approval`
        : type === 'event'
          ? 'Event created successfully!'
          : type === 'program'
            ? 'Platform event created successfully!'
            : type === 'campaign'
              ? 'Campaign created successfully!'
              : 'Sales campaign created successfully!'
    );
    setGovernanceConfirm(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name || !formData.date) {
      showToast('Please fill in both Name and Date', 'error');
      return;
    }

    setLoading(true);

    try {
      const newDoc = await buildNewDoc();
      const settings = await getMarketingGovernanceSettings();
      const kind = type as InitiativeEntityKind;
      const today = calendarToday();
      const requiresApproval = needsCreationApproval(settings, kind, formData.date, today);

      if (requiresApproval) {
        const daysGap = daysBetween(today, formData.date);
        setGovernanceConfirm({
          doc: newDoc,
          daysGap,
          minDays: settings.creationLeadTime.minDaysBeforeEvent,
        });
        setLoading(false);
        return;
      }

      await finalizeSubmit(newDoc);
    } catch (error) {
      console.error('Error creating initiative:', error);
      showToast('Failed to create initiative. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGovernanceConfirm = async (reason: string) => {
    if (!governanceConfirm) return;
    setLoading(true);
    try {
      await finalizeSubmit(governanceConfirm.doc, {
        pending: true,
        reason,
        daysGap: governanceConfirm.daysGap,
      });
    } catch (error) {
      console.error('Error creating pending initiative:', error);
      showToast('Failed to save initiative. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const renderField = (field: any) => {
    const val = formData[field.id] || '';
    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      setFormData({ ...formData, [field.id]: e.target.value });
    };

    if (field.type === 'dropdown' || field.type === 'select') {
      return (
        <>
          <label>{field.label}</label>
          <select value={val} onChange={handleChange}>
            <option value="">Select {field.label}...</option>
            {(field.options || []).map((opt: string) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </>
      );
    }
    if (field.type === 'textarea') {
      return (
        <>
          <label>{field.label}</label>
          <textarea 
            value={val} 
            onChange={handleChange} 
            placeholder={`Enter ${field.label}...`}
          />
        </>
      );
    }
    return (
      <>
        <label>{field.label}</label>
        <input 
          type={field.type || 'text'}
          value={val} 
          onChange={handleChange} 
          placeholder={`Enter ${field.label}...`}
        />
      </>
    );
  };

  return (
    <>
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2>Create new {TYPE_LABELS[type]}</h2>
          <button className={styles.closeBtn} onClick={onClose}>×</button>
        </div>
        
        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.row}>
            <div className={styles.field}>
              <label>Name <span style={{ color: 'var(--red)' }}>*</span></label>
              <input 
                required
                value={formData.name}
                onChange={e => setFormData({...formData, name: e.target.value})}
                placeholder={`Enter ${TYPE_LABELS[type]} name...`}
              />
            </div>

            <div className={styles.field}>
              <label>Date <span style={{ color: 'var(--red)' }}>*</span></label>
              <input 
                type="date"
                required
                value={formData.date}
                onChange={e => setFormData({...formData, date: e.target.value})}
              />
            </div>
          </div>

          {type === 'event' && (
            <div className={styles.row}>
              <div className={styles.field}>
                <label>Target KPI</label>
                <input
                  value={formData.targetKpi || ''}
                  onChange={e => setFormData({ ...formData, targetKpi: e.target.value })}
                  placeholder="e.g. 200 registrations"
                />
              </div>
              <div className={styles.field}>
                <label>Achieved KPI</label>
                <input
                  value={formData.achievedKpi || ''}
                  onChange={e => setFormData({ ...formData, achievedKpi: e.target.value })}
                  placeholder="e.g. 142 registrations"
                />
              </div>
            </div>
          )}

          <div className={styles.field}>
            <label>Owner</label>
            <select
              value={formData.owner}
              onChange={(e) => setFormData({ ...formData, owner: e.target.value })}
            >
              <option value="">Select owner...</option>
              {users
                .filter((u) => u.status !== 'former')
                .map((user) => (
                  <option key={user.id} value={user.displayName}>
                    {user.displayName}
                  </option>
                ))}
            </select>
          </div>

          <div className={styles.field}>
            <label>Others (multiple)</label>
            <MultiSelectDropdown
              size="modal"
              values={formData.others}
              placeholder="Select others…"
              options={users
                .filter((u) => u.status !== 'former')
                .map((user) => ({
                  value: user.displayName,
                  label: user.displayName,
                }))}
              onChange={(next) => setFormData((prev) => ({ ...prev, others: next }))}
            />
          </div>

          {/* Dynamic Configurable Fields */}
          <div className={styles.formGrid}>
            {(() => {
              const items = config.filter((field: any) => {
                const label = field.label.toLowerCase();
                return !['name', 'date', 'assignee'].some(k => label.includes(k));
              });

              // Group items into pairs for rows
              const rows = [];
              for (let i = 0; i < items.length; i += 2) {
                const item1 = items[i];
                const item2 = items[i + 1];

                const isWide = (item: any) => item?.type === 'textarea' || item?.label?.toLowerCase().includes('data') || item?.label?.toLowerCase().includes('description');

                if (isWide(item1)) {
                  rows.push(<div key={item1.id} className={styles.field} style={{ gridColumn: '1 / -1' }}>{renderField(item1)}</div>);
                  i--; // Re-process item2 as item1 in next loop
                } else if (item2 && !isWide(item2)) {
                  rows.push(
                    <div key={`${item1.id}-${item2.id}`} className={styles.row}>
                      <div className={styles.field}>{renderField(item1)}</div>
                      <div className={styles.field}>{renderField(item2)}</div>
                    </div>
                  );
                } else {
                  rows.push(<div key={item1.id} className={styles.field}>{renderField(item1)}</div>);
                }
              }
              return rows;
            })()}
          </div>

          <div className={styles.footer}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button type="submit" className={styles.submitBtn} disabled={loading}>
              {loading
                ? 'Creating...'
                : type === 'event'
                  ? 'Create Event'
                  : type === 'program'
                    ? 'Create platform event'
                    : 'Create campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
    <GovernanceConfirmModal
      isOpen={!!governanceConfirm}
      title="Approval required"
      message={
        governanceConfirm
          ? `This ${TYPE_LABELS[type]} is only ${governanceConfirm.daysGap} day(s) before the event date. The minimum is ${governanceConfirm.minDays} days. It will be saved as pending approval until a privileged user approves it.`
          : ''
      }
      onClose={() => setGovernanceConfirm(null)}
      onConfirm={handleGovernanceConfirm}
    />
    </>
  );
};

export default NewEventModal;
