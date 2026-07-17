import cron from 'node-cron';
import { sendDailyTasksEmail } from './emailService';
import {
  EmailDigestSettings,
  filterRecipientsBySettings,
  getEmailDigestSettings,
} from './emailDigestSettings';
import {
  digestHasContent,
  groupDashboardTasksByAssignee,
  loadAllDashboardTasks,
  loadDigestTeamMembers,
  tasksToDigestTasks,
} from './digestTasks';
import { isLumaCronEnabled, syncCurrentMonthLuma } from './lumaSync';

const cronTz = process.env.CRON_TIMEZONE || 'Asia/Kolkata';

let cronInitialized = false;

export function initCron() {
  if (cronInitialized) return;
  cronInitialized = true;
  console.log('Initializing daily tasks cron job...');

  cron.schedule('0 0 * * *', async () => {
    console.log('Running nightly Luma sync (current month)...');
    try {
      if (!isLumaCronEnabled()) {
        console.log('Luma sync skipped: LUMA_CRON_ENABLED is off.');
        return;
      }
      const result = await syncCurrentMonthLuma();
      console.log(
        `Luma sync done for ${result.month}: ${result.synced} synced, ${result.skipped} skipped, ${result.failed} failed`
      );
    } catch (e) {
      console.error('Error in nightly Luma sync job:', e);
    }
  }, {
    timezone: cronTz,
  });

  cron.schedule('0 9 * * *', async () => {
    console.log('Running daily task email job...');
    try {
      const settings = await getEmailDigestSettings();
      if (!settings.enabled) {
        console.log('Daily digest skipped: globally disabled.');
        return;
      }
      if (!settings.cronEnabled) {
        console.log('Daily digest skipped: cron disabled in settings.');
        return;
      }
      await processAndSendEmails(undefined, settings, { fromCron: true });
    } catch (e) {
      console.error('Error in daily tasks cron job:', e);
    }
  }, {
    timezone: cronTz,
  });
}

export async function processAndSendEmails(
  targetEmail?: string,
  settingsOverride?: EmailDigestSettings,
  options?: { fromCron?: boolean; force?: boolean }
) {
  const settings = settingsOverride ?? (await getEmailDigestSettings());

  if (!settings.enabled && !options?.force) {
    console.log('Digest send skipped: enabled is false.');
    return;
  }

  if (options?.fromCron && !settings.cronEnabled) {
    console.log('Digest send skipped: cronEnabled is false.');
    return;
  }

  if (!settings.sources.dashboardTasks) {
    console.log('Digest send skipped: dashboard task source is disabled.');
    return;
  }

  const members = await loadDigestTeamMembers();
  const recipientMap = filterRecipientsBySettings(
    new Map(members.map((m) => [m.email, { name: m.name, email: m.email }])),
    settings
  );

  const allTasks = await loadAllDashboardTasks(members);
  const tasksByEmail = groupDashboardTasksByAssignee(allTasks);

  const emailsToSend = targetEmail
    ? [targetEmail.toLowerCase().trim()]
    : Array.from(recipientMap.keys());

  let sentCount = 0;
  let skippedCount = 0;

  for (const email of emailsToSend) {
    if (!recipientMap.has(email)) continue;

    const member = recipientMap.get(email)!;
    const userTasks = tasksByEmail.get(email) || [];
    const digestTasks = tasksToDigestTasks(userTasks);

    if (!digestHasContent(digestTasks) && !options?.force) {
      console.log(`Skipping digest for ${email}: no past, current, or upcoming tasks.`);
      skippedCount += 1;
      continue;
    }

    const result = await sendDailyTasksEmail(email, member.name, digestTasks, settings);
    if (result.sent) sentCount += 1;
  }

  console.log(
    `Daily digest complete: ${sentCount} sent, ${skippedCount} skipped (no tasks).`
  );
}
