import { collection, doc, getDoc, getDocs } from '@/lib/fs';
import { db } from './firebase';
import { filterAssigneeDropdownUsers } from './assigneeUsers';
import {
  flattenMarketingTasks,
  type MarketingParent,
} from './marketingTasks';
import type { TeamMember } from './teamMemberUtils';
import type { CommandTask } from '@/types/task';
import { DEFAULT_STATUS_COLUMNS } from '@/types/task';
import {
  addCalendarDays,
  calendarToday,
  isDueToday,
  isOpenTask,
  isOverdue,
  isUpcomingWithinDays,
  normalizeDueCalendarDate,
  sortByPriorityThenDue,
} from './taskDashboard';
import type { DigestTask } from './emailService';

export const DIGEST_UPCOMING_DAYS = 4;
const DIGEST_TZ = process.env.CRON_TIMEZONE || 'Asia/Kolkata';

export function digestCalendarToday(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: DIGEST_TZ }).format(new Date());
  } catch {
    return calendarToday();
  }
}

async function loadStagesMap(docId: string): Promise<Record<string, string>> {
  const snap = await getDoc(doc(db, 'settings', docId));
  if (!snap.exists() || !Array.isArray(snap.data().stages)) return {};
  const map: Record<string, string> = {};
  snap.data().stages.forEach((s: { id: string; name: string }) => {
    map[s.id] = s.name;
  });
  return map;
}

export async function loadDigestTeamMembers(): Promise<TeamMember[]> {
  const [usersSnap, whitelistSnap] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'whitelist')),
  ]);

  const mergedMap = new Map<string, TeamMember>();

  whitelistSnap.docs.forEach((docSnap: any) => {
    const d = docSnap.data();
    const email = (d.email || docSnap.id).toLowerCase().trim();
    if (!email || !d.name) return;
    mergedMap.set(email, {
      name: String(d.name).trim(),
      email,
      role: (d.designation as string) || (d.role as string) || 'Team Member',
      avengerName: (d.avengerName as string)?.trim() || undefined,
    });
  });

  usersSnap.docs.forEach((docSnap: any) => {
    const d = docSnap.data();
    const email = (d.email || docSnap.id).toLowerCase().trim();
    if (!email) return;
    const nameFromUser = ((d.displayName as string) || (d.name as string))?.trim();
    const status = (d.status as string) || 'active';
    const avengerName = (d.avengerName as string)?.trim() || undefined;

    if (mergedMap.has(email)) {
      const existing = mergedMap.get(email)!;
      mergedMap.set(email, {
        ...existing,
        id: docSnap.id,
        status,
        avengerName: avengerName || existing.avengerName,
        name:
          nameFromUser && (!existing.name || existing.name.includes('.'))
            ? nameFromUser
            : existing.name,
      });
    } else {
      mergedMap.set(email, {
        id: docSnap.id,
        name: nameFromUser || email.split('@')[0],
        email,
        role: (d.designation as string) || (d.role as string) || 'Team Member',
        status,
        avengerName,
      });
    }
  });

  return filterAssigneeDropdownUsers(Array.from(mergedMap.values())).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

function mapFirestoreTask(id: string, data: Record<string, unknown>): CommandTask {
  return {
    id,
    title: String(data.title || 'Untitled task'),
    description: String(data.description || ''),
    status: String(data.status || 'todo'),
    priority: (data.priority as CommandTask['priority']) || 'medium',
    assignees: Array.isArray(data.assignees)
      ? (data.assignees as string[]).map((e) => e.toLowerCase().trim())
      : [],
    department: (data.department as CommandTask['department']) || 'product',
    dueDate: String(data.dueDate || ''),
    tags: Array.isArray(data.tags) ? (data.tags as string[]) : [],
    subtasks: Array.isArray(data.subtasks) ? (data.subtasks as CommandTask['subtasks']) : [],
    checklist: Array.isArray(data.checklist) ? (data.checklist as CommandTask['checklist']) : [],
    comments: Array.isArray(data.comments) ? (data.comments as CommandTask['comments']) : [],
    activity: Array.isArray(data.activity) ? (data.activity as CommandTask['activity']) : [],
    statusHistory: Array.isArray(data.statusHistory)
      ? (data.statusHistory as CommandTask['statusHistory'])
      : [],
    completedAt: data.completedAt as string | undefined,
    createdAt: String(data.createdAt || ''),
    createdBy: data.createdBy as string | undefined,
    source: data.source as CommandTask['source'],
  };
}

