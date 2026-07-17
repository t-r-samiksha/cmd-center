import { NextResponse } from 'next/server';
import { processAndSendEmails } from '@/lib/cron';
import { loadDigestTasksForEmail } from '@/lib/digestTasks';
import { sendDailyTasksEmail, buildEmailHtml } from '@/lib/emailService';
import { formatDigestSubject } from '@/lib/emailDigestSettings';
import {
  getEmailDigestSettings,
  mergeEmailDigestSettings,
  saveEmailDigestSettings,
  EmailDigestSettings,
} from '@/lib/emailDigestSettings';
import { requireAdminRequest } from '@/lib/apiAdminAuth';

export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const cronSecret = process.env.CRON_SECRET;

    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const settings = await getEmailDigestSettings();
    if (!settings.enabled) {
      return NextResponse.json({ message: 'Email digest is globally disabled.' });
    }
    if (!settings.cronEnabled) {
      return NextResponse.json({ message: 'Daily digest is disabled in settings.' });
    }

    await processAndSendEmails(undefined, settings, { fromCron: true });
    return NextResponse.json({
      success: true,
      message: 'Daily digest cron triggered successfully via Vercel.',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('API Send Digest GET Error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireAdminRequest(req);
    if (!authResult.ok) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const body = await req.json();
    const {
      action,
      email,
      force,
      settings: settingsPayload,
      overrideSettings,
    } = body as {
      action?: string;
      email?: string;
      force?: boolean;
      settings?: Partial<EmailDigestSettings>;
      overrideSettings?: Partial<EmailDigestSettings>;
    };

    if (!action) {
      return NextResponse.json(
        {
          error:
            'Missing action parameter (trigger_all, trigger_single, send_test, preview, get_settings, save_settings)',
        },
        { status: 400 }
      );
    }

    const baseSettings = await getEmailDigestSettings();
    const settingsPatch = settingsPayload || overrideSettings;
    const settings = settingsPatch
      ? mergeEmailDigestSettings({ ...baseSettings, ...settingsPatch })
      : baseSettings;

    if (action === 'get_settings') {
      return NextResponse.json({ success: true, settings: baseSettings });
    }

    if (action === 'save_settings') {
      await saveEmailDigestSettings(settings, authResult.email);
      return NextResponse.json({
        success: true,
        message: 'Email digest settings saved.',
        settings: await getEmailDigestSettings(),
      });
    }

    if (action !== 'send_test' && action !== 'preview' && !settings.enabled && !force) {
      return NextResponse.json(
        { error: 'Email digest is paused. Enable it in settings or use force: true.' },
        { status: 400 }
      );
    }

    if (action === 'trigger_all') {
      await processAndSendEmails(undefined, settings, { force: !!force });
      return NextResponse.json({
        success: true,
        message: 'All daily digest emails processed and sent.',
      });
    }

    if (action === 'trigger_single') {
      if (!email) {
        return NextResponse.json({ error: 'Missing email for single trigger' }, { status: 400 });
      }
      await processAndSendEmails(email, settings, { force: !!force });
      return NextResponse.json({
        success: true,
        message: `Daily digest email sent to ${email}.`,
      });
    }

    if (action === 'send_test') {
      if (!email) {
        return NextResponse.json({ error: 'Missing email for test send' }, { status: 400 });
      }
      const { name, tasks } = await loadDigestTasksForEmail(email);
      const result = await sendDailyTasksEmail(email, name, tasks, settings);
      if (!result.sent) {
        return NextResponse.json(
          {
            error:
              result.reason === 'no_tasks'
                ? `No digest tasks for ${email} (overdue, today, or next 4 days).`
                : 'Failed to send test email.',
          },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: `Digest email sent to ${email} using live dashboard tasks.`,
      });
    }

    if (action === 'preview') {
      if (!email) {
        return NextResponse.json({ error: 'Missing email for preview' }, { status: 400 });
      }
      const { name, tasks } = await loadDigestTasksForEmail(email);
      const html = buildEmailHtml(name, tasks, settings);
      const subject = formatDigestSubject(name, settings);
      return NextResponse.json({ success: true, html, subject, taskCount: tasks.length });
    }

    return NextResponse.json({ error: 'Invalid action specified' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('API Send Digest Error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
