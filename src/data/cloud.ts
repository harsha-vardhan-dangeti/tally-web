import { useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { db, STORES } from "./db";
import { DEMO } from "./demo";
import { allRecords, forgetUnsaved, getState, load, onLocalChange, runDue, tellOtherTabs } from "./store";
import {
  firstSignInPlan, fromSyncData, isRefusal, missedChanges, nextCursor, pullFrom, retryDelay, rowsToApply, STORE_OF,
  type Change, type RemoteRow,
} from "./syncCore";

/**
 * Optional Google sign-in and sync through Supabase. Signed out, Tally works exactly as before:
 * data stays in this browser. Signed in, every change also goes to the person's rows in Supabase
 * (row-level security: nobody else can read them) and other devices pick it up.
 *
 * The device's own copy (IndexedDB) stays the working copy, so Tally keeps working offline;
 * edits wait in the "outbox" store and upload when there's a connection.
 */

const SUPABASE_URL: string | undefined = import.meta.env.NEXT_PUBLIC_SUPABASE_URL ?? import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY: string | undefined =
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY;

/** False in the demo, and when the build has no Supabase settings; sign-in is hidden and Tally stays local-only. */
export const cloudAvailable = !DEMO && Boolean(SUPABASE_URL && SUPABASE_KEY);

export interface CloudUser { id: string; email: string; name: string; avatar: string | null }
export interface CloudState {
  user: CloudUser | null;
  status: "signed-out" | "syncing" | "synced" | "offline" | "error";
  lastSyncedAt: number | null;
  /** Changes on this device not uploaded yet. */
  pending: number;
  message: string | null;
  /** Names of the changes the server refused. They stay queued until the person tries again. */
  refused: string[];
  /** This browser holds another account's data, so nothing syncs until the person decides. */
  otherAccount: boolean;
}

let cloud: CloudState = { user: null, status: "signed-out", lastSyncedAt: null, pending: 0, message: null, refused: [], otherAccount: false };
const listeners = new Set<() => void>();
const setCloud = (patch: Partial<CloudState>) => { cloud = { ...cloud, ...patch }; listeners.forEach((l) => l()); };
export function useCloud(): CloudState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => cloud);
}

// ---------- client ----------

let client: SupabaseClient | null = null;

/** supabase-js loads only for people who sign in, so local-only use stays as light as before. */
async function getClient(): Promise<SupabaseClient> {
  if (client) return client;
  const { createClient } = await import("@supabase/supabase-js");
  client = createClient(SUPABASE_URL!, SUPABASE_KEY!, {
    // PKCE: Google sends back a one-time code, which is exchanged below. Nothing sensitive in the URL fragment.
    auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
  });
  return client;
}

/**
 * Finishes the Google redirect before the app renders: exchanges ?code= for a session and removes
 * the sign-in parameters from the address bar. Call once at startup.
 */
export async function completeSignInRedirect(): Promise<void> {
  if (!cloudAvailable) return;
  const url = new URL(location.href);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (!code && !error) return;
  for (const p of ["code", "state", "error", "error_code", "error_description"]) url.searchParams.delete(p);
  history.replaceState(null, "", url.pathname + url.search + url.hash);
  if (error) {
    setCloud({ status: "error", message: `Google sign-in didn't finish: ${error}` });
    return;
  }
  try {
    const c = await getClient();
    const { error: exchangeError } = await c.auth.exchangeCodeForSession(code!);
    if (exchangeError) throw exchangeError;
  } catch (e) {
    setCloud({ status: "error", message: `Couldn't finish signing in: ${(e as Error).message}. Try again.` });
  }
}

export async function signInWithGoogle(): Promise<void> {
  const c = await getClient();
  const { error } = await c.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${location.origin}${location.pathname}`, queryParams: { prompt: "select_account" } },
  });
  if (error) setCloud({ status: "error", message: `Couldn't open Google sign-in: ${error.message}` });
}

// ---------- the queue ----------

const toRow = (c: Change) => ({ kind: c.kind, record_id: c.record_id, data: c.data, deleted: c.deleted, changed_at: new Date(c.changedAt).toISOString() });

async function refreshPending(): Promise<number> {
  const outbox = await db.all<Change>("outbox");
  setCloud({ pending: outbox.length, refused: outbox.filter((c) => c.refused).map(nameOf) });
  return outbox.length;
}

