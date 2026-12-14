import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addExpense, budgetSnapshot, commitments, deleteAccount, deleteBill, deleteExpense, deleteLoan, deleteScheduledTransfer, freeMoney, getState, logBill,
  saveAccount, saveBill, saveLoan, saveScheduledTransfer, setSettings, type Account, type Bill, type Loan,
} from "./store";
import { parseBackup } from "./backup";

const at = (m: number, d: number, h = 12) => new Date(2026, m - 1, d, h);
const rs = (n: number) => n * 100;
const bill = (over: Partial<Bill> = {}): Bill => ({
  id: "rent", name: "Rent", amount: rs(15_000), prevAmount: rs(15_000), day: 5, category: "bills", account: "UPI", isSubscription: false, autoLog: true, lastLoggedMonth: "2026-11", ...over,
});
const account = (over: Partial<Account>): Account => ({ id: "bank", name: "HDFC", kind: "bank", balance: rs(50_000), order: 0, updatedAt: at(12, 1).getTime(), tracked: true, ...over });
const due = (now: Date) => commitments(getState(), now).due.map((c) => `${c.name} ${new Date(c.at).getDate()}/${new Date(c.at).getMonth() + 1}`);

const clear = () => {
  const s = getState();
  s.bills.forEach((b) => deleteBill(b.id)); s.loans.forEach((l) => deleteLoan(l.id)); s.accounts.forEach((a) => deleteAccount(a.id));
  s.settings.scheduledTransfers.forEach((t) => deleteScheduledTransfer(t.id)); s.expenses.forEach((e) => deleteExpense(e.id, false));
  setSettings({ monthlyBudget: rs(30_000), monthStartDay: 1, reserve: 0, budgetHistory: undefined });
};
beforeEach(clear);
afterEach(clear);

describe("what's still to pay this month", () => {
  it("holds a bill back until it's logged, and never counts it twice", () => {
    saveBill(bill());
    expect(budgetSnapshot(getState(), at(12, 1)).leftToday).toBe(48_387);
    logBill(getState().bills[0], at(12, 5));
    const after = budgetSnapshot(getState(), at(12, 5));
    expect([after.due, after.billsPaid, after.leftToday]).toEqual([0, rs(15_000), Math.floor(rs(15_000) / 27)]);
  });

  it("knows a bill you logged by hand", () => {
    saveBill(bill({ autoLog: false }));
    addExpense({ amount: rs(15_000), merchant: "Rent", category: "bills", source: "manual", occurredAt: at(12, 3).getTime() });
    expect(due(at(12, 4))).toEqual([]);
    expect(budgetSnapshot(getState(), at(12, 3)).billsPaidToday).toBe(rs(15_000));
  });

  it("counts each week, skips cancelled and already paid bills, and keeps an overdue one", () => {
    saveBill(bill({ id: "maid", name: "Maid", amount: rs(500), every: "week", weekday: 1, lastLoggedMonth: "w2026-12-07" }));
    saveBill(bill({ id: "gym", name: "Gym", cancelledAt: at(12, 1).getTime() }));
    saveBill(bill({ id: "net", name: "Wifi", lastLoggedMonth: "2026-12" }));
    saveBill(bill({ id: "late", name: "Water", autoLog: false }));
    expect(due(at(12, 13))).toEqual(["Water 5/12", "Maid 14/12", "Maid 21/12", "Maid 28/12"]);
  });

  it("counts an EMI once, and none after the last", () => {
    const loan: Loan = { id: "car", name: "Car", lender: "", principal: rs(100_000), ratePct: 9, months: 12, emi: rs(9_000), firstDueAt: at(1, 20).getTime(), category: "bills", account: "HDFC", autoLog: true, lastLoggedMonth: "2026-11", createdAt: 1 };
    saveLoan(loan);
    expect(due(at(12, 14))).toEqual(["Car EMI 20/12"]);
    saveLoan({ ...loan, months: 11 });
    expect(due(at(12, 14))).toEqual([]);
  });

  it("follows a month that starts on payday", () => {
    setSettings({ monthStartDay: 25 });
    saveBill(bill({ id: "a", name: "A", day: 28, lastLoggedMonth: "2026-10", autoLog: false }));
    saveBill(bill({ id: "b", name: "B", day: 20, lastLoggedMonth: "2026-11" }));
    saveBill(bill({ id: "c", name: "C", day: 26, lastLoggedMonth: "2026-11" }));
    // 25 Nov to 24 Dec: A was due on 28 Nov and isn't paid; B is due on 20 Dec; C's next is in the month after.
    expect(due(at(12, 14))).toEqual(["A 28/11", "B 20/12"]);
  });

  it("doesn't invent past payments for a bill that was just added", () => {
    setSettings({ monthStartDay: 25 });
    saveBill(bill({ day: 28, lastLoggedMonth: "" }));
    expect(due(at(12, 14))).toEqual([]);
  });
});

describe("the money there is", () => {
  it("is what's in the bank, less cards, bills not on a card, and savings set to go", () => {
    saveAccount(account({})); saveAccount(account({ id: "cash", name: "Cash", kind: "cash", balance: rs(2_000) }));
    saveAccount(account({ id: "card", name: "Regalia", kind: "card", balance: rs(8_000) }));
    saveAccount(account({ id: "mf", name: "Fund", kind: "investment", balance: 0, tracked: false }));
    saveBill(bill({ id: "a", name: "Rent", day: 20, account: "HDFC" })); saveBill(bill({ id: "b", name: "Netflix", amount: rs(649), day: 21, account: "Regalia" }));
    saveScheduledTransfer({ id: "sip", fromId: "bank", toId: "mf", amount: rs(5_000), day: 25, note: "SIP", lastLoggedMonth: "2026-11" });
    setSettings({ reserve: rs(1_000) });
    expect(freeMoney(getState(), at(12, 14))).toMatchObject({ inAccounts: rs(52_000), onCards: rs(8_000), bills: rs(15_000), transfers: rs(5_000), reserve: rs(1_000), free: rs(23_000) });
  });

  it("isn't known while a bank balance isn't kept up to date", () => {
    expect(freeMoney(getState(), at(12, 14))).toBeNull();
    saveAccount(account({})); saveAccount(account({ id: "b2", name: "ICICI", tracked: false }));
    expect(freeMoney(getState(), at(12, 14))).toBeNull();
  });

  it("limits the figure when there's less than the budget allows", () => {
    saveAccount(account({ balance: rs(100) }));
    expect(budgetSnapshot(getState(), at(12, 14))).toMatchObject({ leftToday: rs(100), limitedByMoney: true });
  });
});

describe("a change of budget", () => {
  it("is remembered from this month on, and kept in a backup", () => {
    setSettings({ monthlyBudget: rs(40_000) });
    const { budgetHistory } = getState().settings;
    expect(budgetHistory?.map((b) => b.amount)).toEqual([rs(30_000), rs(40_000)]);
    const back = parseBackup(JSON.stringify({ app: "tally", version: 1, expenses: [], settings: { monthlyBudget: rs(40_000), budgetHistory, reserve: 500 } }));
    expect(back.settings).toMatchObject({ budgetHistory, reserve: 500 });
  });
});
