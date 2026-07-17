import nodemailer from 'nodemailer';
import {
  DEFAULT_EMAIL_DIGEST_SETTINGS,
  formatDigestSubject,
  type EmailDigestRuntimeConfig,
  type EmailDigestSettings,
} from './emailDigestSettings';
import {
  DIGEST_UPCOMING_DAYS,
  digestCalendarToday,
  digestHasContent,
} from './digestTasks';
import {
  addCalendarDays,
  normalizeDueCalendarDate,
} from './taskDashboard';

export type DigestTask = {
  source?: string;
  title: string;
  status?: string;
  dueDate?: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toRuntimeConfig(
  config?: EmailDigestRuntimeConfig | EmailDigestSettings
): EmailDigestRuntimeConfig {
  return {
    sections: {
      ...DEFAULT_EMAIL_DIGEST_SETTINGS.sections,
      ...(config?.sections || {}),
    },
    fields: {
      ...DEFAULT_EMAIL_DIGEST_SETTINGS.fields,
      ...(config?.fields || {}),
    },
    subjectTemplate:
      config?.subjectTemplate || DEFAULT_EMAIL_DIGEST_SETTINGS.subjectTemplate,
  };
}

function isClosedStatus(status?: string): boolean {
  const s = (status || '').toLowerCase();
  return s === 'done' || s === 'completed' || s === 'skipped';
}

function formatTaskLine(task: DigestTask, config: EmailDigestRuntimeConfig): string {
  const parts: string[] = [`<strong>${escapeHtml(task.title)}</strong>`];

  if (config.fields.showStatus && task.status) {
    parts.push(`(${escapeHtml(task.status)})`);
  }

  if (config.fields.showDueDate && task.dueDate) {
    parts.push(`— Due: ${escapeHtml(task.dueDate)}`);
  }

  if (config.fields.showSource && task.source) {
    parts.push(`— Source: ${escapeHtml(task.source)}`);
  }

  return `<li>${parts.join(' ')}</li>`;
}

export function buildEmailHtml(
  name: string,
  tasks: DigestTask[],
  config?: EmailDigestRuntimeConfig
): string {
  const runtime = toRuntimeConfig(config);
  const todayStr = digestCalendarToday();
  const upcomingLimit = addCalendarDays(todayStr, DIGEST_UPCOMING_DAYS);

  const activeTasks = tasks.filter((t) => !isClosedStatus(t.status));

  const overdueTasks = activeTasks.filter((t) => {
    const due = t.dueDate ? normalizeDueCalendarDate(t.dueDate) : '';
    return due && due < todayStr;
  });

  const todayTasks = activeTasks.filter((t) => {
    const due = t.dueDate ? normalizeDueCalendarDate(t.dueDate) : '';
    return due === todayStr;
  });

  const upcomingTasks = activeTasks.filter((t) => {
    const due = t.dueDate ? normalizeDueCalendarDate(t.dueDate) : '';
    return due && due > todayStr && due <= upcomingLimit;
  });

  const blocks: string[] = [];

  if (runtime.sections.overdue && overdueTasks.length > 0) {
    blocks.push(`
      <h3 style="color: #e11d48;">Past — Overdue</h3>
      <ul>${overdueTasks.map((t) => formatTaskLine(t, runtime)).join('')}</ul>
    `);
  }

  if (runtime.sections.dueToday && todayTasks.length > 0) {
    blocks.push(`
      <h3 style="color: #10b981;">Current — Due Today</h3>
      <ul>${todayTasks.map((t) => formatTaskLine(t, runtime)).join('')}</ul>
    `);
  }

  if (runtime.sections.upcoming && upcomingTasks.length > 0) {
    blocks.push(`
      <h3 style="color: #3b82f6;">Upcoming — Next ${DIGEST_UPCOMING_DAYS} Days</h3>
      <ul>${upcomingTasks.map((t) => formatTaskLine(t, runtime)).join('')}</ul>
    `);
  }

  if (blocks.length === 0) {
    blocks.push('<p>No tasks in your digest window.</p>');
  }

  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <h2 style="color: #5B52C8;">Daily Tasks Update</h2>
      <p>Hi ${escapeHtml(name)},</p>
      <p>Here is your task summary from the Command Center — past overdue, due today, and upcoming in the next ${DIGEST_UPCOMING_DAYS} days:</p>
      ${blocks.join('')}
      <div style="margin-top: 25px; padding-top: 15px; border-top: 1px solid #e5e7eb; font-size: 13px; color: #4b5563; line-height: 1.6;">
        <strong>Quick Links:</strong><br />
        🚀 <a href="https://command.hidevs.xyz" style="color: #5B52C8; text-decoration: none; font-weight: bold;">Command Center (command.hidevs.xyz)</a><br />
        💻 <a href="https://workspace.hidevs.xyz" style="color: #5B52C8; text-decoration: none; font-weight: bold;">Workspace (workspace.hidevs.xyz)</a>
      </div>
      <p style="margin-top: 30px; font-size: 12px; color: #6b7280;">
        This is an automated email from the Hidevs Command Center.
      </p>
    </div>
  `;
}

export type SendDigestResult = { sent: boolean; reason?: string };

export const sendDailyTasksEmail = async (
  email: string,
  name: string,
  tasks: DigestTask[],
  config?: EmailDigestRuntimeConfig
): Promise<SendDigestResult> => {
  if (!digestHasContent(tasks)) {
    console.log(`Skipping email to ${email}: no digest tasks.`);
    return { sent: false, reason: 'no_tasks' };
  }

  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_PASS;

  if (!user || !pass) {
    console.warn('Skipping email send: GMAIL_USER or GMAIL_PASS is not set in .env');
    return { sent: false, reason: 'missing_credentials' };
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user,
      pass,
    },
  });

  const runtime = toRuntimeConfig(config);
  const html = buildEmailHtml(name, tasks, runtime);
  const subject = formatDigestSubject(name, runtime);

  try {
    await transporter.sendMail({
      from: `"Hidevs Command Center" <${user}>`,
      to: email,
      subject,
      html,
    });
    console.log(`Email sent successfully to ${email}`);
    return { sent: true };
  } catch (error) {
    console.error(`Failed to send email to ${email}`, error);
    return { sent: false, reason: 'send_failed' };
  }
};
