import { isCustomId, resolveCategories, type Category } from "../core/categories";
import { sanitizeRules } from "../core/rules";
import { isCurrency } from "../core/money";
import { isLang } from "../i18n";
import type { LedgerKind } from "../core/people";
import { readHomeCards } from "../core/homeCards";
import { readBudgetHistory } from "../core/safeToSpend";
import { readMethodAccounts, readMissed, readScheduledTransfers, readSubcategories } from "./store";
import type {
  Account, AccountKind, Bill, CategoryBudget, Chip, Expense, Goal, Income, LedgerEntry, Loan, RecurringIncome, Settings, Source, SplitGroup, Transfer,
} from "./store";

/** Checks a backup file completely before anything on the device is replaced. Pure: no storage access. */

export const BACKUP_VERSION = 1;

export interface Backup {
  exportedAt: string | null;
  expenses: Expense[];
  chips: Chip[];
  budgets: CategoryBudget[];
  bills: Bill[];
  accounts: Account[];
  goals: Goal[];
  incomes: Income[];
  recurringIncomes: RecurringIncome[];
  transfers: Transfer[];
  ledger: LedgerEntry[];
  loans: Loan[];
  settings: Partial<Settings>;
  /** Rows outside expenses that were unreadable and left out. */
  skipped: number;
}

export class BackupError extends Error {}

const SOURCES: Source[] = ["manual", "smart", "shortcut", "capture", "receipt", "recurring", "import"];
const KINDS: AccountKind[] = ["bank", "card", "cash", "investment"];
const LEDGER_KINDS: LedgerKind[] = ["lent", "borrowed", "settled"];

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const bool = (v: unknown) => v === true;
const paise = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : null);
const int = (v: unknown, fallback: number) => (Number.isSafeInteger(v) ? (v as number) : fallback);
const time = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const id = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

function expense(r: unknown, i: number, category: (v: unknown) => Category): Expense {
  const where = `Expense ${i + 1} in this file`;
  if (!isRow(r)) throw new BackupError(`${where} is unreadable.`);
  const rowId = id(r.id), amount = paise(r.amount), occurredAt = time(r.occurredAt);
  if (!rowId) throw new BackupError(`${where} has no ID.`);
  if (amount === null) throw new BackupError(`${where} has no valid amount.`);
  if (occurredAt === null) throw new BackupError(`${where} has no valid date.`);
  return {
    id: rowId, amount, occurredAt,
    merchant: str(r.merchant), note: str(r.note), category: category(r.category), account: str(r.account),
    createdAt: time(r.createdAt) ?? occurredAt,
    source: SOURCES.includes(r.source as Source) ? (r.source as Source) : "import",
    pending: bool(r.pending), splitWays: Math.max(int(r.splitWays, 1), 1), splitWith: str(r.splitWith),
    exclude: bool(r.exclude), recurring: bool(r.recurring),
    ...(str(r.paidBy).trim() ? { paidBy: str(r.paidBy).trim() } : {}),
    ...(id(r.group) ? { group: r.group as string } : {}),
    ...readShares(r.myShare, r.shares, amount),
    ...(isRow(r.fx) && isCurrency(r.fx.currency) && paise(r.fx.amount) && typeof r.fx.rate === "number" && r.fx.rate > 0
      ? { fx: { currency: r.fx.currency as string, amount: r.fx.amount as number, rate: r.fx.rate } } : {}),
    ...(str(r.sub).trim() ? { sub: str(r.sub).trim().slice(0, 30) } : {}),
    ...(id(r.emiLoan) ? { emiLoan: r.emiLoan as string } : {}),
    ...(typeof r.inBalance === "boolean" ? { inBalance: r.inBalance } : {}),
    ...(Array.isArray(r.tags) && r.tags.some((t) => typeof t === "string")
      ? { tags: [...new Set(r.tags.filter((t): t is string => typeof t === "string").map((t) => t.toLowerCase().slice(0, 30)))] } : {}),
  };
}

function optionalRows<T>(list: unknown, read: (r: Row) => T | null): { rows: T[]; skipped: number } {
  if (list === undefined) return { rows: [], skipped: 0 };
  if (!Array.isArray(list)) return { rows: [], skipped: 1 };
  const rows = list.map((r) => (isRow(r) ? read(r) : null)).filter((r): r is T => r !== null);
  return { rows, skipped: list.length - rows.length };
}

/** Last row wins when a file lists the same ID twice. */
const uniqueBy = <T,>(rows: T[], key: (r: T) => string) => [...new Map(rows.map((r) => [key(r), r])).values()];

