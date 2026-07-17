/**
 * Seed marketing initiatives (events, platform events, campaigns) from CSV.
 *
 * Seeded docs use phase=completed, status=completed, and all template tasks=Done.
 *
 * Setup (one time):
 *   npm install --save-dev firebase-admin tsx
 *   export FIREBASE_SERVICE_ACCOUNT_PATH=/path/to/serviceAccount.json
 *   # or: export FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
 *
 * Dry run (default — no Firestore writes):
 *   npx tsx scripts/seed-marketing.ts \
 *     --input "../marketing-seed - marketing-seed.csv.csv" \
 *     --year 2026 --months 1,2,3,4
 *
 * Write cleaned CSV only:
 *   npx tsx scripts/seed-marketing.ts --input "..." --write-cleaned data/marketing-seed-cleaned.csv
 *
 * Actually seed Firestore:
 *   npx tsx scripts/seed-marketing.ts --input "..." --execute
 */

import fs from 'node:fs';
import path from 'node:path';
import * as firebaseAdmin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import {
  CSV_HEADERS,
  collectionForEntityType,
  normalizeCsvRow,
  normalizedRowToCsvRecord,
  toFirestoreDoc,
} from '../src/lib/seedMarketing/normalizeMarketingSeed';
import { objectsToCsv, parseCsv, rowsToObjects } from '../src/lib/seedMarketing/parseCsv';

interface CliOptions {
  inputPath: string;
  cleanedPath: string | null;
  year: number;
  months: number[];
  execute: boolean;
  apiUrl: string | null;
  idToken: string | null;
}

function parseArgs(argv: string[]): CliOptions {
  const get = (flag: string) => {
    const idx = argv.indexOf(flag);
    return idx >= 0 ? argv[idx + 1] : undefined;
  };
  const has = (flag: string) => argv.includes(flag);

  const inputPath = get('--input');
  if (!inputPath) {
    console.error('Missing --input <path-to-csv>');
    process.exit(1);
  }

  const monthsRaw = get('--months') ?? '1,2,3,4';
  const months = monthsRaw.split(',').map((m) => Number(m.trim())).filter((n) => n >= 1 && n <= 12);

  return {
    inputPath: path.resolve(process.cwd(), inputPath),
    cleanedPath: get('--write-cleaned') ? path.resolve(process.cwd(), get('--write-cleaned')!) : null,
    year: Number(get('--year') ?? '2026'),
    months,
    execute: has('--execute'),
    apiUrl: get('--api-url') || null,
    idToken: get('--token') || process.env.FIREBASE_ID_TOKEN || null,
  };
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)).filter((item) => item !== undefined) as T;
  }
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val === undefined) continue;
    result[key] = stripUndefinedDeep(val);
  }
  return result as T;
}

function loadDotEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

function initFirebaseAdmin() {
  loadDotEnv();

  if (firebaseAdmin.getApps().length > 0) {
    return firebaseAdmin;
  }

  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const jsonEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const pathEnv = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  const localDefault = path.join(process.cwd(), 'service-account.json');

  const initOpts = projectId ? { projectId } : {};

  if (jsonEnv) {
    firebaseAdmin.initializeApp({
      ...initOpts,
      credential: firebaseAdmin.cert(JSON.parse(jsonEnv)),
    });
  } else if (pathEnv && fs.existsSync(path.resolve(pathEnv))) {
    const serviceAccount = JSON.parse(fs.readFileSync(path.resolve(pathEnv), 'utf8'));
    firebaseAdmin.initializeApp({
      ...initOpts,
      credential: firebaseAdmin.cert(serviceAccount),
    });
  } else if (fs.existsSync(localDefault)) {
    const serviceAccount = JSON.parse(fs.readFileSync(localDefault, 'utf8'));
    firebaseAdmin.initializeApp({
      ...initOpts,
      credential: firebaseAdmin.cert(serviceAccount),
    });
  } else {
    throw new Error(
      'No Firebase credentials found. Either:\n' +
        '  1) Place service-account.json in hidevs-crm-next/ and retry --execute\n' +
        '  2) Or use API mode: npm run dev, then run with --api-url http://localhost:3000/api/seed/marketing --token <admin-id-token> --execute'
    );
  }

  return firebaseAdmin;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(opts.inputPath)) {
    console.error(`Input file not found: ${opts.inputPath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(opts.inputPath, 'utf8');
  const objects = rowsToObjects(parseCsv(raw));

  const normalized = objects
    .map((row) => normalizeCsvRow(row, { year: opts.year, months: opts.months }))
    .filter((row): row is NonNullable<typeof row> => row !== null);

  const skipped = objects.length - normalized.length;

  console.log('\n=== Marketing seed preview ===');
  console.log(`Input:   ${opts.inputPath}`);
  console.log(`Filter:  year=${opts.year}, months=${opts.months.join(',')} (Jan–Apr when 1,2,3,4)`);
  console.log(`Parsed:  ${objects.length} data rows`);
  console.log(`Skipped: ${skipped} (wrong month/year, empty, or bad entity_type)`);
  console.log(`To seed: ${normalized.length} rows\n`);

  const byType = { event: 0, program: 0, campaign: 0 };
  for (const row of normalized) byType[row.entityType]++;

  console.log('By type:');
  console.log(`  events:    ${byType.event}`);
  console.log(`  programs:  ${byType.program}`);
  console.log(`  campaigns: ${byType.campaign}\n`);

  console.log('Rows that would be seeded:');
  for (const row of normalized) {
    console.log(
      `  [${row.entityType}] ${row.date} | ${row.name}` +
        (row.lumaEventId ? ` | luma=${row.lumaEventId}` : '') +
        (row.collaborations ? ` | partners=${row.collaborations}` : '') +
        (row.funding ? ` | funding=${row.funding}` : '')
    );
  }

  if (opts.cleanedPath) {
    const cleanedRecords = normalized.map(normalizedRowToCsvRecord);
    fs.mkdirSync(path.dirname(opts.cleanedPath), { recursive: true });
    fs.writeFileSync(
      opts.cleanedPath,
      objectsToCsv([...CSV_HEADERS], cleanedRecords),
      'utf8'
    );
    console.log(`\nWrote cleaned CSV: ${opts.cleanedPath}`);
  }

  if (!opts.execute) {
    console.log('\nDry run only — no Firestore writes.');
    console.log('Re-run with --execute to seed after you approve.\n');
    return;
  }

  if (opts.apiUrl) {
    if (!opts.idToken) {
      console.error(
        'API mode requires --token <firebase-id-token> or FIREBASE_ID_TOKEN env var.\n' +
          'Get token in browser console while logged in as admin:\n' +
          '  await firebase.auth().currentUser.getIdToken()'
      );
      process.exit(1);
    }

    const res = await fetch(opts.apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputPath: opts.inputPath,
        year: opts.year,
        months: opts.months,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      console.error('Seed API failed:', data.error || res.statusText);
      process.exit(1);
    }

    console.log(`\nDone via API. Created ${data.count} documents.`);
    for (const row of data.created || []) {
      console.log(`  ✓ ${row.collection}/${row.id} — ${row.date} | ${row.name}`);
    }
    console.log('');
    return;
  }

  initFirebaseAdmin();
  const db = getFirestore();

  let created = 0;
  for (const row of normalized) {
    const collectionName = collectionForEntityType(row.entityType);
    const payload = stripUndefinedDeep(toFirestoreDoc(row));
    const ref = await db.collection(collectionName).add(payload);
    created++;
    console.log(`  ✓ ${collectionName}/${ref.id} — ${row.name}`);
  }

  console.log(`\nDone. Created ${created} documents.\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
