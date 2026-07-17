import { NextResponse } from 'next/server';
import { LumaApiError, LumaConfigError } from '@/lib/lumaClient';
import { syncLumaEntity } from '@/lib/lumaSync';

export async function POST(req: Request) {
  let eventId: string | undefined;
  let collectionName: 'events' | 'programs' = 'events';

  try {
    const body = await req.json();
    eventId = body?.eventId as string | undefined;
    const entityType = body?.entityType === 'program' ? 'program' : 'event';
    collectionName = entityType === 'program' ? 'programs' : 'events';
    const lumaEventId = (body?.lumaEventId as string | undefined)?.trim();
    const eventName = body?.eventName as string | undefined;

    if (!eventId) {
      return NextResponse.json({ error: 'eventId is required' }, { status: 400 });
    }

    const result = await syncLumaEntity({
      collectionName,
      eventId,
      lumaEventId,
      eventName,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status || 500 });
    }

    return NextResponse.json({
      ok: true,
      lumaEventName: result.lumaEventName,
      registeredCount: result.registeredCount,
      attendedCount: result.attendedCount,
      lastSyncedAt: result.lastSyncedAt,
      statusBreakdown: result.statusBreakdown,
      utmBreakdown: result.utmBreakdown,
      recentGuests: result.recentGuests,
      approvedCount: result.approvedCount,
      pendingApprovalCount: result.pendingApprovalCount,
      waitlistCount: result.waitlistCount,
      eventMeta: result.eventMeta,
    });
  } catch (e) {
    if (e instanceof LumaConfigError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    if (e instanceof LumaApiError) {
      const status = e.status === 429 ? 429 : e.status >= 400 && e.status < 500 ? e.status : 502;
      return NextResponse.json({ error: e.message }, { status });
    }

    const message = e instanceof Error ? e.message : 'Luma sync failed';
    console.error('Luma sync error:', e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