/** What to call a queued record on screen. */
function nameOf(c: Change): string {
  const d = (c.data ?? {}) as Record<string, unknown>;
  const name = [d.merchant, d.note, d.name, d.title, d.person, d.source].find((x) => typeof x === "string" && x.trim());
  return (name as string | undefined) ?? (c.kind === "settings" ? "Settings" : c.kind.replace("_", " "));
}

/** An upload or download that didn't work, though the records themselves are fine. */
class SyncFault extends Error {
  constructor(readonly offline: boolean, message: string) { super(message); }
}

async function push(c: SupabaseClient) {
  const queue = (await db.all<Change>("outbox")).filter((x) => !x.refused);
  for (let i = 0; i < queue.length; i += 200) await send(c, queue.slice(i, i + 200));
}

/** Uploads a batch. If the server refuses something in it, splits it until that record is alone and sets it aside. */
async function send(c: SupabaseClient, batch: Change[]): Promise<void> {
  const { error, status } = await c.rpc("sync_push", { changes: batch.map(toRow) });
  if (error && !isRefusal(error, status)) throw new SyncFault(status === 0, error.message);
  if (error && batch.length > 1) {
    const half = batch.length >> 1;
    await send(c, batch.slice(0, half));
    await send(c, batch.slice(half));
    return;
  }
  for (const sent of batch) {
    const current = await db.get<Change>("outbox", sent.key);
    // Edited again while uploading: the newer edit stays queued.
    if (!current || current.changedAt !== sent.changedAt) continue;
    if (error) await db.put("outbox", { ...current, refused: error.message });
    else await db.delete("outbox", sent.key);
  }
}

// ---------- sync ----------

/** Which account this browser's data belongs to. While it's there, every change is queued (see db.save). */
interface SyncAccount {
  key: "syncAccount";
  userId: string;
  cursor: string | null;
  /** The first download and upload finished. Absent on rows from before this was recorded, which had. */
  joined?: boolean;
  /** This device has been compared with the whole account, to find what older versions never uploaded. */
  compared?: boolean;
}
const myAccount = () => db.get<SyncAccount>("kv", "syncAccount");

const PAGE = 1000;

async function pull(c: SupabaseClient, cursor: string | null): Promise<RemoteRow[]> {
  const from = pullFrom(cursor);
  const rows: RemoteRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    let q = c.from("sync_records").select("kind, record_id, data, deleted, changed_at, synced_at")
      .order("synced_at").order("kind").order("record_id").range(offset, offset + PAGE - 1);
    if (from) q = q.gt("synced_at", from);
    const { data, error, status } = await q;
    if (error) throw new SyncFault(status === 0, error.message);
    rows.push(...(data as RemoteRow[]));
    if (data.length < PAGE) return rows;
  }
}

/** Writes downloaded rows into this device's copy, then reloads the app state. */
async function apply(rows: RemoteRow[]): Promise<number> {
  const pending = new Map((await db.all<Change>("outbox")).map((c) => [c.key, c.changedAt]));
  const todo = rowsToApply(rows, pending);
  if (!todo.length) return 0;
  const localSettings = (await db.get<{ value: Record<string, unknown> }>("kv", "settings"))?.value;
  for (const r of todo) {
    const store = STORE_OF[r.kind];
    // A record type added by a newer version of Tally: leave it for that version.
    if (!store) continue;
    if (r.deleted) {
      if (r.kind !== "settings") await db.delete(store, r.record_id);
    } else {
      await db.put(store, fromSyncData(r.kind, r.data, localSettings));
    }
  }
  tellOtherTabs();
  await load();
  return todo.length;
}

/** Queues what this device has and the account doesn't, and fills gaps here from the account. Returns how many it queued. */
async function compare(c: SupabaseClient, cursor: string | null): Promise<number> {
  const remote = await pull(c, null);
  const local = (await Promise.all(Object.values(STORE_OF).map(async (store) => (await db.all<unknown>(store)).map((value) => ({ store, value }))))).flat();
  const queued = new Set((await db.all<Change>("outbox")).map((x) => x.key));
  const { uploads, bringBack } = missedChanges(local, remote, { cursor, queued, now: Date.now() });
  await db.putMissing("outbox", uploads.map((value) => ({ key: value.key, value })));
  for (const r of bringBack) {
    const store = STORE_OF[r.kind];
    if (store) await db.putMissing(store, [{ key: r.record_id, value: fromSyncData(r.kind, r.data) }]);
  }
  if (bringBack.length) await load();
  return uploads.length;
}

