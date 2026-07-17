import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  aggregateBudget,
  aggregateLuma,
  computeKpiHealth,
  filterInitiatives,
  type MarketingFilters,
} from '@/lib/marketingAggregations';
import { normalizeMarketingRow, type MarketingInitiative } from '@/lib/marketingInitiatives';
import {
  marketingFeedbackSummaryDocId,
  marketingKpiSummaryDocId,
  marketingLearningsSummaryDocId,
  type MarketingFeedbackSummary,
  type MarketingKpiSummary,
  type MarketingLearningsSummary,
} from '@/lib/marketingInsights';
import { itemsInMonth } from '@/lib/commandAggregations';

async function fetchMonthInitiatives(month: string): Promise<MarketingInitiative[]> {
  const collections: Array<{ name: 'events' | 'programs' | 'campaigns'; kind: 'event' | 'program' | 'campaign' }> = [
    { name: 'events', kind: 'event' },
    { name: 'programs', kind: 'program' },
    { name: 'campaigns', kind: 'campaign' },
  ];

  const all: MarketingInitiative[] = [];
  for (const { name, kind } of collections) {
    const snap = await getDocs(collection(db, name));
    snap.docs.forEach((d) => {
      const row = { id: d.id, ...d.data() } as Record<string, unknown>;
      const item = normalizeMarketingRow(row, kind);
      if (itemsInMonth([{ date: item.date, createdAt: item.createdAt }], month).length > 0) {
        all.push(item);
      }
    });
  }
  return all;
}

async function callGeminiJson<T>(prompt: string): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const genAI = new GoogleGenerativeAI(apiKey);
  const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const model = genAI.getGenerativeModel({ model: modelName });
  const result = await model.generateContent(prompt);
  const text = result.response.text().trim();
  const jsonMatch = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!jsonMatch) throw new Error('Gemini returned non-JSON response');
  return JSON.parse(jsonMatch[0]) as T;
}

export async function GET(req: Request) {
  const month = new URL(req.url).searchParams.get('month');
  if (!month) {
    return NextResponse.json({ error: 'month query param required' }, { status: 400 });
  }

  const [kpiSnap, feedbackSnap, learningsSnap] = await Promise.all([
    getDoc(doc(db, 'settings', marketingKpiSummaryDocId(month))),
    getDoc(doc(db, 'settings', marketingFeedbackSummaryDocId(month))),
    getDoc(doc(db, 'settings', marketingLearningsSummaryDocId(month))),
  ]);

  const kpi = kpiSnap.exists() ? (kpiSnap.data() as MarketingKpiSummary) : null;
  const feedback = feedbackSnap.exists() ? (feedbackSnap.data() as MarketingFeedbackSummary) : null;
  const learnings = learningsSnap.exists() ? (learningsSnap.data() as MarketingLearningsSummary) : null;

  const generatedAt =
    kpi?.generatedAt || feedback?.generatedAt || learnings?.generatedAt || null;

  return NextResponse.json({ kpi, feedback, learnings, generatedAt });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const month = (body?.month as string | undefined)?.trim();
    const filters = (body?.filters || {}) as Partial<MarketingFilters>;

    if (!month) {
      return NextResponse.json({ error: 'month is required' }, { status: 400 });
    }

    const all = await fetchMonthInitiatives(month);
    const filtered = filterInitiatives(all, {
      month,
      location: filters.location || 'all',
      initiativeType: filters.initiativeType || 'all',
      eventType: filters.eventType || 'all',
      phase: filters.phase || 'all',
    });

    const luma = aggregateLuma(filtered);
    const budget = aggregateBudget(filtered);
    const kpiHealth = computeKpiHealth(filtered, luma, budget);

    const feedbackSources = filtered
      .filter((i) => i.googleFeedback?.trim() || i.review?.feedback?.summary?.trim())
      .map((i) => ({
        eventId: i.id,
        name: i.name,
        href: i.href,
        text: (i.googleFeedback || i.review?.feedback?.summary || '').trim(),
      }));

    const learningSources = filtered
      .filter((i) => i.eventLearnings?.trim() || (i.review?.retro?.length ?? 0) > 0)
      .map((i) => ({
        eventId: i.id,
        name: i.name,
        href: i.href,
        text: [
          i.eventLearnings?.trim(),
          ...(i.review?.retro?.map((r) => r.text) || []),
        ]
          .filter(Boolean)
          .join('\n'),
      }));

    const contextBlock = JSON.stringify(
      {
        month,
        initiativeCount: filtered.length,
        kpiHealth,
        luma,
        budget: {
          totalBudget: budget.totalBudget,
          totalSpent: budget.totalSpent,
          utilizationPct: budget.utilizationPct,
        },
        events: filtered.map((i) => ({
          name: i.name,
          kind: i.kind,
          phase: i.phase,
          eventType: i.eventType,
          city: i.city,
        })),
      },
      null,
      2
    );

    const now = new Date().toISOString();

    const kpiPrompt = `You are a marketing operations analyst for HiDevs events.
Given this month's aggregate metrics (JSON), write a concise KPI narrative.
Return ONLY valid JSON:
{ "bullets": string[3-5], "atRisk": string[0-3], "narrative": string }
Do not invent numbers — reference only what is in the data.

DATA:
${contextBlock}`;

    const feedbackPrompt = `Summarize attendee feedback for marketing leadership.
Return ONLY valid JSON:
{ "loved": string[2-5], "complaints": string[1-4] }
Base insights on these source texts only. If empty, return empty arrays.

SOURCES:
${JSON.stringify(feedbackSources, null, 2)}`;

    const learningsPrompt = `Extract key learnings from event retrospectives.
Return ONLY valid JSON:
{ "learnings": string[3-6] }
Each bullet should be actionable. Base only on source text.

SOURCES:
${JSON.stringify(learningSources, null, 2)}`;

    const [kpiRaw, feedbackRaw, learningsRaw] = await Promise.all([
      callGeminiJson<{ bullets: string[]; atRisk: string[]; narrative: string }>(kpiPrompt),
      callGeminiJson<{ loved: string[]; complaints: string[] }>(feedbackPrompt),
      callGeminiJson<{ learnings: string[] }>(learningsPrompt),
    ]);

    const kpi: MarketingKpiSummary = {
      bullets: kpiRaw.bullets || [],
      atRisk: kpiRaw.atRisk || [],
      narrative: kpiRaw.narrative || '',
      generatedAt: now,
    };

    const feedback: MarketingFeedbackSummary = {
      loved: feedbackRaw.loved || [],
      complaints: feedbackRaw.complaints || [],
      sources: feedbackSources.map(({ eventId, name, href }) => ({ eventId, name, href })),
      generatedAt: now,
    };

    const learnings: MarketingLearningsSummary = {
      learnings: learningsRaw.learnings || [],
      sources: learningSources.map(({ eventId, name, href }) => ({ eventId, name, href })),
      generatedAt: now,
    };

    await Promise.all([
      setDoc(doc(db, 'settings', marketingKpiSummaryDocId(month)), kpi, { merge: true }),
      setDoc(doc(db, 'settings', marketingFeedbackSummaryDocId(month)), feedback, { merge: true }),
      setDoc(doc(db, 'settings', marketingLearningsSummaryDocId(month)), learnings, { merge: true }),
    ]);

    return NextResponse.json({ kpi, feedback, learnings, generatedAt: now });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Failed to generate insights';
    console.error('Marketing insights error:', e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
