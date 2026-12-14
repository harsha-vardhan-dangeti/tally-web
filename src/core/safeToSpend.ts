import { dayOfMonth, daysInMonth, monthKey, monthRange } from "./budget";

/**
 * Safe to spend: what today's share of the budget is, once the bills still to come this month are
 * held back. Whole paise throughout.
 *
 *   left for everyday = budget − spent − bills still to come − kept aside
 *   today             = left for everyday (before today's spending) ÷ days left − spent today
 *
 * A bill is in exactly one place: "still to come" until it's logged, and "spent" after. Paying it
 * doesn't use up the day it's paid on, so the figure is the same just before and just after.
 * Expected income is never part of it.
 */
export interface SafeInput {
  budget: number;
  /** Everything spent this month, bills included. */
  spent: number;
  /** Everything spent today, bills included. */
  spentToday: number;
  /** The part of `spent` that was bills and EMIs, and of `spentToday`. */
  billsPaid: number;
  billsPaidToday: number;
  /** Bills and EMIs due before the month ends that aren't in `spent`. */
  due: number;
  /** Kept aside every month. */
  reserve: number;
  /** Money free to use, when the balances are known (see freeMoney in store.ts). */
  money: number | null;
}

export interface BudgetSnapshot extends SafeInput {
  left: number;
  daysLeft: number; // counting today
  /** Today's share, before what was spent today. */
  safePerDay: number;
  leftToday: number;
  /** The month-end estimate: everyday spending at today's pace, plus the bills. */
  projected: number;
  fractionUsed: number;
  isOver: boolean;
  hasBudget: boolean;
  /** How far spending, bills still to come and what's kept aside go past the budget. */
  shortBy: number;
  /** There's less money than the budget would allow, so the figure is that instead. */
  limitedByMoney: boolean;
}

export function safeToSpend(input: SafeInput, now: Date): BudgetSnapshot {
  const { budget, spent, spentToday, billsPaid, billsPaidToday, due, reserve, money } = input;
  const day = dayOfMonth(now), days = daysInMonth(now);
  const daysLeft = Math.max(days - day + 1, 1);
  const hasBudget = budget > 0;
  const everydayToday = spentToday - billsPaidToday;
  const free = budget - spent - due - reserve;
  const safePerDay = hasBudget ? Math.floor(Math.max(free + everydayToday, 0) / daysLeft) : 0;
  const byBudget = Math.max(safePerDay - everydayToday, 0);
  const leftToday = money === null ? byBudget : Math.min(byBudget, Math.max(money, 0));
  return {
    ...input,
    left: budget - spent, daysLeft, safePerDay, leftToday, hasBudget,
    projected: Math.floor(((spent - billsPaid) * days) / Math.max(day, 1)) + billsPaid + due,
    fractionUsed: hasBudget ? spent / budget : 0,
    isOver: hasBudget && spent > budget,
    shortBy: hasBudget ? Math.max(-free, 0) : 0,
    limitedByMoney: hasBudget && leftToday < byBudget,
  };
}

/** The same for a budget with no bills or balances behind it: setup and the website's demo. */
export const snapshot = (budget: number, spent: number, spentToday: number, now: Date): BudgetSnapshot =>
  safeToSpend({ budget, spent, spentToday, billsPaid: 0, billsPaidToday: 0, due: 0, reserve: 0, money: null }, now);

// ---------- the budget, month by month ----------

/** The budget from a month ("2026-12") on. The first entry has no month: it covers everything before. */
export interface BudgetFrom { from: string; amount: number }
interface BudgetSettings { monthlyBudget: number; budgetHistory?: BudgetFrom[] }

const keyOf = (month: Date) => monthKey(monthRange(month)[0]);

/** The budget that applied in the month containing `month`. */
export function budgetFor(s: BudgetSettings, month: Date): number {
  const key = keyOf(month);
  return s.budgetHistory?.filter((b) => b.from <= key).pop()?.amount ?? s.monthlyBudget;
}

/** The history after changing the budget to `amount` now: this month and later get it, earlier months keep theirs. */
export function rememberBudget(s: BudgetSettings, amount: number, now = new Date()): BudgetFrom[] {
  const key = keyOf(now);
  const before = (s.budgetHistory?.length ? s.budgetHistory : [{ from: "", amount: s.monthlyBudget }]).filter((b) => b.from < key);
  return [...before, { from: key, amount }].slice(-120);
}

/** The history as stored, with anything malformed dropped. */
export function readBudgetHistory(v: unknown): { budgetHistory?: BudgetFrom[] } {
  const list = Array.isArray(v) ? v.filter((b): b is BudgetFrom => !!b && typeof b === "object" && /^(?:\d{4}-\d{2})?$/.test(b.from) && Number.isSafeInteger(b.amount) && b.amount >= 0) : [];
  return list.length ? { budgetHistory: list.map(({ from, amount }) => ({ from, amount })).sort((a, b) => a.from.localeCompare(b.from)).slice(-120) } : {};
}
