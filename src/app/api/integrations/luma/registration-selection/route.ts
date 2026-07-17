import { NextResponse } from 'next/server';
import { mergeEventLuma } from '@/lib/lumaEventDoc';

/** Persist which registration questions are included in AI summary (PII-safe selection). */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const eventId = (body?.eventId as string | undefined)?.trim();
    const selectedQuestionLabels = body?.selectedQuestionLabels as string[] | undefined;

    if (!eventId) {
      return NextResponse.json({ error: 'eventId is required' }, { status: 400 });
    }
    if (!Array.isArray(selectedQuestionLabels)) {
      return NextResponse.json({ error: 'selectedQuestionLabels array is required' }, { status: 400 });
    }

    const selection = selectedQuestionLabels.map((s) => String(s).trim()).filter(Boolean);
    const luma = await mergeEventLuma(eventId, 'events', {
      registrationQuestionSelection: selection,
    });

    return NextResponse.json({ ok: true, selection: luma.registrationQuestionSelection });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to save selection';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
