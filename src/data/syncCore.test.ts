import { describe, expect, it } from "vitest";
import { firstSignInPlan, fromSyncData, isRefusal, missedChanges, nextCursor, pullFrom, retryDelay, rowsToApply, toChange, toSyncData, type RemoteRow } from "./syncCore";

const row = (over: Partial<RemoteRow>): RemoteRow => ({
  kind: "expense", record_id: "e1", data: { id: "e1" }, deleted: false,
  changed_at: "2026-10-24T10:00:00.000Z", synced_at: "2026-10-24T10:00:01.000Z", ...over,
});

describe("toSyncData / fromSyncData", () => {
  it("keys records by their ID, budgets by category, and only syncs the settings row of kv", () => {
    expect(toSyncData("expenses", { id: "e1", amount: 100 })).toEqual({ kind: "expense", id: "e1", data: { id: "e1", amount: 100 } });
    expect(toSyncData("budgets", { category: "food", limit: 5 })).toEqual({ kind: "budget", id: "food", data: { category: "food", limit: 5 } });
    expect(toSyncData("kv", { key: "syncAccount", userId: "u" })).toBeNull();
    expect(toSyncData("outbox", { key: "x" })).toBeNull();
  });

  it("keeps the passkey lock and backup date on their own device", () => {
    const up = toSyncData("kv", { key: "settings", value: { monthlyBudget: 5, lockCredentialId: "abc", lastBackupAt: 9 } });
    expect(up).toEqual({ kind: "settings", id: "settings", data: { monthlyBudget: 5 } });
    expect(fromSyncData("settings", { monthlyBudget: 7 }, { lockCredentialId: "mine", lastBackupAt: 3, monthlyBudget: 5 }))
      .toEqual({ key: "settings", value: { monthlyBudget: 7, lockCredentialId: "mine", lastBackupAt: 3 } });
  });
});

describe("rowsToApply", () => {
  it("lets a newer edit still waiting on this device win over a downloaded one", () => {
    const remote = [row({ record_id: "e1" }), row({ record_id: "e2" })];
    const pending = new Map([
      ["expense:e1", Date.parse("2026-10-24T10:05:00Z")], // edited here after the remote change
      ["expense:e2", Date.parse("2026-10-24T09:00:00Z")], // older than the remote change
    ]);
    expect(rowsToApply(remote, pending).map((r) => r.record_id)).toEqual(["e2"]);
  });

  it("applies deletions from other devices", () => {
    expect(rowsToApply([row({ deleted: true, data: null })], new Map())).toHaveLength(1);
  });
});

describe("cursor", () => {
  it("advances to the newest server time and pulls with a small overlap", () => {
    const rows = [row({ synced_at: "2026-10-24T10:00:03.000Z" }), row({ synced_at: "2026-10-24T10:00:09.000Z" })];
    expect(nextCursor(rows, "2026-10-24T10:00:00.000Z")).toBe("2026-10-24T10:00:09.000Z");
    expect(nextCursor([], "2026-10-24T10:00:00.000Z")).toBe("2026-10-24T10:00:00.000Z");
    expect(pullFrom("2026-10-24T10:00:09.000Z")).toBe("2026-10-24T10:00:04.000Z");
    expect(pullFrom(null)).toBeNull();
  });
});

describe("firstSignInPlan", () => {
  const local = [
    { store: "expenses" as const, value: { id: "only-here", amount: 100 } },
    { store: "expenses" as const, value: { id: "both", amount: 999 } },
    { store: "chips" as const, value: { id: "default-coffee", title: "Coffee", amount: 18_000 } },
    { store: "chips" as const, value: { id: "c-custom", title: "Metro card", amount: 50_000 } },
    { store: "kv" as const, value: { key: "settings", value: { monthlyBudget: 1 } } },
  ];

  it("uploads only what the account doesn't have, as the oldest possible edit", () => {
    const remote = [row({ record_id: "both" }), row({ kind: "chip", record_id: "c-remote", data: { title: "Tea" } }), row({ kind: "settings", record_id: "settings" })];
    const plan = firstSignInPlan(local, remote);
    expect(plan.uploads.map((u) => u.key)).toEqual(["expense:only-here", "chip:c-custom"]);
    expect(plan.uploads.every((u) => u.changedAt === 1)).toBe(true);
    // The fresh device's untouched Coffee repeat isn't added to an account that has repeats.
    expect(plan.dropChipIds).toEqual(["default-coffee"]);
  });

  it("uploads everything, defaults and settings included, to a new account", () => {
    const plan = firstSignInPlan(local, []);
    expect(plan.uploads.map((u) => u.key)).toEqual(["expense:only-here", "expense:both", "chip:default-coffee", "chip:c-custom", "settings:settings"]);
    expect(plan.dropChipIds).toEqual([]);
  });

  it("doesn't bring back a record the account has deleted", () => {
    // A deleted row is applied (removing the local copy) before the plan runs, so it isn't local any more;
    // if it still were, uploading it at changedAt 1 couldn't beat the newer deletion on the server.
    const plan = firstSignInPlan(local, [row({ record_id: "both", deleted: true, data: null })]);
    expect(plan.uploads.find((u) => u.key === "expense:both")?.changedAt).toBe(1);
  });
});

