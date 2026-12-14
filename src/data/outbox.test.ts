import { beforeEach, describe, expect, it } from "vitest";
import { db, STORES } from "./db";
import { addExpense, deleteExpense, eraseAll, importTransactions, load, runDue, saveBill, setSettings, type Expense, type Income } from "./store";
import type { Change } from "./syncCore";

const settle = () => new Promise((r) => setTimeout(r, 30));
const queued = async () => { await settle(); return (await db.all<Change>("outbox")).map((c) => `${c.deleted ? "-" : "+"}${c.key}`).sort(); };

/** This device now belongs to an account. */
const join = () => db.put("kv", { key: "syncAccount", userId: "u", cursor: null });

beforeEach(async () => {
  for (const s of STORES) await db.clear(s);
  await load();
});

describe("the upload queue", () => {
  it("stays empty for someone who has never signed in", async () => {
    addExpense({ id: "a", amount: 100, category: "food", source: "manual" });
    expect(await queued()).toEqual([]);
  });

  it("starts with the app on a device that has synced, before the sign-in is checked", async () => {
    await join();
    await load();
    addExpense({ id: "a", amount: 100, category: "food", source: "shortcut" });
    expect(await queued()).toEqual(["+expense:a"]);
  });

  it("keeps bills that were added automatically", async () => {
    await join();
    await db.put("bills", { id: "rent", name: "Rent", amount: 100, prevAmount: 100, day: 1, category: "bills", account: "UPI", isSubscription: false, autoLog: true, lastLoggedMonth: "" });
    await load();
    runDue(new Date(2026, 11, 14));
    expect(await queued()).toContain("+expense:bill-rent-2026-12");
    // Dated to the due date, so a change the person made since on another device wins.
    const rent = (await db.all<Change>("outbox")).find((c) => c.kind === "expense")!;
    expect(rent.changedAt).toBe(new Date(2026, 11, 1, 9).getTime());
  });

  it("queues edits, deletions, settings and imports", async () => {
    await join();
    addExpense({ id: "a", amount: 100, category: "food", source: "manual" });
    await settle();
    deleteExpense("a", false);
    setSettings({ monthlyBudget: 5 });
    await importTransactions([{ id: "i1" } as Expense], [{ id: "i2" } as Income]);
    expect(await queued()).toEqual(["+expense:i1", "+income:i2", "+settings:settings", "-expense:a"]);
  });

  it("queues the deletion of everything", async () => {
    addExpense({ id: "a", amount: 100, category: "food", source: "manual" });
    await settle();
    await join();
    await eraseAll();
    expect(await queued()).toContain("-expense:a");
  });

  it("doesn't let something Tally adds by itself hide an edit still waiting", async () => {
    await join();
    const rent = { id: "rent", name: "Rent", amount: 100, prevAmount: 100, day: 1, category: "bills", account: "UPI", isSubscription: false, autoLog: true, lastLoggedMonth: "" };
    saveBill(rent);
    await settle();
    const edited = (await db.get<Change>("outbox", "bill:rent"))!.changedAt;
    runDue(new Date(2026, 11, 14));
    await settle();
    expect((await db.get<Change>("outbox", "bill:rent"))!.changedAt).toBeGreaterThan(edited);
  });

  it("gives a later edit a later time, even within the same millisecond", async () => {
    await join();
    setSettings({ monthlyBudget: 1 });
    await settle();
    const [first] = await db.all<Change>("outbox");
    setSettings({ monthlyBudget: 2 });
    setSettings({ monthlyBudget: 3 });
    await settle();
    const [last] = await db.all<Change>("outbox");
    expect(last.changedAt).toBeGreaterThan(first.changedAt);
    expect((last.data as { monthlyBudget: number }).monthlyBudget).toBe(3);
  });
});
