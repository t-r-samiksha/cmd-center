import {
  onSnapshot,
  type DocumentReference,
  type DocumentData,
  type FirestoreError,
  type Query,
  type QuerySnapshot,
} from '@/lib/fs';

/** Avoid Firestore internal assertion races when listeners tear down during HMR/navigation. */
export function safeUnsubscribe(unsubscribe: () => void): void {
  const run = () => {
    try {
      unsubscribe();
    } catch (error) {
      console.warn('Firestore unsubscribe error (ignored):', error);
    }
  };

  if (typeof window !== 'undefined') {
    window.setTimeout(run, 0);
  } else {
    run();
  }
}

type DataListener<T> = (data: T) => void;
type ErrorListener = (error: FirestoreError) => void;

interface SharedQueryEntry<T> {
  data: T[] | null;
  dataListeners: Set<DataListener<T[]>>;
  errorListeners: Set<ErrorListener>;
  unsubscribe: () => void;
}

interface SharedDocEntry<T> {
  data: T | null;
  dataListeners: Set<DataListener<T>>;
  errorListeners: Set<ErrorListener>;
  unsubscribe: () => void;
}

const sharedQueries = new Map<string, SharedQueryEntry<unknown>>();
const sharedDocs = new Map<string, SharedDocEntry<unknown>>();

export function subscribeToSharedQuery<T>(
  key: string,
  createQuery: () => Query,
  onData: DataListener<T[]>,
  onError?: ErrorListener
): () => void {
  let entry = sharedQueries.get(key) as SharedQueryEntry<T> | undefined;

  if (!entry) {
    const dataListeners = new Set<DataListener<T[]>>();
    const errorListeners = new Set<ErrorListener>();
    let alive = true;

    const queryRef = createQuery();
    const unsubscribe = onSnapshot(
      queryRef,
      (snapshot: QuerySnapshot) => {
        if (!alive) return;
        const items = snapshot.docs.map((docSnap: any) => ({
          id: docSnap.id,
          ...docSnap.data(),
        })) as T[];
        const current = sharedQueries.get(key) as SharedQueryEntry<T> | undefined;
        if (!current) return;
        current.data = items;
        current.dataListeners.forEach((listener) => listener(items));
      },
      (error: any) => {
        if (!alive) return;
        const current = sharedQueries.get(key) as SharedQueryEntry<T> | undefined;
        current?.errorListeners.forEach((listener) => listener(error));
      }
    );

    entry = {
      data: null,
      dataListeners,
      errorListeners,
      unsubscribe: () => {
        alive = false;
        safeUnsubscribe(unsubscribe);
      },
    };
    sharedQueries.set(key, entry as SharedQueryEntry<unknown>);
  }

  entry.dataListeners.add(onData);
  if (onError) entry.errorListeners.add(onError);
  if (entry.data !== null) onData(entry.data);

  return () => {
    entry!.dataListeners.delete(onData);
    if (onError) entry!.errorListeners.delete(onError);
    if (entry!.dataListeners.size === 0) {
      entry!.unsubscribe();
      sharedQueries.delete(key);
    }
  };
}

export function subscribeToSharedDoc<T>(
  key: string,
  createRef: () => DocumentReference,
  onData: DataListener<T>,
  onError?: ErrorListener
): () => void {
  let entry = sharedDocs.get(key) as SharedDocEntry<T> | undefined;

  if (!entry) {
    const dataListeners = new Set<DataListener<T>>();
    const errorListeners = new Set<ErrorListener>();
    let alive = true;

    const docRef = createRef();
    const unsubscribe = onSnapshot(
      docRef,
      (snapshot: any) => {
        if (!alive) return;
        const data = (
          snapshot.exists()
            ? { id: snapshot.id, ...snapshot.data() }
            : null
        ) as T;
        const current = sharedDocs.get(key) as SharedDocEntry<T> | undefined;
        if (!current) return;
        current.data = data;
        current.dataListeners.forEach((listener) => listener(data));
      },
      (error: any) => {
        if (!alive) return;
        const current = sharedDocs.get(key) as SharedDocEntry<T> | undefined;
        current?.errorListeners.forEach((listener) => listener(error));
      }
    );

    entry = {
      data: null,
      dataListeners,
      errorListeners,
      unsubscribe: () => {
        alive = false;
        safeUnsubscribe(unsubscribe);
      },
    };
    sharedDocs.set(key, entry as SharedDocEntry<unknown>);
  }

  entry.dataListeners.add(onData);
  if (onError) entry.errorListeners.add(onError);
  if (entry.data !== null) onData(entry.data);

  return () => {
    entry!.dataListeners.delete(onData);
    if (onError) entry!.errorListeners.delete(onError);
    if (entry!.dataListeners.size === 0) {
      entry!.unsubscribe();
      sharedDocs.delete(key);
    }
  };
}

/** @deprecated Prefer subscribeToSharedQuery with a stable key to avoid duplicate listeners. */
export function subscribeToQuery<T>(
  queryRef: Query,
  onData: (items: T[]) => void,
  onError?: (error: FirestoreError) => void
): () => void {
  let alive = true;

  const unsubscribe = onSnapshot(
    queryRef,
    (snapshot: QuerySnapshot) => {
      if (!alive) return;
      const items = snapshot.docs.map((docSnap: any) => ({
        id: docSnap.id,
        ...docSnap.data(),
      })) as T[];
      onData(items);
    },
    (error: any) => {
      if (!alive) return;
      onError?.(error);
    }
  );

  return () => {
    alive = false;
    safeUnsubscribe(unsubscribe);
  };
}

export const FIRESTORE_SHARED_KEYS = {
  events: 'collection/events/orderBy-date-asc',
  programs: 'collection/programs/orderBy-createdAt-desc',
  campaigns: 'collection/campaigns/orderBy-createdAt-desc',
  sales: 'collection/sales/orderBy-createdAt-desc',
  whitelist: 'collection/whitelist',
  users: 'collection/users',
  initiativeFormConfig: 'doc/settings/initiative_form_config',
} as const;
