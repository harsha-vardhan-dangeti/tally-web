import { afterEach, describe, expect, it } from "vitest";
import { setMonthStartDay } from "./budget";
import { budgetFor, rememberBudget, safeToSpend, type SafeInput } from "./safeToSpend";

afterEach(() => setMonthStartDay(1));
const at = (d: number, m = 12) => new Date(2026, m - 1, d, 12);
const rs = (n: number) => n * 100;
const input = (over: Partial<SafeInput> = {}): SafeInput => ({ budget: rs(30_000), spent: 0, spentToday: 0, billsPaid: 0, billsPaidToday: 0, due: 0, reserve: 0, money: null, ...over });

describe("safe to spend today", () => {
  it("holds back rent that's still to come", () => {
    expect(safeToSpend(input(), at(1)).leftToday).toBe(96_774);
    expect(safeToSpend(input({ due: rs(15_000) }), at(1)).leftToday).toBe(48_387);
  });

  it("gives the same answer the moment the rent is paid, whether that's today or earlier", () => {
    const waiting = safeToSpend(input({ spent: rs(1_000), due: rs(15_000) }), at(5));
    const paidToday = safeToSpend(input({ spent: rs(16_000), spentToday: rs(15_000), billsPaid: rs(15_000), billsPaidToday: rs(15_000) }), at(5));
    const paidEarlier = safeToSpend(input({ spent: rs(16_000), billsPaid: rs(15_000) }), at(5));
    expect([paidToday.leftToday, paidEarlier.leftToday]).toEqual([waiting.leftToday, waiting.leftToday]);
  });

  it("takes off what was spent today, and never goes below zero", () => {
    const s = safeToSpend(input({ budget: rs(31_000), spent: rs(300), spentToday: rs(300) }), at(1));
    expect([s.safePerDay, s.leftToday]).toEqual([rs(1_000), rs(700)]);
    expect(safeToSpend(input({ spent: rs(40_000) }), at(20))).toMatchObject({ leftToday: 0, isOver: true, shortBy: rs(10_000) });
  });

  it("says how far the bills still to come go past the budget", () => {
    expect(safeToSpend(input({ spent: rs(20_000), due: rs(15_000) }), at(10))).toMatchObject({ leftToday: 0, isOver: false, shortBy: rs(5_000) });
  });

  it("keeps aside the reserve", () => {
    expect(safeToSpend(input({ budget: rs(31_000), reserve: rs(3_100) }), at(1)).leftToday).toBe(rs(900));
  });

  it("is never more than the money there is", () => {
    expect(safeToSpend(input({ money: rs(200) }), at(1))).toMatchObject({ leftToday: rs(200), limitedByMoney: true });
    expect(safeToSpend(input({ money: rs(-50) }), at(1)).leftToday).toBe(0);
    expect(safeToSpend(input({ money: rs(90_000) }), at(1)).limitedByMoney).toBe(false);
  });

  it("works on the last day, and over a month that starts on payday", () => {
    expect(safeToSpend(input({ spent: rs(29_000) }), at(31))).toMatchObject({ daysLeft: 1, leftToday: rs(1_000) });
    setMonthStartDay(25);
    expect(safeToSpend(input(), at(14))).toMatchObject({ daysLeft: 11 });
    expect(safeToSpend(input(), at(25))).toMatchObject({ daysLeft: 31 });
  });

  it("has nothing to say without a budget", () => {
    expect(safeToSpend(input({ budget: 0, spent: rs(500) }), at(5))).toMatchObject({ hasBudget: false, leftToday: 0, shortBy: 0 });
  });
});

describe("the month-end estimate", () => {
  it("doesn't multiply rent by the days of the month", () => {
    // ₹5,000 of everyday spending by the 10th, and ₹15,000 of rent.
    expect(safeToSpend(input({ spent: rs(20_000), billsPaid: rs(15_000) }), at(10)).projected).toBe(rs(15_000 + 15_500));
  });
  it("includes bills still to come", () => {
    expect(safeToSpend(input({ spent: rs(5_000), due: rs(15_000) }), at(10)).projected).toBe(rs(15_500 + 15_000));
  });
});

describe("the budget, month by month", () => {
  const settings = (monthlyBudget: number, budgetHistory?: { from: string; amount: number }[]) => ({ monthlyBudget, budgetHistory });
  it("leaves past months as they were when the budget changes", () => {
    const history = rememberBudget(settings(30_000), 40_000, at(14));
    const s = settings(40_000, history);
    expect([10, 11, 12].map((m) => budgetFor(s, at(1, m)))).toEqual([30_000, 30_000, 40_000]);
    expect(budgetFor(s, new Date(2027, 0, 5))).toBe(40_000);
  });
  it("keeps only the last change made in a month", () => {
    let s = settings(30_000);
    for (const amount of [40_000, 35_000]) s = settings(amount, rememberBudget(s, amount, at(14)));
    expect(s.budgetHistory).toEqual([{ from: "", amount: 30_000 }, { from: "2026-12", amount: 35_000 }]);
  });
  it("uses today's budget for every month when it never changed", () => {
    expect(budgetFor(settings(30_000), at(1, 3))).toBe(30_000);
  });
});
