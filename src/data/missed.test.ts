import { beforeEach, describe, expect, it } from "vitest";
import { duesSince, dueInPeriod, nextDueDate } from "../core/schedule";
import {
  addExpense, addMissed, deleteTransfer, getState, missedDues, restartBill, runDue, saveAccount, saveBill, saveLoan, saveRecurringIncome, saveScheduledTransfer,
  deleteBill, deleteLoan, deleteRecurringIncome, deleteScheduledTransfer, deleteAccount, deleteExpense, deleteIncome,
  type Account, type Bill, type Loan,
} from "./store";

const at = (m: number, d: number, h = 10, y = 2026) => new Date(y, m - 1, d, h);
const iso = (d: Date | number) => new Date(d).toLocaleDateString("en-CA");
const bill = (over: Partial<Bill> = {}): Bill => ({
  id: "rent", name: "Rent", amount: 1_500_000, prevAmount: 1_500_000, day: 5, category: "bills", account: "UPI",
  isSubscription: false, autoLog: true, lastLoggedMonth: "2026-09", ...over,
});
const account = (over: Partial<Account>): Account => ({ id: "bank", name: "HDFC", kind: "bank", balance: 10_000_000, order: 0, updatedAt: at(9, 1).getTime(), tracked: true, ...over });
const dates = () => missedDues().map((m) => iso(m.at));

beforeEach(() => {
  const s = getState();
  s.bills.forEach((b) => deleteBill(b.id)); s.loans.forEach((l) => deleteLoan(l.id)); s.recurringIncomes.forEach((r) => deleteRecurringIncome(r.id));
  s.settings.scheduledTransfers.forEach((t) => deleteScheduledTransfer(t.id)); s.accounts.forEach((a) => deleteAccount(a.id));
  s.transfers.forEach((t) => deleteTransfer(t.id, false)); s.expenses.forEach((e) => deleteExpense(e.id, false)); s.incomes.forEach((x) => deleteIncome(x.id, false));
});

