/** Tiny IndexedDB wrapper: this device's working copy. When signed in, cloud.ts also syncs it to Supabase. */

import { DEMO } from "./demo";

// The demo has a database of its own, so it can't reach anyone's records.
const DB_NAME = DEMO ? "tally-demo" : "tally";
// 2: adds "incomes". 3: adds "outbox" (changes waiting to sync). 4: adds "recurringIncomes". 5: adds "transfers". 6: adds "ledger" and "loans".
// New stores are created on upgrade; existing data is untouched.
const DB_VERSION = 6;
export const STORES = ["expenses", "chips", "budgets", "bills", "accounts", "goals", "incomes", "recurringIncomes", "transfers", "ledger", "loans", "kv", "outbox"] as const;
export type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: name === "kv" || name === "outbox" ? "key" : name === "budgets" ? "category" : "id" });
        }
      }
    };
    // A Tally tab still open on the previous version holds the database until it's closed.
    req.onblocked = () => window.dispatchEvent(new Event("tally:db-blocked"));
    req.onsuccess = () => {
      // A newer release needs to upgrade the database: let it, and reload this tab onto the new code.
      req.result.onversionchange = () => { req.result.close(); location.reload(); };
      // The browser dropped the connection (Safari does, after a while in the background): the next use opens a new one.
      req.result.onclose = () => { if (dbPromise === opening) dbPromise = null; };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
  dbPromise = opening;
  // A failure isn't kept, so trying again really does.
  opening.catch(() => { if (dbPromise === opening) dbPromise = null; });
  return opening;
}

/** Starts a transaction, on a new connection if this one turns out to be closed. */
async function begin(stores: StoreName[], mode: IDBTransactionMode): Promise<IDBTransaction> {
  const opening = open();
  const database = await opening;
  try {
    return database.transaction(stores, mode);
  } catch (e) {
    if ((e as DOMException)?.name !== "InvalidStateError") throw e;
    if (dbPromise === opening) dbPromise = null;
    return (await open()).transaction(stores, mode);
  }
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return begin([store], mode).then(
    (t) =>
      new Promise<T | undefined>((resolve, reject) => {
        const req = run(t.objectStore(store));
        t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

async function atomic(stores: StoreName[], run: (t: IDBTransaction) => void): Promise<void> {
  const t = await begin([...new Set(stores)], "readwrite");
  await new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error("Couldn't save"));
    // A record the browser won't take throws here. Undo the ones before it too.
    try { run(t); } catch (e) { reject(e); t.abort(); }
  });
}

export type Write = { store: StoreName; put: unknown } | { store: StoreName; delete: string };

function queue(t: IDBTransaction, changes: unknown[]) {
  if (!changes.length) return;
  const owner = t.objectStore("kv").getKey("syncAccount");
  owner.onsuccess = () => {
    if (owner.result === undefined) return;
    const s = t.objectStore("outbox");
    for (const c of changes as { key: string; changedAt: number }[]) {
      const waiting = s.get(c.key);
      waiting.onsuccess = () => {
        // This copy includes the edit already waiting, so it can't count as older than it (see asOf in store.ts).
        const before = (waiting.result as { changedAt: number } | undefined)?.changedAt ?? 0;
        s.put(c.changedAt > before ? c : { ...c, changedAt: before + 1 });
      };
    }
  };
}

export const db = {
  get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return tx<T>(store, "readonly", (s) => s.get(key) as IDBRequest<T>);
  },
  all<T>(store: StoreName): Promise<T[]> {
    return tx<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>).then((r) => r ?? []);
  },
  put<T>(store: StoreName, value: T): Promise<unknown> {
    return tx(store, "readwrite", (s) => s.put(value));
  },
  delete(store: StoreName, key: string): Promise<unknown> {
    return tx(store, "readwrite", (s) => s.delete(key));
  },
  clear(store: StoreName): Promise<unknown> {
    return tx(store, "readwrite", (s) => s.clear());
  },
  async putMany<T>(store: StoreName, values: T[]): Promise<void> {
    await atomic([store], (t) => { for (const v of values) t.objectStore(store).put(v); });
  },
  /**
   * Saves records and queues them for upload in one transaction, so a saved change is never left out
   * of sync. `changes` are queued only on a device that belongs to an account (it has a "syncAccount"
   * row); before that, the first sign-in uploads everything.
   */
  save(writes: Write[], changes: unknown[]): Promise<void> {
    return atomic([...writes.map((w) => w.store), "kv", "outbox"], (t) => {
      for (const w of writes) {
        if ("put" in w) t.objectStore(w.store).put(w.put);
        else t.objectStore(w.store).delete(w.delete);
      }
      queue(t, changes);
    });
  },
  /** Adds the rows whose key isn't there yet; the ones that are stay as they are. */
  putMissing<T>(store: StoreName, rows: { key: string; value: T }[]): Promise<void> {
    return atomic([store], (t) => {
      const s = t.objectStore(store);
      for (const r of rows) {
        const found = s.getKey(r.key);
        found.onsuccess = () => { if (found.result === undefined) s.put(r.value); };
      }
    });
  },
  /** Clears `replace` stores, writes `rows` and queues `changes` in one transaction: if anything fails, nothing changes. */
  replaceAll(replace: StoreName[], rows: Partial<Record<StoreName, unknown[]>>, changes: unknown[] = []): Promise<void> {
    return atomic([...replace, ...(Object.keys(rows) as StoreName[]), "kv", "outbox"], (t) => {
      for (const name of replace) t.objectStore(name).clear();
      for (const [name, values] of Object.entries(rows) as [StoreName, unknown[]][]) {
        const s = t.objectStore(name);
        values.forEach((v) => s.put(v));
      }
      if (changes.length) queue(t, changes);
    });
  },
};
