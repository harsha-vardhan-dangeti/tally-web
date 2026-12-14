import { describe, expect, it } from "vitest";
import { parseBackup } from "./backup";
import { sampleData } from "./sample";
import { budgetSnapshot, getState, missedDues, type State } from "./store";

const stateAt = (now: Date): State => {
  const b = sampleData(now);
  return { ...getState(), ...b, ready: true, settings: { ...getState().settings, ...b.settings } };
};
const days = Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, i % 2 ? 23 : 7, 30));

describe("the sample data", () => {
  it("is a backup Tally accepts whole", () => {
    const b = sampleData(new Date(2027, 2, 14, 11));
    const read = parseBackup(JSON.stringify({ app: "tally", version: 1, ...b }));
    expect(read.skipped).toBe(0);
    for (const k of ["expenses", "incomes", "bills", "accounts", "goals", "ledger", "loans", "budgets", "chips"] as const) {
      expect(read[k], k).toEqual(b[k]);
      expect(b[k].length, k).toBeGreaterThan(0);
    }
  });

  it("shows something to spend, nothing from the future and nothing missed, on any day of the year", () => {
    for (const now of days) {
      const s = stateAt(now), snap = budgetSnapshot(s, now), day = now.toDateString();
      expect(snap.hasBudget).toBe(true);
      expect(snap.leftToday, day).toBeGreaterThan(0);
      expect(Math.max(...s.expenses.map((e) => e.occurredAt), ...s.incomes.map((i) => i.receivedAt)), day).toBeLessThanOrEqual(now.getTime());
      expect(new Set(s.expenses.map((e) => e.id)).size, day).toBe(s.expenses.length);
    }
  });

  it("doesn't add bills a second time when Tally opens with it", () => {
    for (const now of days.slice(0, 62)) {
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const s = stateAt(now);
      for (const b of s.bills) {
        const paid = s.expenses.some((e) => e.recurring && e.merchant === b.name && new Date(e.occurredAt).getMonth() === now.getMonth() && new Date(e.occurredAt).getFullYear() === now.getFullYear());
        expect(b.lastLoggedMonth === month, `${b.name} on ${now.toDateString()}`).toBe(paid);
      }
      expect(missedDues(s)).toEqual([]);
    }
  });

  it("is the same every time on the same day", () => {
    const now = new Date(2027, 5, 9, 9);
    expect(sampleData(now)).toEqual(sampleData(now));
  });
});
