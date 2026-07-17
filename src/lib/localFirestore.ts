import { buildSeedDb, type LocalDbShape } from '@/lib/mockSeed';
import { LOCAL_DB_KEY, LOCAL_DB_SEEDED_KEY } from '@/lib/mockMode';

type Listener = () => void;

const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((l) => {
    try {
      l();
    } catch (e) {
      console.warn('localFirestore listener error', e);
    }
  });
}

function readDb(): LocalDbShape {
  if (typeof window === 'undefined') {
    return buildSeedDb();
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) return buildSeedDb();
    return JSON.parse(raw) as LocalDbShape;
  } catch {
    return buildSeedDb();
  }
}

function writeDb(db: LocalDbShape) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  notify();
}

export function ensureLocalDbSeeded(): LocalDbShape {
  if (typeof window === 'undefined') return buildSeedDb();
  const seeded = window.localStorage.getItem(LOCAL_DB_SEEDED_KEY);
  const existing = window.localStorage.getItem(LOCAL_DB_KEY);
  if (seeded && existing) return readDb();
  const db = buildSeedDb();
  window.localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  window.localStorage.setItem(LOCAL_DB_SEEDED_KEY, '1');
  notify();
  return db;
}

export function resetLocalDb() {
  if (typeof window === 'undefined') return;
  const db = buildSeedDb();
  window.localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  window.localStorage.setItem(LOCAL_DB_SEEDED_KEY, '1');
  notify();
}

function getCollectionMap(db: LocalDbShape, name: string): Record<string, Record<string, unknown>> {
  if (!db.collections[name]) db.collections[name] = {};
  return db.collections[name];
}

export type MockDb = { __mock: true };

export const mockDb: MockDb = { __mock: true };

type ColRef = { __type: 'collection'; path: string };
type DocRef = { __type: 'doc'; path: string; id: string; parent: string };
type QueryRef = {
  __type: 'query';
  path: string;
  orderByField?: string;
  orderDirection?: 'asc' | 'desc';
};

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function collection(_db: unknown, ...pathSegments: string[]): ColRef {
  if (pathSegments.length === 0) throw new Error('collection() requires a path');
  // Allow either collection(db, 'col') or collection(db, 'a', 'b', 'c') for subcollections
  if (
    pathSegments.length === 1 &&
    typeof pathSegments[0] === 'object' &&
    pathSegments[0] !== null
  ) {
    // unreachable — kept for typing safety
  }
  return { __type: 'collection', path: pathSegments.join('/') };
}

export function doc(dbOrParent: unknown, ...pathSegments: string[]): DocRef {
  // doc(collectionRef, id)
  if (
    dbOrParent &&
    typeof dbOrParent === 'object' &&
    (dbOrParent as ColRef).__type === 'collection' &&
    pathSegments.length === 1
  ) {
    const parent = dbOrParent as ColRef;
    const id = pathSegments[0];
    return { __type: 'doc', path: `${parent.path}/${id}`, id, parent: parent.path };
  }

  // doc(db, 'col', 'id') or doc(db, 'a', 'b', 'c', 'd')
  if (pathSegments.length < 2) {
    throw new Error('doc() requires a collection path and document id');
  }
  const id = pathSegments[pathSegments.length - 1];
  const parent = pathSegments.slice(0, -1).join('/');
  return { __type: 'doc', path: `${parent}/${id}`, id, parent };
}

export function orderBy(field: string, direction: 'asc' | 'desc' = 'asc') {
  return { __type: 'orderBy' as const, field, direction };
}

export function query(colRef: ColRef, ...constraints: { __type: string; field?: string; direction?: 'asc' | 'desc' }[]): QueryRef {
  const order = constraints.find((c) => c.__type === 'orderBy');
  return {
    __type: 'query',
    path: colRef.path,
    orderByField: order?.field,
    orderDirection: order?.direction || 'asc',
  };
}

export function serverTimestamp() {
  return new Date().toISOString();
}

function snapDoc(id: string, data: Record<string, unknown> | undefined) {
  return {
    id,
    exists: () => Boolean(data),
    data: () => (data ? { ...data } : undefined),
  };
}

