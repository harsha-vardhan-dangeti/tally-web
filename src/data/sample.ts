import { emiFor } from "../core/loans";
import type { Category } from "../core/categories";
import type { Backup } from "./backup";
import type { Expense } from "./store";

const RUPEE = 100;
// Generous enough that the demo has something left to spend on any day.
const BUDGET = 70_000 * RUPEE, SALARY = 92_000 * RUPEE;

/** What's spent on each weekday, Sunday first: [hour, rupees, where, category, paid with]. */
const WEEK: [number, number, string, Category, string][][] = [
  [[11, 640, "Vegetable market", "groceries", "UPI"], [17, 420, "Movie tickets", "fun", "Credit card"]],
  [[9, 60, "Metro", "transport", "UPI"], [13, 180, "Office canteen", "food", "UPI"]],
  [[9, 60, "Metro", "transport", "UPI"], [13, 220, "Corner cafe", "food", "UPI"], [19, 310, "Corner store", "groceries", "Cash"]],
  [[9, 60, "Metro", "transport", "UPI"], [13, 180, "Office canteen", "food", "UPI"]],
  [[9, 60, "Metro", "transport", "UPI"], [13, 180, "Office canteen", "food", "UPI"], [18, 260, "Pharmacy", "health", "UPI"]],
  [[10, 190, "Auto", "transport", "Cash"], [13, 240, "Corner cafe", "food", "UPI"], [20, 620, "Dinner out", "food", "Credit card"]],
  [[12, 860, "Supermarket", "groceries", "Credit card"], [16, 390, "Clothes", "shopping", "Credit card"]],
];
/** Bills that add themselves: [id, name, rupees, day of the month, category, subscription]. */
const BILLS: [string, string, number, number, Category, boolean][] = [
  ["rent", "Rent", 18_000, 3, "bills", false],
  ["electricity", "Electricity", 1_450, 12, "bills", false],
  ["internet", "Home internet", 799, 18, "bills", true],
  ["music", "Music subscription", 119, 26, "fun", true],
];
const EMI_DAY = 7;

/**
 * Made-up records for the demo: a salary, rent, an EMI and everyday spending for the last three months, up
 * to `now`. Worked out from the date alone, so the same day always gives the same records. No real names or brands.
 */