describe("due dates", () => {
  it("puts the 31st on the last day of shorter months", () => {
    expect([2, 4, 12].map((m) => iso(dueInPeriod({ day: 31 }, at(m, 1))))).toEqual(["2026-02-28", "2026-04-30", "2026-12-31"]);
    expect(iso(dueInPeriod({ day: 30 }, at(2, 1, 10, 2028)))).toBe("2028-02-29");
    expect(iso(dueInPeriod({ day: 29, every: "year", month: 1 }, at(6, 1)))).toBe("2026-02-28");
  });
  it("moves on from a short month to the right day of the next", () => {
    expect(iso(nextDueDate({ day: 31 }, at(2, 28, 23)))).toBe("2026-02-28");
    expect(iso(nextDueDate({ day: 31 }, at(3, 1)))).toBe("2026-03-31");
    expect(iso(nextDueDate({ day: 31 }, new Date(2026, 4, 1)))).toBe("2026-05-31");
    expect(iso(nextDueDate({ day: 5 }, at(12, 20)))).toBe("2027-01-05");
  });
  it("lists every due date since the last one added", () => {
    expect(duesSince({ day: 5 }, "2026-09", at(12, 14)).map(iso)).toEqual(["2026-10-05", "2026-11-05", "2026-12-05"]);
    expect(duesSince({ day: 20 }, "2026-09", at(12, 14)).map(iso)).toEqual(["2026-10-20", "2026-11-20"]);
    expect(duesSince({ day: 1, every: "week", weekday: 1 }, "w2026-11-23", at(12, 14)).map(iso)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14"]);
    expect(duesSince({ day: 1, every: "year", month: 2 }, "2024", at(12, 14)).map(iso)).toEqual(["2025-03-01", "2026-03-01"]);
  });
  it("starts with this period when nothing was ever added, so a new bill has no past", () => {
    expect(duesSince({ day: 5 }, "", at(12, 14)).map(iso)).toEqual(["2026-12-05"]);
    expect(duesSince({ day: 20 }, "", at(12, 14))).toEqual([]);
  });
});

describe("coming back after a break", () => {
  it("adds this month's bill and asks about the months in between", () => {
    saveBill(bill());
    runDue(at(12, 14));
    expect(getState().expenses.map((e) => e.id)).toEqual(["bill-rent-2026-12"]);
    expect(dates()).toEqual(["2026-10-05", "2026-11-05"]);
    runDue(at(12, 14)); // opening again changes nothing
    expect(dates()).toEqual(["2026-10-05", "2026-11-05"]);
  });

  it("keeps what's already waiting when another month is missed", () => {
    saveBill(bill());
    runDue(at(11, 14));
    expect(dates()).toEqual(["2026-10-05"]);
    runDue(at(12, 14, 10, 2026));
    expect(dates()).toEqual(["2026-10-05"]);
    runDue(at(2, 14, 10, 2027));
    expect(dates()).toEqual(["2026-10-05", "2027-01-05"]);
  });

  it("adds the ones the person ticks, on their dates, and forgets the rest", () => {
    saveBill(bill());
    runDue(at(12, 14));
    addMissed(["bill-rent-2026-10"]);
    expect(getState().expenses.map((e) => [e.id, iso(e.occurredAt)])).toEqual([["bill-rent-2026-12", "2026-12-05"], ["bill-rent-2026-10", "2026-10-05"]]);
    expect(missedDues()).toEqual([]);
    expect(getState().bills[0].lastLoggedMonth).toBe("2026-12");
    runDue(at(12, 15));
    expect(missedDues()).toEqual([]);
  });

  it("can be undone in one tap", () => {
    saveBill(bill());
    runDue(at(12, 14));
    const undo = addMissed(["bill-rent-2026-10"]);
    undo();
    expect(getState().expenses.map((e) => e.id)).toEqual(["bill-rent-2026-12"]);
    expect(dates()).toEqual(["2026-10-05", "2026-11-05"]);
  });

  it("points out one that looks logged by hand", () => {
    addExpense({ id: "hand", amount: 1_500_000, merchant: "Rent", category: "bills", source: "manual", occurredAt: at(10, 7).getTime() });
    saveBill(bill());
    runDue(at(12, 14));
    expect(missedDues().map((m) => m.alreadyLogged)).toEqual([true, false]);
  });

  it("covers salary, EMIs and repeating transfers", () => {
    saveAccount(account({})); saveAccount(account({ id: "sip", name: "Index fund", kind: "investment", tracked: false }));
    saveRecurringIncome({ id: "pay", source: "Salary", amount: 8_500_000, day: 1, account: "HDFC", note: "", autoLog: true, lastLoggedMonth: "2026-09" });
    saveLoan({ id: "car", name: "Car", lender: "", principal: 50_000_000, ratePct: 9, months: 48, emi: 1_250_000, firstDueAt: at(8, 7).getTime(), category: "bills", account: "HDFC", autoLog: true, lastLoggedMonth: "2026-09", createdAt: at(8, 1).getTime() } as Loan);
    saveScheduledTransfer({ id: "s1", fromId: "bank", toId: "sip", amount: 500_000, day: 10, note: "SIP", lastLoggedMonth: "2026-09" });
    runDue(at(12, 14));
    const missed = missedDues();
    expect(missed.map((m) => `${m.kind} ${iso(m.at)}`)).toEqual([
      "income 2026-10-01", "emi 2026-10-07", "transfer 2026-10-10", "income 2026-11-01", "emi 2026-11-07", "transfer 2026-11-10",
    ]);
    addMissed(missed.map((m) => m.key));
    expect(getState().incomes).toHaveLength(3);
    expect(getState().expenses).toHaveLength(3);
    expect(getState().transfers).toHaveLength(3);
  });

  it("takes one from before the account's balance was entered as already in that balance", () => {
    saveAccount(account({ updatedAt: at(10, 20).getTime() }));
    saveBill(bill({ account: "HDFC" }));
    runDue(at(12, 14));
    addMissed(["bill-rent-2026-10", "bill-rent-2026-11"]);
    const by = Object.fromEntries(getState().expenses.map((e) => [e.id, e.inBalance]));
    expect(by).toEqual({ "bill-rent-2026-10": true, "bill-rent-2026-11": undefined, "bill-rent-2026-12": undefined });
  });

  it("asks nothing about a bill that was cancelled, by hand, or just switched to automatic", () => {
    saveBill(bill({ id: "gone", cancelledAt: at(10, 1).getTime() }));
    saveBill(bill({ id: "hand", autoLog: false }));
    runDue(at(12, 14));
    expect(missedDues()).toEqual([]);
    saveBill(bill({ id: "hand", autoLog: true }), at(12, 14));
    restartBill(getState().bills.find((b) => b.id === "gone")!, at(12, 14));
    runDue(at(12, 14));
    expect(missedDues()).toEqual([]);
    expect(getState().expenses.map((e) => e.id)).toEqual(["bill-hand-2026-12"]);
  });
});

describe("a card that pays itself", () => {
  const card = (over: Partial<Account> = {}) => account({ id: "card", name: "Regalia", kind: "card", balance: 0, statementDay: 15, dueDay: 2, payFrom: "bank", autoPay: true, ...over });
  const spend = () => addExpense({ id: "tv", amount: 2_000_000, merchant: "TV", category: "shopping", account: "Regalia", source: "manual", occurredAt: at(11, 10).getTime() });

  it("is recorded on its due date even when Tally is opened later", () => {
    saveAccount(account({})); saveAccount(card(), at(11, 1)); spend();
    runDue(at(12, 3));
    expect(getState().transfers.map((t) => [t.id, t.amount, iso(t.occurredAt)])).toEqual([["cardpay-card-2026-12-2", 2_000_000, "2026-12-02"]]);
  });
  it("isn't added again after the person deletes it", () => {
    saveAccount(account({})); saveAccount(card(), at(11, 1)); spend();
    runDue(at(12, 3));
    deleteTransfer("cardpay-card-2026-12-2", false);
    runDue(at(12, 4));
    expect(getState().transfers).toEqual([]);
  });
  it("leaves alone a bill that was overdue before auto-pay was switched on", () => {
    saveAccount(account({})); saveAccount(card({ autoPay: false })); spend();
    saveAccount(card(), at(12, 3));
    runDue(at(12, 4));
    expect(getState().transfers).toEqual([]);
  });
});