describe("toChange", () => {
  it("turns a save or a deletion into a queue entry, and skips what doesn't sync", () => {
    expect(toChange("expenses", "e1", { id: "e1", amount: 5 }, 7)).toEqual({ key: "expense:e1", kind: "expense", record_id: "e1", data: { id: "e1", amount: 5 }, deleted: false, changedAt: 7 });
    expect(toChange("expenses", "e1", null, 7)).toEqual({ key: "expense:e1", kind: "expense", record_id: "e1", data: null, deleted: true, changedAt: 7 });
    expect(toChange("kv", "syncAccount", { key: "syncAccount" }, 7)).toBeNull();
    expect(toChange("kv", "settings", null, 7)).toBeNull();
  });
});

describe("missedChanges", () => {
  const cursor = "2026-10-24T11:00:00.000Z";
  const here = (id: string, amount = 1) => ({ store: "expenses" as const, value: { id, amount } });
  const there = (id: string, amount = 1, over: Partial<RemoteRow> = {}) => row({ record_id: id, data: { amount, id }, ...over });
  const run = (local: Parameters<typeof missedChanges>[0], remote: RemoteRow[], queued: string[] = []) =>
    missedChanges(local, remote, { cursor, queued: new Set(queued), now: NOW });
  const NOW = Date.parse("2026-10-24T13:00:00Z");

  it("uploads a record the account has never seen, as the oldest possible edit", () => {
    expect(run([here("a")], []).uploads).toMatchObject([{ key: "expense:a", changedAt: 1, deleted: false }]);
  });
  it("uploads an edit made here to a copy this device had already downloaded", () => {
    expect(run([here("a", 2)], [there("a", 1)]).uploads).toMatchObject([{ key: "expense:a", data: { amount: 2 }, changedAt: NOW }]);
  });
  it("wins over the old copy even when this device's clock is behind", () => {
    const ahead = "2026-10-24T13:05:00.000Z";
    expect(run([here("a", 2)], [there("a", 1, { changed_at: ahead })]).uploads[0].changedAt).toBe(Date.parse(ahead) + 1);
  });
  it("leaves matching records alone, whatever order their fields are in", () => {
    expect(run([{ store: "expenses", value: { id: "a", amount: 1, sub: undefined, tags: [{ x: 1, y: 2 }] } }],
      [row({ record_id: "a", data: { tags: [{ y: 2, x: 1 }], amount: 1, id: "a" } })]).uploads).toEqual([]);
  });
  it("lets a change from another device that hasn't arrived here yet win", () => {
    expect(run([here("a", 2)], [there("a", 3, { synced_at: "2026-10-24T12:00:00.000Z" })])).toEqual({ uploads: [], bringBack: [] });
  });
  it("never uploads something deleted on another device", () => {
    expect(run([here("a")], [there("a", 1, { deleted: true, data: null })]).uploads).toEqual([]);
  });
  it("leaves out what is already queued", () => {
    expect(run([here("a")], [], ["expense:a"]).uploads).toEqual([]);
  });
  it("brings back a record the account has and this device lost, unless its deletion is queued", () => {
    expect(run([], [there("a")]).bringBack.map((r) => r.record_id)).toEqual(["a"]);
    expect(run([], [there("a")], ["expense:a"]).bringBack).toEqual([]);
  });
});

describe("when an upload fails", () => {
  it("tells a refused record from a fault that will pass", () => {
    expect(isRefusal({ code: "23514" }, 400)).toBe(true);
    expect(isRefusal({ code: "22007" }, 400)).toBe(true);
    expect(isRefusal({ code: "" }, 413)).toBe(true);
    expect(isRefusal({ code: "PGRST303" }, 401)).toBe(false);
    expect(isRefusal({ code: "42501" }, 403)).toBe(false);
    expect(isRefusal({ code: "57014" }, 500)).toBe(false);
    expect(isRefusal({ code: "" }, 503)).toBe(false);
    expect(isRefusal({}, 0)).toBe(false);
  });
  it("waits longer each time, up to 15 minutes", () => {
    expect([0, 1, 2, 3, 4, 5, 50].map(retryDelay)).toEqual([60_000, 60_000, 120_000, 240_000, 480_000, 900_000, 900_000]);
  });
});