export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError("This file isn't a Tally backup. Choose a file named like tally-backup-2026-10-24.json.");
  }
  if (isRow(data) && data.app === "tally" && data.protected !== undefined) {
    throw new BackupError("This backup has a password. Open it with Restore and enter the password.");
  }
  if (!isRow(data) || data.app !== "tally" || !Array.isArray(data.expenses)) {
    throw new BackupError("This file isn't a Tally backup. Choose a file named like tally-backup-2026-10-24.json.");
  }
  if (typeof data.version === "number" && data.version > BACKUP_VERSION) {
    throw new BackupError("This backup was made by a newer version of Tally. Reload Tally to update it, then restore again.");
  }

  // The file's own categories come first: its expenses may use ones the user added.
  const s = isRow(data.settings) ? data.settings : {};
  const defs = resolveCategories(s.categories);
  const known = new Set(defs.map((d) => d.id));
  const category = (v: unknown): Category => (typeof v === "string" && known.has(v) ? v : "other");

  const expenses = uniqueBy(data.expenses.map((r, i) => expense(r, i, category)), (e) => e.id);
  const chips = optionalRows<Chip>(data.chips, (r) => {
    const rowId = id(r.id), amount = paise(r.amount);
    return rowId && amount && str(r.title) ? { id: rowId, title: str(r.title), amount, category: category(r.category), order: int(r.order, 0) } : null;
  });
  const budgets = optionalRows<CategoryBudget>(data.budgets, (r) => {
    const limit = paise(r.limit);
    if (typeof r.category !== "string" || !known.has(r.category) || !limit) return null;
    return { category: r.category, limit, ...(r.period === "week" || r.period === "year" ? { period: r.period } : {}) };
  });
  const bills = optionalRows<Bill>(data.bills, (r) => {
    const rowId = id(r.id), amount = paise(r.amount), day = int(r.day, 0);
    if (!rowId || !amount || !str(r.name) || day < 1 || day > 31) return null;
    return {
      id: rowId, name: str(r.name), amount, prevAmount: paise(r.prevAmount) ?? amount, day, category: category(r.category),
      account: str(r.account), isSubscription: bool(r.isSubscription), autoLog: bool(r.autoLog), lastLoggedMonth: str(r.lastLoggedMonth),
      ...(r.every === "week" || r.every === "year" ? { every: r.every } : {}),
      ...(Number.isInteger(r.weekday) && (r.weekday as number) >= 0 && (r.weekday as number) <= 6 ? { weekday: r.weekday as number } : {}),
      ...(Number.isInteger(r.month) && (r.month as number) >= 0 && (r.month as number) <= 11 ? { month: r.month as number } : {}),
      ...(time(r.cancelledAt) ? { cancelledAt: time(r.cancelledAt)! } : {}),
      ...readMissed(r.missed),
    };
  });
  const accounts = optionalRows<Account>(data.accounts, (r) => {
    const rowId = id(r.id);
    if (!rowId || !str(r.name) || !KINDS.includes(r.kind as AccountKind) || !Number.isSafeInteger(r.balance)) return null;
    const history = isRow(r.history)
      ? Object.fromEntries(Object.entries(r.history).filter(([k, v]) => /^\d{4}-\d{2}$/.test(k) && Number.isSafeInteger(v)) as [string, number][])
      : undefined;
    const dayOk = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 31;
    return { id: rowId, name: str(r.name), kind: r.kind as AccountKind, balance: r.balance as number, order: int(r.order, 0), updatedAt: time(r.updatedAt) ?? Date.now(),
      ...(history ? { history } : {}),
      ...(r.tracked === true ? { tracked: true } : {}),
      ...(time(r.balanceSetAt) ? { balanceSetAt: time(r.balanceSetAt)! } : {}),
      ...(isCurrency(r.currency) ? { currency: r.currency } : {}),
      ...(dayOk(r.statementDay) ? { statementDay: r.statementDay as number } : {}),
      ...(dayOk(r.dueDay) ? { dueDay: r.dueDay as number } : {}),
      ...(paise(r.limit) ? { limit: r.limit as number } : {}),
      ...(id(r.payFrom) ? { payFrom: r.payFrom as string } : {}),
      ...(r.autoPay === true ? { autoPay: true } : {}),
      ...(time(r.autoPaySince) ? { autoPaySince: time(r.autoPaySince)! } : {}),
      ...(/^\d{4}-\d{1,2}-\d{1,2}$/.test(str(r.autoPaid)) ? { autoPaid: str(r.autoPaid) } : {}),
      ...(Number.isSafeInteger(r.invested) && (r.invested as number) >= 0 ? { invested: r.invested as number, investedAt: time(r.investedAt) ?? 0 } : {}) };
  });
  const goals = optionalRows<Goal>(data.goals, (r) => {
    const rowId = id(r.id), target = paise(r.target);
    if (!rowId || !target || !str(r.name)) return null;
    return { id: rowId, name: str(r.name), target, saved: Math.max(int(r.saved, 0), 0), deadline: time(r.deadline) };
  });

  // Backups from before income entries existed simply have none.
  const incomes = optionalRows<Income>(data.incomes, (r) => {
    const rowId = id(r.id), amount = paise(r.amount), receivedAt = time(r.receivedAt);
    if (!rowId || !amount || receivedAt === null) return null;
    return { id: rowId, amount, receivedAt, source: str(r.source), note: str(r.note), account: str(r.account), createdAt: time(r.createdAt) ?? receivedAt,
      ...(r.imported === true ? { imported: true } : {}), ...(typeof r.inBalance === "boolean" ? { inBalance: r.inBalance } : {}) };
  });

  const recurringIncomes = optionalRows<RecurringIncome>(data.recurringIncomes, (r) => {
    const rowId = id(r.id), amount = paise(r.amount), day = int(r.day, 0);
    if (!rowId || !amount || day < 1 || day > 31) return null;
    return { id: rowId, amount, day, source: str(r.source), account: str(r.account), note: str(r.note),
      autoLog: r.autoLog !== false, lastLoggedMonth: str(r.lastLoggedMonth), ...readMissed(r.missed) };
  });

  const transfers = optionalRows<Transfer>(data.transfers, (r) => {
    const rowId = id(r.id), fromId = id(r.fromId), toId = id(r.toId), amount = paise(r.amount), occurredAt = time(r.occurredAt);
    if (!rowId || !fromId || !toId || fromId === toId || !amount || occurredAt === null) return null;
    return { id: rowId, fromId, toId, fromName: str(r.fromName), toName: str(r.toName), amount, note: str(r.note), occurredAt,
      createdAt: time(r.createdAt) ?? occurredAt };
  });

  const ledger = optionalRows<LedgerEntry>(data.ledger, (r) => {
    const rowId = id(r.id), occurredAt = time(r.occurredAt), person = str(r.person).trim();
    if (!rowId || !person || !Number.isSafeInteger(r.amount) || r.amount === 0 || occurredAt === null
      || !LEDGER_KINDS.includes(r.kind as LedgerKind)) return null;
    return { id: rowId, person, amount: r.amount as number, kind: r.kind as LedgerKind, note: str(r.note), occurredAt,
      createdAt: time(r.createdAt) ?? occurredAt, ...(str(r.account).trim() ? { account: str(r.account).trim() } : {}),
      ...(typeof r.inBalance === "boolean" ? { inBalance: r.inBalance } : {}), ...(id(r.group) ? { group: r.group as string } : {}) };
  });

  const loans = optionalRows<Loan>(data.loans, (r) => {
    const rowId = id(r.id), principal = paise(r.principal), emi = paise(r.emi), months = int(r.months, 0), firstDueAt = time(r.firstDueAt);
    const ratePct = typeof r.ratePct === "number" && r.ratePct >= 0 && r.ratePct < 100 ? r.ratePct : null;
    if (!rowId || !str(r.name) || !principal || !emi || months < 1 || months > 600 || firstDueAt === null || ratePct === null) return null;
    return { id: rowId, name: str(r.name), lender: str(r.lender), principal, ratePct, months, emi, firstDueAt,
      category: category(r.category), account: str(r.account), autoLog: bool(r.autoLog), lastLoggedMonth: str(r.lastLoggedMonth),
      createdAt: time(r.createdAt) ?? firstDueAt, ...(id(r.fromExpense) ? { fromExpense: r.fromExpense as string } : {}), ...readMissed(r.missed) };
  });

  const settings: Partial<Settings> = {};
  if (typeof s.onboarded === "boolean") settings.onboarded = s.onboarded;
  if (Number.isSafeInteger(s.monthlyBudget) && (s.monthlyBudget as number) >= 0) settings.monthlyBudget = s.monthlyBudget as number;
  if (Number.isSafeInteger(s.reserve) && (s.reserve as number) >= 0) settings.reserve = s.reserve as number;
  Object.assign(settings, readBudgetHistory(s.budgetHistory), readHomeCards(s.homeCards));
  if (Number.isSafeInteger(s.monthlyIncome) && (s.monthlyIncome as number) >= 0) settings.monthlyIncome = s.monthlyIncome as number;
  if (typeof s.defaultAccount === "string" && s.defaultAccount) settings.defaultAccount = s.defaultAccount;
  if (isCurrency(s.currency)) settings.currency = s.currency;
  if (isLang(s.language)) settings.language = s.language;
  if (typeof s.payName === "string") settings.payName = s.payName.slice(0, 60);
  if (typeof s.upiId === "string") settings.upiId = s.upiId.slice(0, 100);
  if (Number.isInteger(s.monthStartDay) && (s.monthStartDay as number) >= 1 && (s.monthStartDay as number) <= 28) settings.monthStartDay = s.monthStartDay as number;
  if (isRow(s.subcategories)) settings.subcategories = readSubcategories(s.subcategories);
  if (Array.isArray(s.scheduledTransfers)) settings.scheduledTransfers = readScheduledTransfers(s.scheduledTransfers);
  if (typeof s.lockAfter === "number" && [0, 1, 5, 15, 60].includes(s.lockAfter)) settings.lockAfter = s.lockAfter;
  if (isRow(s.methodAccounts)) settings.methodAccounts = readMethodAccounts(s.methodAccounts);
  if (Array.isArray(s.groups)) settings.groups = readGroups(s.groups);
  if (Array.isArray(s.rules)) settings.rules = sanitizeRules(s.rules).filter((r) => known.has(r.category));
  if (Array.isArray(s.dismissedRecurring)) settings.dismissedRecurring = s.dismissedRecurring.filter((k): k is string => typeof k === "string").slice(-200);
  // Only what differs from the built-ins is kept, in the checked form.
  if (Array.isArray(s.categories)) settings.categories = defs.filter((d) => isCustomId(d.id) || (s.categories as unknown[]).some((c) => isRow(c) && c.id === d.id));

  return {
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : null,
    expenses,
    chips: uniqueBy(chips.rows, (r) => r.id),
    budgets: uniqueBy(budgets.rows, (r) => r.category),
    bills: uniqueBy(bills.rows, (r) => r.id),
    accounts: uniqueBy(accounts.rows, (r) => r.id),
    goals: uniqueBy(goals.rows, (r) => r.id),
    incomes: uniqueBy(incomes.rows, (r) => r.id),
    recurringIncomes: uniqueBy(recurringIncomes.rows, (r) => r.id),
    transfers: uniqueBy(transfers.rows, (r) => r.id),
    ledger: uniqueBy(ledger.rows, (r) => r.id),
    loans: uniqueBy(loans.rows, (r) => r.id),
    settings,
    skipped: chips.skipped + budgets.skipped + bills.skipped + accounts.skipped + goals.skipped + incomes.skipped + recurringIncomes.skipped
      + transfers.skipped + ledger.skipped + loans.skipped,
  };
}

