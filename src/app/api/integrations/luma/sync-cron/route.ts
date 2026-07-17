import { NextResponse } from 'next/server';
import { isLumaCronEnabled, syncCurrentMonthLuma } from '@/lib/lumaSync';

export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const cronSecret = process.env.CRON_SECRET;

    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isLumaCronEnabled()) {
      return NextResponse.json({ message: 'Luma auto-sync is disabled (LUMA_CRON_ENABLED).' });
    }

    const result = await syncCurrentMonthLuma();

    return NextResponse.json({
      success: true,
      message: 'Luma current-month sync completed.',
      ...result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Luma sync-cron error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
