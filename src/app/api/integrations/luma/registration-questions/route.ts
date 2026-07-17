import { NextResponse } from 'next/server';
import { LumaApiError, LumaConfigError } from '@/lib/lumaClient';
import { mergeEventLuma } from '@/lib/lumaEventDoc';
import { defaultQuestionSelection, discoverRegistrationQuestions } from '@/lib/lumaRegistration';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const eventId = (body?.eventId as string | undefined)?.trim();
    const lumaEventId = (body?.lumaEventId as string | undefined)?.trim();

    if (!eventId) {
      return NextResponse.json({ error: 'eventId is required' }, { status: 400 });
    }
    if (!lumaEventId) {
      return NextResponse.json({ error: 'lumaEventId is required' }, { status: 400 });
    }

    const { questions, guestsWithAnswers } = await discoverRegistrationQuestions(lumaEventId);
    const selection = defaultQuestionSelection(questions);
    const now = new Date().toISOString();

    await mergeEventLuma(eventId, 'events', {
      registrationQuestions: questions,
      registrationQuestionsLoadedAt: now,
      registrationQuestionSelection: selection,
    });

    return NextResponse.json({
      ok: true,
      questions,
      selection,
      guestsWithAnswers,
      loadedAt: now,
    });
  } catch (e) {
    if (e instanceof LumaConfigError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    if (e instanceof LumaApiError) {
      const status = e.status === 429 ? 429 : e.status >= 400 && e.status < 500 ? e.status : 502;
      return NextResponse.json({ error: e.message }, { status });
    }
    const message = e instanceof Error ? e.message : 'Failed to load registration questions';
    console.error('Luma registration questions error:', e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
