import { NextResponse } from 'next/server';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { fetchLumaEvent, LumaApiError, LumaConfigError } from '@/lib/lumaClient';
import { mergeEventLuma } from '@/lib/lumaEventDoc';
import {
  buildRegistrationSummaryPayload,
  defaultQuestionSelection,
} from '@/lib/lumaRegistration';
import { generateRegistrationSummaryWithAi } from '@/lib/lumaRegistrationSummary';
import type { EventLuma, LumaRegistrationSummary } from '@/types/eventReview';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const eventId = (body?.eventId as string | undefined)?.trim();
    const lumaEventId = (body?.lumaEventId as string | undefined)?.trim();
    const selectionFromBody = body?.selectedQuestionLabels as string[] | undefined;

    if (!eventId) {
      return NextResponse.json({ error: 'eventId is required' }, { status: 400 });
    }
    if (!lumaEventId) {
      return NextResponse.json({ error: 'lumaEventId is required' }, { status: 400 });
    }

    const eventSnap = await getDoc(doc(db, 'events', eventId));
    if (!eventSnap.exists()) {
      return NextResponse.json({ error: 'Event not found' }, { status: 404 });
    }

    const luma = (eventSnap.data().luma || {}) as EventLuma;
    const questions = luma.registrationQuestions || [];

    let selectedLabels: string[] = [];
    if (Array.isArray(selectionFromBody) && selectionFromBody.length > 0) {
      selectedLabels = selectionFromBody.map((s) => String(s).trim()).filter(Boolean);
    } else if (luma.registrationQuestionSelection?.length) {
      selectedLabels = luma.registrationQuestionSelection;
    } else if (questions.length) {
      selectedLabels = defaultQuestionSelection(questions);
    } else {
      return NextResponse.json(
        { error: 'Load registration questions first and select which fields to include.' },
        { status: 400 }
      );
    }

    if (selectedLabels.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one non-sensitive question for the summary.' },
        { status: 400 }
      );
    }

    const lumaEvent = await fetchLumaEvent(lumaEventId);
    const payload = await buildRegistrationSummaryPayload(lumaEventId, selectedLabels);

    if (payload.respondentCount === 0 || payload.questions.length === 0) {
      return NextResponse.json(
        { error: 'No registration answers found for the selected questions.' },
        { status: 400 }
      );
    }

    const ai = await generateRegistrationSummaryWithAi({
      eventName: lumaEvent.name,
      respondentCount: payload.respondentCount,
      questions: payload.questions,
    });

    const now = new Date().toISOString();
    const summary: LumaRegistrationSummary = {
      narrative: ai.narrative,
      bullets: ai.bullets,
      generatedAt: now,
      respondentCount: payload.respondentCount,
      selectedQuestionLabels: selectedLabels,
    };

    await mergeEventLuma(eventId, 'events', {
      registrationQuestionSelection: selectedLabels,
      registrationSummary: summary,
    });

    return NextResponse.json({ ok: true, summary });
  } catch (e) {
    if (e instanceof LumaConfigError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    if (e instanceof LumaApiError) {
      const status = e.status === 429 ? 429 : e.status >= 400 && e.status < 500 ? e.status : 502;
      return NextResponse.json({ error: e.message }, { status });
    }
    const message = e instanceof Error ? e.message : 'Failed to generate registration summary';
    console.error('Luma registration summary error:', e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
