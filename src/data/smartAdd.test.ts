import { beforeEach, describe, expect, it } from "vitest";
import { parseExpense } from "../core/smartParser";
import { draftFrom, saveDrafts } from "./smartAdd";
import {
  deleteAccount, deleteExpense, deleteIncome, deleteLedgerEntry, getState, saveAccount, saveLedgerEntry, setSettings, type Account,
} from "./store";

const now = new Date(2026, 11, 14, 18);
const draft = (text: string) => draftFrom(parseExpense(text, now)!, getState());
const account = (id: string, name: string, kind: Account["kind"]) => saveAccount({ id, name, kind, balance: 0, order: 0, updatedAt: 1 });

beforeEach(() => {
  const s = getState();
  s.accounts.forEach((a) => deleteAccount(a.id)); s.expenses.forEach((e) => deleteExpense(e.id, false));
  s.incomes.forEach((x) => deleteIncome(x.id, false)); s.ledger.forEach((l) => deleteLedgerEntry(l.id, false));
  setSettings({ defaultAccount: "UPI" });
});

describe("the account", () => {
  it("puts a debit card payment on the bank account, never on a credit card", () => {
    account("b", "HDFC Bank", "bank"); account("c", "HDFC Regalia", "card");
    expect(draft("groceries 850 debit card").account).toBe("HDFC Bank");
    expect(draft("groceries 850 hdfc card").account).toBe("HDFC Regalia");
    expect(draft("450 swiggy hdfc regalia")).toMatchObject({ account: "HDFC Regalia", name: "Swiggy" });
  });
  it("picks the bank a debit card names when there are two", () => {
    account("b", "HDFC", "bank"); account("i", "ICICI", "bank");
    expect(draft("groceries 850 icici debit card").account).toBe("ICICI");
    expect(draft("groceries 850 debit card").account).toBe("Debit card");
  });
  it("puts income in the bank account, not on the method you spend with", () => {
    account("b", "HDFC", "bank");
    expect(draft("salary 85k credited").account).toBe("HDFC");
    expect(draft("lunch 300").account).toBe("UPI");
  });
});

describe("saving", () => {
  it("saves a salary as income, and undoes it", () => {
    const undo = saveDrafts([draft("salary 85k credited"), draft("auto 120")]);
    expect(getState().incomes).toMatchObject([{ amount: 8_500_000, source: "Salary" }]);
    expect(getState().expenses).toMatchObject([{ amount: 12_000, merchant: "", note: "Auto" }]);
    undo();
    expect([getState().incomes, getState().expenses]).toEqual([[], []]);
  });

  it("takes money from someone who owes you as paying you back", () => {
    saveLedgerEntry({ id: "l", person: "Ravi", amount: 80_000, kind: "lent", note: "", occurredAt: 1, createdAt: 1 });
    const d = draft("received 500 from ravi");
    expect(d.paysBack).toBe("Ravi");
    saveDrafts([d]);
    expect(getState().incomes).toEqual([]);
    expect(getState().ledger[0]).toMatchObject({ person: "Ravi", amount: -50_000, kind: "settled" });
    expect(draft("received 500 from meera").paysBack).toBeUndefined();
  });

  it("keeps the split, tags and date of an expense", () => {
    saveDrafts([draft("dinner 2400 split 3 on 5 dec #goa")]);
    expect(getState().expenses[0]).toMatchObject({ splitWays: 3, tags: ["goa"], occurredAt: new Date(2026, 11, 5, 18).getTime() });
  });
});