export async function loadAllDashboardTasks(
  members: TeamMember[]
): Promise<CommandTask[]> {
  const [
    tasksSnap,
    eventsSnap,
    programsSnap,
    campaignsSnap,
    salesSnap,
    eventStages,
    programStages,
    campaignStages,
    salesStages,
  ] = await Promise.all([
    getDocs(collection(db, 'tasks')),
    getDocs(collection(db, 'events')),
    getDocs(collection(db, 'programs')),
    getDocs(collection(db, 'campaigns')),
    getDocs(collection(db, 'sales')),
    loadStagesMap('event_stages'),
    loadStagesMap('program_template'),
    loadStagesMap('campaign_template'),
    loadStagesMap('sales_template'),
  ]);

  const manualTasks = tasksSnap.docs.map((docSnap: any) =>
    mapFirestoreTask(docSnap.id, docSnap.data() as Record<string, unknown>)
  );

  const stagesMap = {
    ...eventStages,
    ...programStages,
    ...campaignStages,
    ...salesStages,
  };

  const toParent = (docSnap: { id: string; data: () => Record<string, unknown> }) =>
    ({ id: docSnap.id, ...docSnap.data() }) as MarketingParent;

  const marketingTasks = flattenMarketingTasks(
    eventsSnap.docs.map(toParent),
    programsSnap.docs.map(toParent),
    campaignsSnap.docs.map(toParent),
    salesSnap.docs.map(toParent),
    members,
    stagesMap
  );

  return [...manualTasks, ...marketingTasks];
}

function statusLabel(statusId: string): string {
  return DEFAULT_STATUS_COLUMNS.find((c) => c.id === statusId)?.label || statusId;
}

function formatDigestSource(task: CommandTask): string {
  if (task.source) {
    const typeLabel =
      task.source.type === 'event'
        ? 'Event'
        : task.source.type === 'program'
          ? 'Program'
          : task.source.type === 'campaign'
            ? 'Campaign'
            : 'Sales';
    return `${task.source.parentName} (${typeLabel})`;
  }
  if (task.department === 'marketing') return 'Marketing';
  if (task.department === 'sales') return 'Sales';
  return 'Command Center';
}

export function commandTaskToDigestTask(task: CommandTask): DigestTask {
  const due = normalizeDueCalendarDate(task.dueDate);
  return {
    source: formatDigestSource(task),
    title: task.title,
    status: statusLabel(task.status),
    dueDate: due || undefined,
  };
}

export function isTaskRelevantForDigest(
  task: CommandTask,
  today: string = digestCalendarToday()
): boolean {
  if (!isOpenTask(task)) return false;
  if (isOverdue(task, today)) return true;
  if (isDueToday(task, today)) return true;
  if (isUpcomingWithinDays(task, today, DIGEST_UPCOMING_DAYS)) return true;
  return false;
}

export function filterTasksForDigest(
  tasks: CommandTask[],
  today: string = digestCalendarToday()
): CommandTask[] {
  return sortByPriorityThenDue(tasks.filter((t) => isTaskRelevantForDigest(t, today)));
}

export function groupDashboardTasksByAssignee(
  tasks: CommandTask[]
): Map<string, CommandTask[]> {
  const byEmail = new Map<string, CommandTask[]>();
  for (const task of tasks) {
    for (const email of task.assignees) {
      const normalized = email.toLowerCase().trim();
      if (!normalized) continue;
      if (!byEmail.has(normalized)) byEmail.set(normalized, []);
      byEmail.get(normalized)!.push(task);
    }
  }
  return byEmail;
}

export function tasksToDigestTasks(tasks: CommandTask[]): DigestTask[] {
  return filterTasksForDigest(tasks).map(commandTaskToDigestTask);
}

export function digestHasContent(
  tasks: DigestTask[],
  today: string = digestCalendarToday(),
  upcomingDays: number = DIGEST_UPCOMING_DAYS
): boolean {
  const upcomingLimit = addCalendarDays(today, upcomingDays);
  return tasks.some((t) => {
    const status = (t.status || '').toLowerCase();
    if (status === 'done' || status === 'completed' || status === 'skipped') return false;
    const due = t.dueDate ? normalizeDueCalendarDate(t.dueDate) : '';
    if (!due) return false;
    if (due < today) return true;
    if (due === today) return true;
    if (due > today && due <= upcomingLimit) return true;
    return false;
  });
}

export async function loadDigestTasksForEmail(
  email: string
): Promise<{ name: string; tasks: DigestTask[] }> {
  const normalized = email.toLowerCase().trim();
  const members = await loadDigestTeamMembers();
  const member = members.find((m) => m.email === normalized);
  const allTasks = await loadAllDashboardTasks(members);
  const byEmail = groupDashboardTasksByAssignee(allTasks);
  const userTasks = byEmail.get(normalized) || [];
  return {
    name: member?.name || normalized.split('@')[0],
    tasks: tasksToDigestTasks(userTasks),
  };
}
