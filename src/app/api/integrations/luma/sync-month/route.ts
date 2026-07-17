import { NextResponse } from 'next/server';
import { syncMonthLuma } from '@/lib/lumaSync';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const month = (body?.month as string | undefined)?.trim();

    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: 'month is required (YYYY-MM)' }, { status: 400 });
    }

    const result = await syncMonthLuma(month);

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Luma month sync failed';
    console.error('Luma sync-month error:', e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