let current: Promise<boolean> | null = null;
let next: Promise<boolean> | null = null;
let failures = 0;
let notBefore = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

let runAt = Infinity;

/**
 * Syncs after `delay`, or when already planned if that's sooner: a change saved while a sync is
 * finishing mustn't wait for the next routine one. Never sooner than the wait after a failure allows.
 */
function scheduleSync(delay = 0) {
  clearTimeout(timer);
  runAt = Math.max(Math.min(runAt, Date.now() + delay), notBefore);
  timer = setTimeout(() => {
    runAt = Infinity;
    if (document.visibilityState === "visible") void run();
  }, runAt - Date.now());
}

/** One sync at a time. Asking during one gets another straight after it, for changes it may have missed. */
function run(): Promise<boolean> {
  if (!current) return (current = sync().finally(() => { current = null; }));
  return (next ??= current.then(() => { next = null; return run(); }));
}

/** Syncs now because the person asked: also tries again the records the server refused. */
export async function syncNow(): Promise<boolean> {
  if (!cloud.user) return false;
  for (const c of await db.all<Change>("outbox")) {
    if (c.refused) await db.put("outbox", { ...c, refused: undefined });
  }
  return run();
}

/** Uploads this device's changes, then downloads everyone else's. Returns whether it got to the end. */
async function sync(): Promise<boolean> {
  setCloud({ status: "syncing", message: null });
  try {
    const c = await getClient();
    const { data } = await c.auth.getSession();
    if (!data.session) {
      // Signed out elsewhere, or the sign-in expired and can't be renewed without a connection.
      if (!storedUser()) { signedOut(); return false; }
      throw new SyncFault(true, "Can't renew the sign-in yet");
    }
    const userId = data.session.user.id;
    let account = await myAccount();
    if (account && account.userId !== userId) {
      setCloud({ status: "error", otherAccount: true, message: "This browser's data belongs to another account, so it isn't syncing." });
      return false;
    }
    let applied = 0;
    if (!account || account.joined === false) {
      // First sync on this device for this account: the account's data comes first, then whatever
      // only this device has is added to it. From here on, edits made meanwhile are queued.
      account = { key: "syncAccount", userId, cursor: null, joined: false };
      await db.put("kv", account);
      const remote = await pull(c, null);
      applied += await apply(remote);
      const plan = firstSignInPlan(allRecords(), remote);
      for (const id of plan.dropChipIds) await db.delete("chips", id);
      if (plan.dropChipIds.length) await load();
      await db.putMissing("outbox", plan.uploads.map((value) => ({ key: value.key, value })));
      account = { ...account, cursor: nextCursor(remote, null), joined: true, compared: true };
      await db.put("kv", account);
    }
    if (!account.compared) {
      // Before the download below, which would put the account's older copy over an edit that never uploaded.
      await compare(c, account.cursor);
      account = { ...account, compared: true };
    }
    await push(c);
    const rows = await pull(c, account.cursor);
    applied += await apply(rows);
    account = { ...account, cursor: nextCursor(rows, account.cursor) };
    await db.put("kv", account);
    failures = 0;
    setCloud({ status: "synced", otherAccount: false, lastSyncedAt: Date.now() });
    if (applied && startedUp) runDue();
    return true;
  } catch (e) {
    failures++;
    const offline = !navigator.onLine || (e instanceof SyncFault && e.offline);
    setCloud({ status: offline ? "offline" : "error", message: offline ? null : "Couldn't reach your account. Your changes are saved here, and Tally keeps trying." });
    return false;
  } finally {
    notBefore = failures ? Date.now() + retryDelay(failures) : 0;
    await refreshPending().catch(() => {});
    if (cloud.user) scheduleSync(retryDelay(failures));
  }
}

