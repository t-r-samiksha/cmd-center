import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { requireAdminRequest } from '@/lib/apiAdminAuth';
import { createFirestoreDocument } from '@/lib/firestoreRest';
import { stripUndefinedDeep } from '@/lib/firestoreSanitize';
import {
  collectionForEntityType,
  normalizeCsvRow,
  toFirestoreDoc,
} from '@/lib/seedMarketing/normalizeMarketingSeed';
import { parseCsv, rowsToObjects } from '@/lib/seedMarketing/parseCsv';

function extractBearerToken(req: Request): string | null {
  const match = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export async function POST(req: Request) {
  try {
    const authResult = await requireAdminRequest(req);
    if (!authResult.ok) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const idToken = extractBearerToken(req);
    if (!idToken) {
      return NextResponse.json({ error: 'Missing bearer token' }, { status: 401 });
    }

    const body = await req.json();
    const inputPath = String(body?.inputPath || '').trim();
    const year = Number(body?.year ?? 2026);
    const months = Array.isArray(body?.months)
      ? body.months.map((m: unknown) => Number(m)).filter((m: number) => m >= 1 && m <= 12)
      : [1, 2, 3, 4];

    if (!inputPath) {
      return NextResponse.json({ error: 'inputPath is required' }, { status: 400 });
    }

    const resolved = path.isAbsolute(inputPath)
      ? inputPath
      : path.resolve(process.cwd(), inputPath);

    if (!fs.existsSync(resolved)) {
      return NextResponse.json({ error: `CSV not found: ${resolved}` }, { status: 404 });
    }

    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) {
      return NextResponse.json({ error: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID is not set' }, { status: 500 });
    }

    const raw = fs.readFileSync(resolved, 'utf8');
    const objects = rowsToObjects(parseCsv(raw));
    const normalized = objects
      .map((row) => normalizeCsvRow(row, { year, months }))
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const created: Array<{ collection: string; id: string; name: string; date: string }> = [];

    for (const row of normalized) {
      const collectionName = collectionForEntityType(row.entityType);
      const payload = stripUndefinedDeep(toFirestoreDoc(row)) as Record<string, unknown>;
      const ref = await createFirestoreDocument(projectId, collectionName, payload, idToken);
      created.push({
        collection: collectionName,
        id: ref.id,
        name: row.name,
        date: row.date,
      });
    }

    return NextResponse.json({
      ok: true,
      count: created.length,
      skipped: objects.length - normalized.length,
      created,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Seed failed';
    console.error('Marketing seed API error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
