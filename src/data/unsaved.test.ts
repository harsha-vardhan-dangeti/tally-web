import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, STORES } from "./db";
import {
  addExpense, deleteExpense, eraseAll, exportJSON, getState, importTransactions, load, retryUnsaved, saveBudget, setSettings, updateExpense, type Expense,
} from "./store";
import { parseBackup } from "./backup";
import type { Change } from "./syncCore";

const settle = () => new Promise((r) => setTimeout(r, 30));
const ids = (list: { id: string }[]) => list.map((x) => x.id).sort();
const onDisk = async () => ids(await db.all<Expense>("expenses"));
const add = (id: string, amount = 100) => addExpense({ id, amount, category: "food", source: "manual" });

/** The browser refuses to write, as it does when the disk is full. Reading still works. */
const full = () => vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("No space", "QuotaExceededError"); });

beforeEach(async () => {
  for (const s of STORES) await db.clear(s);
  await load();
  await eraseAll();
});
afterEach(() => { vi.restoreAllMocks(); });

describe("a save that fails", () => {
  it("takes a new expense off the totals and keeps it to try again", async () => {
    add("ok");
    await settle();
    const broken = full();
    add("lost", 25_000);
    await settle();
    expect(ids(getState().expenses)).toEqual(["ok"]);
    expect(getState().unsaved).toHaveLength(1);
    expect(getState().storageFull).toBe(true);

    broken.mockRestore();
    expect(await retryUnsaved()).toBe(true);
    expect(ids(getState().expenses)).toEqual(["lost", "ok"]);
    expect(getState().unsaved).toEqual([]);
    expect(await onDisk()).toEqual(["lost", "ok"]);
  });

  it("stays in the list when trying again fails too", async () => {
    full();
    add("lost");
    await settle();
    expect(await retryUnsaved()).toBe(false);
    expect(getState().unsaved).toHaveLength(1);
    expect(getState().expenses).toEqual([]);
  });

  it("puts an edited expense back as it was saved", async () => {
    add("a", 100);
    await settle();
    const broken = full();
    updateExpense("a", { amount: 900 });
    await settle();
    expect(getState().expenses[0].amount).toBe(100);
    broken.mockRestore();
    await retryUnsaved();
    expect(getState().expenses[0].amount).toBe(900);
  });

  it("brings back a record that couldn't be deleted", async () => {
    add("a");
    await settle();
    vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(() => { throw new DOMException("Broken", "UnknownError"); });
    deleteExpense("a", false);
    await settle();
    expect(ids(getState().expenses)).toEqual(["a"]);
    expect(getState().storageFull).toBe(false);
  });

  it("keeps the latest of several edits to one record", async () => {
    const broken = full();
    add("a", 100);
    updateExpense("a", { amount: 200 });
    await settle();
    expect(getState().unsaved).toHaveLength(1);
    broken.mockRestore();
    await retryUnsaved();
    expect(getState().expenses[0].amount).toBe(200);
  });

  it("puts a whole import back, not part of it", async () => {
    const row = (id: string): Expense => ({ ...add(`t-${id}`), id });
    const rows = [row("i1"), row("i2")];
    await settle();
    full();
    await importTransactions(rows, []);
    expect(ids(getState().expenses)).toEqual(["t-i1", "t-i2"]);
    expect(getState().unsaved).toHaveLength(2);
  });

  it("is in the backup file", async () => {
    full();
    add("lost", 25_000);
    await settle();
    expect(ids(parseBackup(exportJSON()).expenses)).toEqual(["lost"]);
  });

  it("keeps a setting that couldn't be saved, without undoing one changed later", async () => {
    const broken = full();
    setSettings({ monthlyBudget: 50_000 });
    await settle();
    expect(getState().settings.monthlyBudget).toBe(0);
    broken.mockRestore();
    setSettings({ payName: "Asha" });
    await settle();
    await retryUnsaved();
    expect(getState().settings).toMatchObject({ monthlyBudget: 50_000, payName: "Asha" });
  });

  it("is dropped once the same record saves", async () => {
    const broken = full();
    saveBudget({ category: "food", limit: 100 } as never);
    await settle();
    broken.mockRestore();
    saveBudget({ category: "food", limit: 200 } as never);
    await settle();
    expect(getState().unsaved).toEqual([]);
  });

  it("is queued for the account once it saves", async () => {
    await db.put("kv", { key: "syncAccount", userId: "u", cursor: null });
    const broken = full();
    add("a");
    await settle();
    expect(await db.all("outbox")).toEqual([]);
    broken.mockRestore();
    await retryUnsaved();
    expect((await db.all<Change>("outbox")).map((c) => c.key)).toEqual(["expense:a"]);
  });

  it("is forgotten when all data is deleted", async () => {
    const broken = full();
    add("a");
    await settle();
    broken.mockRestore();
    await eraseAll();
    expect(getState().unsaved).toEqual([]);
  });

  it("leaves nothing half-saved", async () => {
    // The first record goes in and the second is refused: neither may stay.
    const put = IDBObjectStore.prototype.put;
    let n = 0;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, v: unknown) {
      if (++n > 1) throw new DOMException("No space", "QuotaExceededError");
      return put.call(this, v);
    });
    await importTransactions([{ id: "x" } as Expense, { id: "y" } as Expense], []);
    vi.restoreAllMocks();
    await settle();
    expect(await onDisk()).toEqual([]);
  });
});

describe("storage that won't open", () => {
  /** A fresh copy of the app, as in a new tab. */
  const fresh = async () => { vi.resetModules(); return import("./store"); };
  const refuse = (name: string) => vi.spyOn(indexedDB, "open").mockImplementation(() => {
    const req = { error: new DOMException("no", name) } as IDBOpenDBRequest;
    setTimeout(() => req.onerror?.(new Event("error")));
    return req;
  });

  it("is explained, and opens on a later try", async () => {
    const app = await fresh();
    const blocked = refuse("InvalidStateError");
    await app.load();
    expect(app.getState()).toMatchObject({ ready: false, problem: "blocked" });
    blocked.mockRestore();
    await app.load();
    expect(app.getState()).toMatchObject({ ready: true, problem: null });
  });

  it("is explained when the browser refuses outright", async () => {
    const app = await fresh();
    vi.spyOn(indexedDB, "open").mockImplementation(() => { throw new DOMException("no", "SecurityError"); });
    await app.load();
    expect(app.getState().problem).toBe("blocked");
  });

  it("says when this page is older than the saved data", async () => {
    const app = await fresh();
    refuse("VersionError");
    await app.load();
    expect(app.getState().problem).toBe("outdated");
  });
});

describe("two tabs", () => {
  it("show each other's changes, and neither undoes the other's settings", async () => {
    vi.resetModules();
    const other = await import("./store");
    await other.load();
    setSettings({ monthlyBudget: 50_000 });
    add("a");
    await vi.waitFor(() => {
      expect(ids(other.getState().expenses)).toEqual(["a"]);
      expect(other.getState().settings.monthlyBudget).toBe(50_000);
    });
    other.setSettings({ payName: "Asha" });
    await vi.waitFor(() => expect(getState().settings).toMatchObject({ monthlyBudget: 50_000, payName: "Asha" }));
  });

  it("keep an expense added while the other tab's change is being read", async () => {
    vi.resetModules();
    const other = await import("./store");
    await other.load();
    add("a");
    const reading = other.load();
    other.addExpense({ id: "b", amount: 1, category: "food", source: "manual" });
    await reading;
    expect(ids(other.getState().expenses)).toContain("b");
    await vi.waitFor(() => expect(ids(other.getState().expenses)).toEqual(["a", "b"]));
  });
});
