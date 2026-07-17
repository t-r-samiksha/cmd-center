import type { MarketingInsightsBundle } from '@/lib/marketingInsights';
import type { SyncCurrentMonthLumaResult } from '@/lib/lumaSync';

export function formatLumaSyncToast(result: SyncCurrentMonthLumaResult): string {
  const lines: string[] = [`Luma sync — ${result.month}`];

  const failed = result.errors || [];
  const errorKeys = new Set(failed.map((e) => `${e.collection}:${e.id}`));
  const synced = (result.results || []).filter((r) => r.ok);
  const skipped = (result.results || []).filter(
    (r) => !r.ok && !errorKeys.has(`${r.collection}:${r.id}`)
  );

  lines.push(`${result.synced} synced · ${result.skipped} skipped · ${result.failed} failed`);

  if (synced.length > 0) {
    lines.push('');
    lines.push('Updated:');
    synced.slice(0, 8).forEach((r) => {
      const name = r.name || r.id;
      const reg = r.registeredCount != null ? `${r.registeredCount} reg` : null;
      const att = r.attendedCount != null ? `${r.attendedCount} in` : null;
      const stats = [reg, att].filter(Boolean).join(', ');
      lines.push(`• ${name}${stats ? ` (${stats})` : ''}`);
    });
    if (synced.length > 8) {
      lines.push(`• +${synced.length - 8} more`);
    }
  }

  if (skipped.length > 0) {
    lines.push('');
    lines.push('Skipped:');
    skipped.slice(0, 5).forEach((r) => {
      lines.push(`• ${r.name || r.id}`);
    });
    if (skipped.length > 5) {
      lines.push(`• +${skipped.length - 5} more`);
    }
  }

  if (failed.length > 0) {
    lines.push('');
    lines.push('Failed:');
    failed.slice(0, 5).forEach((e) => {
      lines.push(`• ${e.name || e.id}: ${e.error}`);
    });
  }

  return lines.join('\n');
}

export function formatInsightsToast(data: {
  kpi: MarketingInsightsBundle['kpi'];
  feedback: MarketingInsightsBundle['feedback'];
  learnings: MarketingInsightsBundle['learnings'];
}): string {
  const lines: string[] = ['AI insights generated'];

  const kpi = data.kpi;
  if (kpi) {
    lines.push('');
    lines.push(
      `KPI narrative: ${kpi.bullets?.length || 0} highlights${kpi.atRisk?.length ? `, ${kpi.atRisk.length} at-risk` : ''}`
    );
    if (kpi.bullets?.length) {
      kpi.bullets.slice(0, 3).forEach((b) => lines.push(`• ${b}`));
      if (kpi.bullets.length > 3) lines.push(`• +${kpi.bullets.length - 3} more`);
    }
  }

  const feedback = data.feedback;
  if (feedback) {
    lines.push('');
    lines.push(
      `Feedback: ${feedback.loved?.length || 0} loved, ${feedback.complaints?.length || 0} complaints (${feedback.sources?.length || 0} events)`
    );
    feedback.loved?.slice(0, 2).forEach((b) => lines.push(`• ${b}`));
  }

  const learnings = data.learnings;
  if (learnings) {
    lines.push('');
    lines.push(
      `Learnings: ${learnings.learnings?.length || 0} bullets (${learnings.sources?.length || 0} events)`
    );
    learnings.learnings?.slice(0, 3).forEach((b) => lines.push(`• ${b}`));
    if ((learnings.learnings?.length || 0) > 3) {
      lines.push(`• +${(learnings.learnings?.length || 0) - 3} more`);
    }
  }

  return lines.join('\n');
}
