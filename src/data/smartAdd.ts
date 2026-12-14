import { people, personKey } from "../core/people";
import type { Category } from "../core/categories";
import type { ParsedExpense } from "../core/smartParser";
import {
  addExpense, deleteExpense, deleteIncome, deleteLedgerEntry, isGenericCard, resolveAccount, saveIncome, saveLedgerEntry, uid, type State,
} from "./store";

/** A line typed into Smart add, matched with the person's own accounts, people and subcategories. Each field can be corrected before saving. */
export interface Draft {
  kind: "expense" | "income";
  amount: number;
  /** The shop, or what it was for when no shop was named. For income, where it came from. */
  name: string;
  /** `name` is a shop ("at chutneys"), so what it was for is in `note`. */
  atShop: boolean;
  note: string;
  category: Category;
  sub?: string;
  account: string;
  date: Date;
  splitWays: number;
  splitWith: string[];
  tags: string[];
  /** Someone who owes you money and sent this: it pays that back instead of counting as income. */
  paysBack?: string;
  unsure: ParsedExpense["unsure"];
  choices: number[];
}

type Known = Pick<State, "accounts" | "settings" | "expenses" | "ledger">;

const escape = (s: string) => s.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (w: string) => new RegExp(`\\b${escape(w)}\\b`, "i");

/**
 * An account named in the text is the one it was paid with: its full name ("450 swiggy hdfc regalia"),
 * or with "card" its first word when only one fits ("swiggy hdfc card", "hdfc debit card").
 */
function accountIn(p: ParsedExpense, s: Known): { account: string | null; note: string; merchant: string } {
  const merchant = p.merchant ?? "";
  const debit = p.account === "Debit card";
  if (p.account && !debit && !isGenericCard(p.account, s)) return { account: p.account, note: p.note, merchant };
  const pool = s.accounts.filter((a) => (p.account ? a.kind === (debit ? "bank" : "card") : true));
  const words = `${p.note} ${merchant}`;
  const first = (name: string) => name.trim().split(/\s+/)[0];
  const full = pool.filter((a) => word(a.name).test(words));
  // Only when the text says "card": "500 amazon" is a purchase, not the Amazon Pay card.
  const byFirst = p.account ? pool.filter((a) => first(a.name).length >= 3 && word(first(a.name)).test(words)) : [];
  const hit = full.length === 1 ? { a: full[0], re: word(full[0].name) } : byFirst.length === 1 ? { a: byFirst[0], re: word(first(byFirst[0].name)) } : null;
  if (!hit) return { account: p.account, note: p.note, merchant };
  return { account: hit.a.name, note: p.note.replace(hit.re, " ").replace(/\s+/g, " ").trim(), merchant: merchant.replace(hit.re, "").trim() ? merchant : "" };
}

export function draftFrom(p: ParsedExpense, s: Known): Draft {
  const paid = accountIn(p, s);
  const income = p.kind === "income";
  // Income usually lands in a bank, not on the method you spend with.
  const usual = income ? s.accounts.find((a) => a.kind === "bank")?.name ?? "Bank" : s.settings.defaultAccount;
  const owes = income && p.source ? people(s.expenses, s.ledger).find((x) => x.balance > 0 && x.key === personKey(p.source!)) : undefined;
  return {
    kind: p.kind, amount: p.amount,
    name: income ? p.source ?? "" : paid.merchant || paid.note,
    atShop: !income && !!paid.merchant,
    note: income || paid.merchant ? paid.note : "",
    category: p.category, sub: subIn(p.category, `${p.note} ${p.merchant ?? ""}`, s),
    account: resolveAccount(paid.account ?? usual, s), date: p.date,
    splitWays: p.splitWays, splitWith: p.splitWith, tags: p.tags,
    ...(owes ? { paysBack: owes.name } : {}),
    unsure: p.unsure, choices: p.choices,
  };
}

/** A subcategory named in the text ("coffee 180" with Food → Coffee). */
export const subIn = (category: Category, words: string, s: Pick<State, "settings">) =>
  (s.settings.subcategories[category] ?? []).find((x) => word(x).test(words));

/** Saves each draft as what it is. Returns what undoes it. */
export function saveDrafts(drafts: Draft[]): () => void {
  const undo = drafts.map((d) => {
    const id = uid(), at = d.date.getTime();
    if (d.kind === "income" && d.paysBack) {
      saveLedgerEntry({ id, person: d.paysBack, amount: -d.amount, kind: "settled", note: d.note, occurredAt: at, createdAt: Date.now(), account: d.account });
      return () => deleteLedgerEntry(id, false);
    }
    if (d.kind === "income") {
      saveIncome({ id, amount: d.amount, source: d.name.trim(), note: d.note, account: d.account, receivedAt: at, createdAt: Date.now() });
      return () => deleteIncome(id, false);
    }
    addExpense({
      id, amount: d.amount, category: d.category, merchant: d.atShop ? d.name.trim() : "", note: d.atShop ? d.note : d.name.trim(), account: d.account,
      occurredAt: at, source: "smart", splitWays: d.splitWays, splitWith: d.splitWith.join(", "), tags: d.tags, sub: d.sub,
    });
    return () => deleteExpense(id, false);
  });
  return () => undo.forEach((u) => u());
}