/** Groups from a backup: each needs an ID and a name; members are trimmed, de-duplicated names. */
export function readGroups(list: unknown[]): SplitGroup[] {
  const out: SplitGroup[] = [];
  for (const r of list.slice(0, 100)) {
    if (!isRow(r) || !id(r.id) || !str(r.name).trim() || out.some((g) => g.id === r.id)) continue;
    const members = Array.isArray(r.members) ? r.members.filter((m): m is string => typeof m === "string").map((m) => m.trim().slice(0, 40)).filter(Boolean) : [];
    out.push({ id: r.id as string, name: str(r.name).trim().slice(0, 40), members: members.filter((m, i) => members.findIndex((x) => x.toLowerCase() === m.toLowerCase()) === i).slice(0, 50),
      createdAt: time(r.createdAt) ?? 0 });
  }
  return out;
}

/** An unequal split from a backup, kept only when it adds up to no more than the expense. */
export function readShares(myShare: unknown, shares: unknown, amount: number): { myShare?: number; shares?: Record<string, number> } {
  if (!Number.isSafeInteger(myShare) || (myShare as number) < 0 || !isRow(shares)) return {};
  const list = Object.entries(shares).filter(([n, v]) => n.trim() && Number.isSafeInteger(v) && (v as number) >= 0).slice(0, 50) as [string, number][];
  if (!list.length || list.reduce((t, [, v]) => t + v, myShare as number) > amount) return {};
  return { myShare: myShare as number, shares: Object.fromEntries(list.map(([n, v]) => [n.trim().slice(0, 40), v])) };
}