/** The signed-in person as the browser remembers them, so Tally knows who it is before it has a connection. */
function storedUser(): CloudUser | null {
  try {
    const key = Object.keys(localStorage).find((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
    if (!key) return null;
    const { user } = JSON.parse(localStorage.getItem(key)!) as { user?: { id: string; email?: string; user_metadata?: Record<string, string | undefined> } };
    if (!user?.id) return null;
    const meta = user.user_metadata ?? {};
    return { id: user.id, email: user.email ?? "", name: meta.full_name ?? meta.name ?? user.email ?? "", avatar: meta.avatar_url ?? meta.picture ?? null };
  } catch {
    return null;
  }
}

/** The sign-in ended without the person asking. Their data stays, and changes keep queueing for when they're back. */
function signedOut() {
  if (!cloud.user) return;
  clearTimeout(timer);
  runAt = Infinity;
  setCloud({
    user: null, status: "signed-out", otherAccount: false,
    message: "You were signed out. Everything is still on this device. Sign in again to keep syncing.",
  });
}

let started = false;
let startedUp = false;
let leaving = false;

/** Call once the app's data has loaded. Picks up an existing sign-in and keeps devices in step. Waits for the first sync, within reason. */
export async function startCloud(): Promise<void> {
  if (!cloudAvailable || started) return;
  const user = storedUser();
  if (!user) return;
  started = true;
  setCloud({ user, status: "syncing" });
  onLocalChange(() => { void refreshPending(); if (cloud.user) scheduleSync(1500); });
  document.addEventListener("visibilitychange", () => { if (cloud.user && document.visibilityState === "visible") scheduleSync(0); });
  window.addEventListener("online", () => { if (!cloud.user) return; failures = 0; notBefore = 0; scheduleSync(0); });
  const first = getClient().then((c) => {
    c.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT" && !leaving) signedOut(); });
    return syncNow();
  }).catch(() => { setCloud({ status: "offline" }); scheduleSync(retryDelay(1)); });
  await Promise.race([first, new Promise((r) => setTimeout(r, 8000))]);
  startedUp = true;
}

/** Removes Tally's data and the sign-in from this browser. The account (if any) is untouched. */
async function clearDevice() {
  leaving = true;
  clearTimeout(timer);
  runAt = Infinity;
  await client?.auth.signOut({ scope: "local" }).catch(() => {});
  setCloud({ user: null, status: "signed-out", lastSyncedAt: null, pending: 0, refused: [], otherAccount: false, message: null });
  await db.replaceAll([...STORES], {});
  try { localStorage.removeItem("tally:homeView"); } catch { /* nothing to remove */ }
  forgetUnsaved();
  tellOtherTabs();
  await load();
  leaving = false;
}

export type SignOutResult = { ok: true } | { ok: false; pending: number };

/**
 * Signs out and removes Tally's data from this browser, once everything here is known to be in the
 * account. Refuses when it isn't or that can't be checked, unless `discardUnsynced` is set.
 */
export async function signOut(discardUnsynced = false): Promise<SignOutResult> {
  if (!cloud.user) return { ok: true };
  if (cloud.otherAccount) {
    // The data here isn't this account's. Leave it for its owner and only end the sign-in.
    leaving = true;
    await client?.auth.signOut({ scope: "local" }).catch(() => {});
    leaving = false;
    setCloud({ user: null, status: "signed-out", otherAccount: false, message: null });
    return { ok: true };
  }
  if (!discardUnsynced) {
    const safe = (await syncNow()) && (await everythingUploaded());
    // A change the browser refused to save isn't in the queue, or in the account.
    const pending = (await refreshPending()) + getState().unsaved.length;
    if (!safe || pending > 0) return { ok: false, pending };
  }
  await clearDevice();
  return { ok: true };
}

/** Compares this device with the whole account, and uploads anything missing there. */
async function everythingUploaded(): Promise<boolean> {
  try {
    const c = await getClient();
    if (await compare(c, (await myAccount())?.cursor ?? null)) await push(c);
    return true;
  } catch {
    return false;
  }
}

/** Data from another account is in this browser: add it to this account, or remove it. */
export async function resolveOtherAccount(choice: "add" | "remove"): Promise<void> {
  if (!cloud.otherAccount) return;
  if (choice === "remove") await db.replaceAll([...STORES], {});
  else await db.replaceAll(["outbox"], {}).then(() => db.delete("kv", "syncAccount"));
  forgetUnsaved();
  tellOtherTabs();
  await load();
  setCloud({ otherAccount: false });
  await syncNow();
}

/**
 * Deletes the account and everything synced to it (see api/delete-account.ts), signs out every
 * device, and clears this browser.
 */
export async function deleteAccount(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!client || !cloud.user) return { ok: false, message: "Sign in first." };
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, message: "Your sign-in has expired. Sign in again, then delete your account." };
  let res: Response;
  try {
    res = await fetch("/api/delete-account", { method: "POST", headers: { authorization: `Bearer ${token}` } });
  } catch {
    return { ok: false, message: "You're offline. Connect to the internet to delete your account." };
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: "" })) as { message?: string };
    return { ok: false, message: body.message || "Couldn't delete your account. Nothing was removed; try again." };
  }
  await clearDevice();
  return { ok: true };
}