export async function getDoc(ref: DocRef) {
  ensureLocalDbSeeded();
  const db = readDb();
  const col = getCollectionMap(db, ref.parent);
  return snapDoc(ref.id, col[ref.id]);
}

export async function getDocs(queryOrCol: QueryRef | ColRef) {
  ensureLocalDbSeeded();
  const db = readDb();
  const path = queryOrCol.path;
  const col = getCollectionMap(db, path);
  let items = Object.entries(col).map(([id, data]) => snapDoc(id, data));

  if ('orderByField' in queryOrCol && queryOrCol.orderByField) {
    const field = queryOrCol.orderByField;
    const dir = queryOrCol.orderDirection === 'desc' ? -1 : 1;
    items = items.sort((a, b) => {
      const av = String(a.data()?.[field] ?? '');
      const bv = String(b.data()?.[field] ?? '');
      return av < bv ? -1 * dir : av > bv ? 1 * dir : 0;
    });
  }

  return {
    docs: items,
    empty: items.length === 0,
    size: items.length,
    forEach: (cb: (d: ReturnType<typeof snapDoc>) => void) => items.forEach(cb),
  };
}

export async function setDoc(ref: DocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) {
  ensureLocalDbSeeded();
  const db = readDb();
  const col = getCollectionMap(db, ref.parent);
  const prev = col[ref.id] || {};
  col[ref.id] = opts?.merge ? { ...prev, ...stripUndefined(data) } : stripUndefined(data);
  writeDb(db);
}

export async function updateDoc(ref: DocRef, data: Record<string, unknown>) {
  ensureLocalDbSeeded();
  const db = readDb();
  const col = getCollectionMap(db, ref.parent);
  if (!col[ref.id]) col[ref.id] = {};
  col[ref.id] = { ...col[ref.id], ...stripUndefined(data) };
  writeDb(db);
}

export async function addDoc(colRef: ColRef, data: Record<string, unknown>) {
  ensureLocalDbSeeded();
  const id = newId();
  const db = readDb();
  const col = getCollectionMap(db, colRef.path);
  col[id] = stripUndefined(data);
  writeDb(db);
  return { id };
}

export async function deleteDoc(ref: DocRef) {
  ensureLocalDbSeeded();
  const db = readDb();
  const col = getCollectionMap(db, ref.parent);
  delete col[ref.id];
  writeDb(db);
}

export function onSnapshot(
  ref: DocRef | QueryRef | ColRef,
  onNext: (snap: unknown) => void,
  onError?: (err: Error) => void
): () => void {
  const emit = () => {
    try {
      ensureLocalDbSeeded();
      if ((ref as DocRef).__type === 'doc') {
        const docRef = ref as DocRef;
        getDoc(docRef).then(onNext).catch((e) => onError?.(e));
        return;
      }
      const q = ref as QueryRef | ColRef;
      getDocs(q as QueryRef).then(onNext).catch((e) => onError?.(e));
    } catch (e) {
      onError?.(e as Error);
    }
  };

  emit();
  const listener = () => emit();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out as T;
}

/** No-op stubs for unused Firebase helpers referenced occasionally. */
export function where() {
  return { __type: 'where' };
}

export function limit() {
  return { __type: 'limit' };
}

export function writeBatch() {
  const ops: (() => Promise<void>)[] = [];
  return {
    set(ref: DocRef, data: Record<string, unknown>) {
      ops.push(() => setDoc(ref, data));
    },
    update(ref: DocRef, data: Record<string, unknown>) {
      ops.push(() => updateDoc(ref, data));
    },
    delete(ref: DocRef) {
      ops.push(() => deleteDoc(ref));
    },
    async commit() {
      for (const op of ops) await op();
    },
  };
}

export type DocumentData = Record<string, unknown>;
export type FirestoreError = Error;
export type DocumentReference = DocRef;
export type Query = QueryRef;
export type QuerySnapshot = Awaited<ReturnType<typeof getDocs>>;
