import {
  DEFAULT_CAMPAIGN_STAGES,
  DEFAULT_CAMPAIGN_TEMPLATE,
  DEFAULT_PROGRAM_TEMPLATE,
  DEFAULT_SALES_STAGES,
  DEFAULT_SALES_TEMPLATE,
  getDefaultStagesBoard,
} from '@/lib/initiativeEntity';
import { DEFAULT_INITIATIVE_FORM_FIELDS } from '@/lib/eventFormConfig';
import { DEFAULT_STATUS_COLUMNS } from '@/types/task';
import { MOCK_ALLOWED_EMAILS } from '@/lib/mockMode';
import {
  marketingFeedbackSummaryDocId,
  marketingKpiSummaryDocId,
  marketingLearningsSummaryDocId,
} from '@/lib/marketingInsights';

function monthOffset(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function isoDay(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function nowIso(): string {
  return new Date().toISOString();
}

function detailedTasks(
  titles: { stageId: string; title: string; owner: string; status?: string }[]
) {
  return titles.map((t, i) => ({
    id: `dt-${i + 1}-${Math.random().toString(36).slice(2, 7)}`,
    stageId: t.stageId,
    title: t.title,
    source: 'Internal',
    owner: t.owner,
    status: t.status || 'todo',
    dueDate: isoDay(7 + i),
  }));
}

const USERS = [
  {
    id: 'user-samiksha',
    email: MOCK_ALLOWED_EMAILS[0],
    displayName: 'Samiksha',
    role: 'admin',
    status: 'active',
    designation: 'Marketing',
    team: 'Growth',
    createdAt: nowIso(),
  },
  {
    id: 'user-sreya',
    email: MOCK_ALLOWED_EMAILS[1],
    displayName: 'Sreya',
    role: 'admin',
    status: 'active',
    designation: 'Marketing',
    team: 'Growth',
    createdAt: nowIso(),
  },
  {
    id: 'user-srivarun',
    email: MOCK_ALLOWED_EMAILS[2],
    displayName: 'Srivarun',
    role: 'admin',
    status: 'active',
    designation: 'Product',
    team: 'Core',
    createdAt: nowIso(),
  },
  {
    id: 'user-alex',
    email: 'alex@hidevs.demo',
    displayName: 'Alex Chen',
    role: 'employee',
    status: 'active',
    designation: 'Marketing',
    team: 'Growth',
    createdAt: nowIso(),
  },
  {
    id: 'user-jordan',
    email: 'jordan@hidevs.demo',
    displayName: 'Jordan Lee',
    role: 'employee',
    status: 'active',
    designation: 'Ops',
    team: 'Ops',
    createdAt: nowIso(),
  },
];

export type LocalDbShape = {
  collections: Record<string, Record<string, Record<string, unknown>>>;
};

export function buildSeedDb(): LocalDbShape {
  const thisMonth = monthOffset(0);
  const nextMonth = monthOffset(1);
  const owners = [USERS[0].email, USERS[1].email, USERS[2].email, USERS[3].email];

  const events: Record<string, Record<string, unknown>> = {
    'evt-ai-workshop': {
      name: 'AI Career Workshop',
      date: `${thisMonth}-12`,
      phase: 'p2',
      owner: owners[0],
      others: owners[1],
      type: 'Workshop',
      category: 'Community',
      budget: 25000,
      spent: 8200,
      createdAt: nowIso(),
      lumaEventId: 'mock-luma-1',
      luma: { registeredCount: 148, attendedCount: 96, checkedInCount: 88 },
      detailedTasks: detailedTasks([
        { stageId: 'p1', title: 'Finalize speaker lineup', owner: owners[0], status: 'done' },
        { stageId: 'p1', title: 'Book venue / Zoom', owner: owners[1], status: 'done' },
        { stageId: 'p2', title: 'Launch LinkedIn promo', owner: owners[0], status: 'progress' },
        { stageId: 'p2', title: 'Email invite blast', owner: owners[3], status: 'todo' },
        { stageId: 'p3', title: 'Send reminder sequence', owner: owners[1], status: 'todo' },
      ]),
    },
    'evt-hackathon': {
      name: 'Weekend Build Hackathon',
      date: `${thisMonth}-22`,
      phase: 'p1',
      owner: owners[2],
      others: owners[0],
      type: 'Hackathon',
      category: 'Product',
      budget: 40000,
      spent: 5000,
      createdAt: nowIso(),
      lumaEventId: 'mock-luma-2',
      luma: { registeredCount: 210, attendedCount: 0, checkedInCount: 0 },
      detailedTasks: detailedTasks([
        { stageId: 'p1', title: 'Draft problem statements', owner: owners[2], status: 'progress' },
        { stageId: 'p1', title: 'Confirm mentors', owner: owners[0], status: 'todo' },
        { stageId: 'p2', title: 'Open registrations', owner: owners[1], status: 'todo' },
      ]),
    },
    'evt-alumni-meetup': {
      name: 'Alumni Meetup Night',
      date: `${nextMonth}-05`,
      phase: 'p1',
      owner: owners[1],
      others: owners[3],
      type: 'Meetup',
      category: 'Community',
      budget: 15000,
      spent: 0,
      createdAt: nowIso(),
      luma: { registeredCount: 64, attendedCount: 0, checkedInCount: 0 },
      detailedTasks: detailedTasks([
        { stageId: 'p1', title: 'Pick city venue', owner: owners[1], status: 'todo' },
        { stageId: 'p1', title: 'Create invite list', owner: owners[3], status: 'todo' },
      ]),
    },
    'evt-demo-day': {
      name: 'Product Demo Day',
      date: `${thisMonth}-08`,
      phase: 'p5',
      owner: owners[2],
      others: owners[0],
      type: 'Showcase',
      category: 'Product',
      budget: 18000,
      spent: 16200,
      createdAt: nowIso(),
      luma: { registeredCount: 92, attendedCount: 71, checkedInCount: 68 },
      detailedTasks: detailedTasks([
        { stageId: 'p4', title: 'Run live demos', owner: owners[2], status: 'done' },
        { stageId: 'p5', title: 'Collect NPS feedback', owner: owners[0], status: 'progress' },
        { stageId: 'p5', title: 'Publish recap blog', owner: owners[1], status: 'todo' },
      ]),
    },
  };

  const programs: Record<string, Record<string, unknown>> = {
    'prg-cohort-onboarding': {
      name: 'July Cohort Onboarding',
      date: `${thisMonth}-15`,
      phase: 'p2',
      owner: owners[0],
      others: owners[2],
      type: 'Program',
      budget: 12000,
      spent: 4000,
      createdAt: nowIso(),
      detailedTasks: detailedTasks([
        { stageId: 'p1', title: 'Welcome email sequence', owner: owners[0], status: 'done' },
        { stageId: 'p2', title: 'Kickoff live session', owner: owners[2], status: 'progress' },
        { stageId: 'p3', title: 'Collect testimonials', owner: owners[1], status: 'todo' },
      ]),
    },
    'prg-mentor-hours': {
      name: 'Weekly Mentor Hours',
      date: `${thisMonth}-18`,
      phase: 'p1',
      owner: owners[1],
      others: owners[3],
      type: 'Program',
      budget: 8000,
      spent: 1200,
      createdAt: nowIso(),
      detailedTasks: detailedTasks([
        { stageId: 'p1', title: 'Schedule mentor slots', owner: owners[1], status: 'progress' },
        { stageId: 'p2', title: 'Publish booking link', owner: owners[3], status: 'todo' },
      ]),
    },
  };

  const campaigns: Record<string, Record<string, unknown>> = {
    'cmp-linkedin-growth': {
      name: 'LinkedIn Growth Sprint',
      date: `${thisMonth}-28`,
      phase: 'p3',
      owner: owners[1],
      others: owners[0],
      type: 'Campaign',
      budget: 30000,
      spent: 14500,
      createdAt: nowIso(),
      detailedTasks: detailedTasks([
        { stageId: 'p1', title: 'Define ICP segments', owner: owners[1], status: 'done' },
        { stageId: 'p2', title: 'Build lead list', owner: owners[0], status: 'done' },
        { stageId: 'p3', title: 'Write creative variants', owner: owners[1], status: 'progress' },
        { stageId: 'p5', title: 'Launch ads', owner: owners[0], status: 'todo' },
      ]),
    },
    'cmp-referral': {
      name: 'Referral Boost Campaign',
      date: `${nextMonth}-10`,
      phase: 'p1',
      owner: owners[0],
      others: owners[2],
      type: 'Campaign',
      budget: 10000,
      spent: 0,
      createdAt: nowIso(),
      detailedTasks: detailedTasks([
        { stageId: 'p1', title: 'Design referral offer', owner: owners[0], status: 'todo' },
        { stageId: 'p1', title: 'Landing page copy', owner: owners[2], status: 'todo' },
      ]),
    },
  };

  const tasks: Record<string, Record<string, unknown>> = {};
  const taskSeeds = [
    { title: 'Finalize workshop agenda', status: 'progress', dept: 'marketing', assignee: owners[0], due: 2 },
    { title: 'Design event poster', status: 'todo', dept: 'marketing', assignee: owners[1], due: 4 },
    { title: 'Confirm hackathon judges', status: 'todo', dept: 'product', assignee: owners[2], due: 6 },
    { title: 'Update CRM invite list', status: 'review', dept: 'sales', assignee: owners[0], due: 3 },
    { title: 'Ship onboarding checklist', status: 'done', dept: 'product', assignee: owners[2], due: -2 },
    { title: 'Write LinkedIn carousel', status: 'progress', dept: 'marketing', assignee: owners[1], due: 1 },
    { title: 'Book studio for Demo Day recap', status: 'done', dept: 'marketing', assignee: owners[3], due: -1 },
    { title: 'QA registration form', status: 'todo', dept: 'product', assignee: owners[2], due: 5 },
    { title: 'Prepare mentor briefing', status: 'progress', dept: 'marketing', assignee: owners[0], due: 3 },
    { title: 'Draft referral landing page', status: 'todo', dept: 'marketing', assignee: owners[1], due: 8 },
    { title: 'Sync budget sheet', status: 'review', dept: 'marketing', assignee: owners[0], due: 2 },
    { title: 'Collect Demo Day NPS', status: 'progress', dept: 'product', assignee: owners[2], due: 1 },
  ];

  taskSeeds.forEach((t, i) => {
    const id = `task-${i + 1}`;
    const createdAt = nowIso();
    tasks[id] = {
      title: t.title,
      description: `Mock task for demo — ${t.title}`,
      status: t.status,
      priority: i % 4 === 0 ? 'high' : i % 3 === 0 ? 'urgent' : 'medium',
      assignees: [t.assignee],
      department: t.dept,
      dueDate: isoDay(t.due),
      tags: ['demo'],
      subtasks: [],
      checklist: [],
      comments: [],
      activity: [{ id: `act-${i}`, text: 'Created', at: createdAt, userName: 'System' }],
      statusHistory: [{ status: t.status, at: createdAt }],
      createdAt,
      createdBy: t.assignee,
      ...(t.status === 'done' ? { completedAt: createdAt } : {}),
    };
  });

  const users: Record<string, Record<string, unknown>> = {};
  USERS.forEach((u) => {
    users[u.id] = { ...u };
  });

  const whitelist: Record<string, Record<string, unknown>> = {};
  USERS.forEach((u) => {
    whitelist[u.email.toLowerCase()] = {
      email: u.email,
      name: u.displayName,
      role: u.role,
      designation: u.designation,
      team: u.team,
    };
  });

  const settings: Record<string, Record<string, unknown>> = {
    event_stages: { stages: getDefaultStagesBoard('event') },
    program_stages: { stages: getDefaultStagesBoard('program') },
    campaign_stages: { stages: DEFAULT_CAMPAIGN_STAGES },
    sales_stages: { stages: DEFAULT_SALES_STAGES },
    event_template: { tasks: [] },
    program_template: { template: DEFAULT_PROGRAM_TEMPLATE },
    campaign_template: { template: DEFAULT_CAMPAIGN_TEMPLATE },
    sales_template: { template: DEFAULT_SALES_TEMPLATE },
    initiative_form_config: { formFields: DEFAULT_INITIATIVE_FORM_FIELDS },
    task_status_columns: { columns: DEFAULT_STATUS_COLUMNS },
    calendar_config: {},
    marketing_governance: { enabled: false },
    [`marketing_events_summary_${thisMonth}`]: {
      summary:
        'Events are tracking well this month. Workshop registrations are strong; hackathon needs a promo push this week.',
      updatedAt: nowIso(),
    },
    [`marketing_programs_summary_${thisMonth}`]: {
      summary: 'Cohort onboarding is mid-flight. Mentor hours need slot confirmation.',
      updatedAt: nowIso(),
    },
    [`marketing_campaigns_summary_${thisMonth}`]: {
      summary: 'LinkedIn sprint is in content production. Referral campaign is still in planning.',
      updatedAt: nowIso(),
    },
    [marketingKpiSummaryDocId(thisMonth)]: {
      bullets: [
        'Workshop registrations at 148 — on track for 150 target',
        'Demo Day NPS collection in progress',
        'Hackathon promo needs acceleration this week',
      ],
      atRisk: ['Hackathon mentor confirmations'],
      narrative:
        'Overall marketing velocity is healthy. Focus remaining budget on hackathon awareness.',
      generatedAt: nowIso(),
    },
    [marketingFeedbackSummaryDocId(thisMonth)]: {
      loved: ['Hands-on workshop format', 'Clear mentor guidance'],
      complaints: ['Registration form felt long'],
      sources: [{ eventId: 'evt-ai-workshop', name: 'AI Career Workshop', href: '/events/evt-ai-workshop' }],
      generatedAt: nowIso(),
    },
    [marketingLearningsSummaryDocId(thisMonth)]: {
      learnings: [
        'Shorter signup forms convert better',
        'LinkedIn carousels outperform static posts for workshops',
      ],
      sources: [{ eventId: 'evt-demo-day', name: 'Product Demo Day', href: '/events/evt-demo-day' }],
      generatedAt: nowIso(),
    },
  };

  return {
    collections: {
      events,
      programs,
      campaigns,
      sales: {},
      tasks,
      users,
      whitelist,
      settings,
      monthly_burning: {
        [thisMonth]: {
          month: thisMonth,
          problems: [
            {
              id: 'burn-1',
              title: 'Registration conversion dip',
              description: 'Workshop page CTR is healthy but form completion dropped ~12%.',
              challenge: 'Identify friction in the last step of signup.',
              reward: 'Recover 20+ registrations before Friday.',
            },
          ],
          updatedAt: nowIso(),
        },
      },
      marketing_monthly_goals: {
        [thisMonth]: {
          month: thisMonth,
          items: [
            'Hit 150 workshop registrations',
            'Ship LinkedIn creative set',
            'Confirm hackathon mentors',
            'Publish Demo Day recap',
            'Lock referral offer copy',
          ],
          updatedAt: nowIso(),
        },
      },
      deleted_items: {},
      marketing_governance_requests: {},
    },
  };
}
