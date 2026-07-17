'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, query, where, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { stripUndefinedDeep } from '@/lib/firestoreSanitize';
import {
  collectionForEntityType,
  normalizeCsvRow,
  toFirestoreDoc,
  type NormalizedMarketingRow,
} from '@/lib/seedMarketing/normalizeMarketingSeed';
import { parseCsv, rowsToObjects } from '@/lib/seedMarketing/parseCsv';

const DEFAULT_YEAR = 2026;
const UPDATE_MONTHS = [5, 6];

export default function SeedMarketingPage() {
  const router = useRouter();
  const { user, role, loading: authLoading } = useAuth();
  const [status, setStatus] = useState<string>('Ready');
  const [log, setLog] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [preview, setPreview] = useState<NormalizedMarketingRow[]>([]);

  const appendLog = (line: string) => setLog((prev) => [...prev, line]);

  const loadCsvText = async (file?: File) => {
    if (file) return file.text();
    const res = await fetch('/marketing-seed.csv');
    if (!res.ok) throw new Error('Could not load /marketing-seed.csv');
    return res.text();
  };

  const parseRows = (csvText: string, months: number[]) => {
    const objects = rowsToObjects(parseCsv(csvText));
    return objects
      .map((row) => normalizeCsvRow(row, { year: DEFAULT_YEAR, months }))
      .filter((row): row is NormalizedMarketingRow => row !== null);
  };

  const handlePreview = async (months: number[], file?: File) => {
    try {
      setStatus('Parsing CSV…');
      const rows = parseRows(await loadCsvText(file), months);
      setPreview(rows);
      setStatus(`Preview: ${rows.length} rows (Months ${months.join(',')} ${DEFAULT_YEAR})`);
      appendLog(`Preview loaded: ${rows.length} initiatives`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Preview failed');
    }
  };

  const handleUpdateFields = async (file?: File) => {
    if (!user) {
      alert('Please sign in first.');
      return;
    }
    if (role !== 'admin') {
      alert('Admin access required.');
      return;
    }

    setRunning(true);
    setLog([]);
    try {
      const rows = parseRows(await loadCsvText(file), UPDATE_MONTHS);
      setPreview(rows);
      appendLog(`Updating funding/audience for ${rows.length} documents (May–Jun)…`);

      let updated = 0;
      let missed = 0;

      for (const row of rows) {
        const collectionName = collectionForEntityType(row.entityType);
        let snap: any = null;

        // 1. Try matching by lumaEventId first if available
        if (row.lumaEventId) {
          const qLuma = query(
            collection(db, collectionName),
            where('lumaEventId', '==', row.lumaEventId)
          );
          snap = await getDocs(qLuma);
        }

        // 2. Fallback to name + date match
        if (!snap || snap.empty) {
          const qNameDate = query(
            collection(db, collectionName),
            where('name', '==', row.name),
            where('date', '==', row.date)
          );
          snap = await getDocs(qNameDate);
        }

        if (snap.empty) {
          appendLog(`✗ Not found: ${row.date} | ${row.name}${row.lumaEventId ? ` (luma: ${row.lumaEventId})` : ''}`);
          missed++;
          continue;
        }

        const updates: any = {};
        if (row.funding) updates.funding = row.funding;
        if (row.audience) updates.audience = row.audience;

        if (Object.keys(updates).length === 0) {
          appendLog(`- No updates for: ${row.name}`);
          continue;
        }

        for (const d of snap.docs) {
          await updateDoc(d.ref, updates);
        }

        updated++;
        appendLog(`✓ Updated ${collectionName}/${snap.docs[0].id} — ${row.name} (funding: ${row.funding}, audience: ${row.audience})`);
        setStatus(`Updated ${updated}/${rows.length}…`);
      }

      setStatus(`Done — updated ${updated} documents, missed ${missed}.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update failed';
      setStatus(message);
      appendLog(`Error: ${message}`);
    } finally {
      setRunning(false);
    }
  };

  const handleSeedSpecific = async () => {
    if (!user) {
      alert('Please sign in first.');
      return;
    }
    if (role !== 'admin') {
      alert('Admin access required.');
      return;
    }

    setRunning(true);
    setLog([]);
    try {
      const missedNames = [
        "India's First AI Agent Builders Award 2026",
        "The Black-Box Protocol: Stage 01 – System Escalation",
        "Google Agent Labs: Building Multi-Agent Systems with ADK"
      ];
      
      const allCsvRows = parseRows(await loadCsvText(), [5, 6]);
      const rowsToSeed = allCsvRows.filter(r => missedNames.includes(r.name));

      if (rowsToSeed.length === 0) {
        appendLog("No matching rows found in CSV for those 3 names.");
        setStatus("Target rows not found in CSV.");
        setRunning(false);
        return;
      }

      appendLog(`Seeding ${rowsToSeed.length} missed documents as completed…`);

      let created = 0;
      for (const row of rowsToSeed) {
        const collectionName = collectionForEntityType(row.entityType);
        const payload = stripUndefinedDeep(toFirestoreDoc(row));
        const ref = await addDoc(collection(db, collectionName), payload);
        created++;
        appendLog(`✓ ${collectionName}/${ref.id} — ${row.date} | ${row.name}`);
        setStatus(`Seeded ${created}/${rowsToSeed.length}…`);
      }

      setStatus(`Done — created ${created} missed documents.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Seed failed';
      setStatus(message);
      appendLog(`Error: ${message}`);
    } finally {
      setRunning(false);
    }
  };

  if (authLoading) {
    return <main style={{ padding: 32 }}>Loading…</main>;
  }

  if (!user || role !== 'admin') {
    return (
      <main style={{ padding: 32, maxWidth: 560 }}>
        <h1>Update Marketing Data</h1>
        <p>Admin sign-in required. Uses your Firebase session — no service account needed.</p>
        <button type="button" onClick={() => router.push('/')}>
          Go home
        </button>
      </main>
    );
  }

  return (
    <main style={{ padding: 32, maxWidth: 1000, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ marginBottom: 8 }}>Marketing Data Management</h1>
      <p style={{ color: '#555', marginBottom: 24 }}>
        Update existing Firestore data using your logged-in admin session.
      </p>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, marginBottom: 12 }}>May–Jun: Update Funding &amp; Audience</h2>
        <p style={{ fontSize: 14, color: '#666', marginBottom: 16 }}>
          Matches existing documents by <b>name</b> and <b>date</b>. 
          Only updates <code>funding</code> and <code>audience</code> fields.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" disabled={running} onClick={() => void handlePreview(UPDATE_MONTHS)} style={btnStyle}>
            Preview May-Jun
          </button>
          <button type="button" disabled={running} onClick={() => void handleUpdateFields()} style={{ ...btnStyle, background: '#10b981', color: '#fff' }}>
            Update May-Jun (Default CSV)
          </button>
          <label style={{ ...btnStyle, cursor: running ? 'not-allowed' : 'pointer', display: 'inline-block' }}>
            Upload &amp; Update CSV
            <input
              type="file"
              accept=".csv"
              disabled={running}
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUpdateFields(file);
              }}
            />
          </label>
        </div>
      </section>

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 18, marginBottom: 12 }}>Special Case: Seed 3 Missed Events</h2>
        <p style={{ fontSize: 14, color: '#666', marginBottom: 16 }}>
          Seeds the 3 events that were missing from Firestore as completed: 
          <i>AI Agent Builders Award, Black-Box Protocol, Google Agent Labs.</i>
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" disabled={running} onClick={() => void handleSeedSpecific()} style={{ ...btnStyle, background: '#f59e0b', color: '#fff' }}>
            Seed these 3 only
          </button>
        </div>
      </section>

      <hr style={{ border: 'none', borderTop: '1px solid #eee', margin: '32px 0' }} />

      <p style={{ fontWeight: 600 }}>Status: {status}</p>

      {preview.length > 0 && (
        <div style={{ margin: '16px 0', padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Previewing {preview.length} rows:</p>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20, fontSize: 12, color: '#475569' }}>
            {preview.slice(0, 5).map((r, i) => (
              <li key={i}>{r.date} | {r.name} ({r.entityType})</li>
            ))}
            {preview.length > 5 && <li>...and {preview.length - 5} more</li>}
          </ul>
        </div>
      )}

      {log.length > 0 && (
        <pre
          style={{
            marginTop: 16,
            padding: 16,
            background: '#0f172a',
            color: '#e2e8f0',
            borderRadius: 8,
            fontSize: 12,
            overflow: 'auto',
            maxHeight: 420,
          }}
        >
          {log.join('\n')}
        </pre>
      )}
    </main>
  );
}

const btnStyle: React.CSSProperties = {
  padding: '10px 16px',
  borderRadius: 8,
  border: '1px solid #ddd',
  background: '#fff',
  fontWeight: 600,
  fontSize: 14,
};