export function sampleData(now: Date): Backup {
  const y = now.getFullYear(), m = now.getMonth(), at = (month: number, day: number, hour = 12) => new Date(y, month, day, hour).getTime();
  const key = (month: number) => { const d = new Date(y, month, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
  const past = (t: number) => t <= now.getTime();
  const firstMonth = m - 2;

  const expenses: Expense[] = [];
  // Bills and EMIs get the IDs the app gives them (runDue in store.ts), which is how it knows they're paid.
  const spend = (id: string, t: number, rupees: number, merchant: string, category: Category, account: string, more: Partial<Expense> = {}) => {
    if (!past(t)) return;
    expenses.push({
      id, amount: rupees * RUPEE, merchant, note: "", category, account, occurredAt: t, createdAt: t,
      source: "manual", pending: false, splitWays: 1, splitWith: "", exclude: false, recurring: false, ...more,
    });
  };
  for (let day = 1; ; day++) {
    const d = new Date(y, firstMonth, day);
    if (!past(d.getTime())) break;
    WEEK[d.getDay()].forEach(([hour, rupees, merchant, category, account], i) => {
      // A little different each week, so the charts don't repeat themselves.
      const vary = 1 + (((day * 7 + i * 3) % 9) - 4) / 25;
      spend(`sample-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}-${i}`, new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour).getTime(), Math.round((rupees * vary) / 10) * 10, merchant, category, account);
    });
  }
  // The card's purchases belong to the card.
  for (const e of expenses) if (e.account === "Credit card") e.account = "Everyday card";
  for (let month = firstMonth; month <= m; month++) {
    for (const [id, name, rupees, day, category] of BILLS) {
      spend(`bill-sample-${id}-${key(month)}`, at(month, day, 8), rupees, name, category, "Savings account", { source: "recurring", recurring: true });
    }
  }
  const emi = emiFor(80_000 * RUPEE, 11, 24);
  for (let month = firstMonth; month <= m; month++) {
    spend(`emi-sample-loan-${key(month)}`, at(month, EMI_DAY, 8), emi / RUPEE, "Scooter loan EMI", "transport", "Savings account", { source: "recurring", recurring: true });
  }
  spend("sample-dinner", at(m - 1, 21, 21), 2_400, "Birthday dinner", "food", "UPI", { splitWays: 3, splitWith: "Asha, Dev" });

  /** The last period already added: this month's once its day has come. */
  const added = (day: number) => (past(at(m, day, 8)) ? key(m) : key(m - 1));
  const historyOf = (latest: number, step: number) => Object.fromEntries([5, 4, 3, 2, 1].map((back) => [key(m - back), latest - back * step]));
  const entered = { order: 0, updatedAt: now.getTime(), balanceSetAt: now.getTime() }, account = { ...entered, tracked: true };
  const recent = (a: { occurredAt: number }, b: { occurredAt: number }) => b.occurredAt - a.occurredAt;

  return {
    exportedAt: null, skipped: 0,
    expenses: expenses.sort(recent),
    chips: [
      { id: "sample-chai", title: "Chai", amount: 20 * RUPEE, category: "food", order: 0 },
      { id: "sample-metro", title: "Metro", amount: 60 * RUPEE, category: "transport", order: 1 },
      { id: "sample-lunch", title: "Lunch", amount: 180 * RUPEE, category: "food", order: 2 },
    ],
    budgets: [{ category: "food", limit: 9_000 * RUPEE }, { category: "groceries", limit: 12_000 * RUPEE }, { category: "shopping", limit: 4_000 * RUPEE }],
    bills: BILLS.map(([id, name, rupees, day, category, isSubscription]) => ({
      id: `sample-${id}`, name, amount: rupees * RUPEE, prevAmount: rupees * RUPEE, day, category, account: "Savings account", isSubscription, autoLog: true,
      lastLoggedMonth: added(day),
    })),
    accounts: [
      { ...account, id: "sample-savings", name: "Savings account", kind: "bank", balance: 1_86_400 * RUPEE, history: historyOf(1_86_400 * RUPEE, 9_200 * RUPEE) },
      { ...account, id: "sample-card", name: "Everyday card", kind: "card", balance: 7_850 * RUPEE, limit: 1_00_000 * RUPEE, order: 1, history: historyOf(7_850 * RUPEE, 300 * RUPEE) },
      { ...entered, id: "sample-funds", name: "Index fund", kind: "investment", balance: 1_24_000 * RUPEE, order: 2, history: historyOf(1_24_000 * RUPEE, 6_000 * RUPEE) },
    ],
    goals: [
      { id: "sample-fund", name: "Emergency fund", target: 2_00_000 * RUPEE, saved: 1_20_000 * RUPEE, deadline: null },
      { id: "sample-trip", name: "Hill trip", target: 30_000 * RUPEE, saved: 12_000 * RUPEE, deadline: at(m + 5, 1) },
    ],
    incomes: [m, m - 1, m - 2].filter((month) => past(at(month, 1, 0))).map((month) => ({
      id: `sample-salary-${key(month)}`, amount: SALARY, source: "Salary", note: "", account: "Savings account", receivedAt: at(month, 1, 0), createdAt: at(month, 1, 0),
    })),
    recurringIncomes: [],
    transfers: [],
    ledger: [{ id: "sample-lent", person: "Dev", amount: 1_500 * RUPEE, kind: "lent", note: "Train tickets", occurredAt: at(m - 1, 15), createdAt: at(m - 1, 15) }],
    loans: [{
      id: "sample-loan", name: "Scooter loan", lender: "Bank", principal: 80_000 * RUPEE, ratePct: 11, months: 24, emi, firstDueAt: at(m - 8, EMI_DAY), category: "transport",
      account: "Savings account", autoLog: true, lastLoggedMonth: added(EMI_DAY), createdAt: at(m - 8, EMI_DAY),
    }],
    settings: { onboarded: true, monthlyBudget: BUDGET, monthlyIncome: SALARY, defaultAccount: "UPI", currency: "INR" },
  };
}
