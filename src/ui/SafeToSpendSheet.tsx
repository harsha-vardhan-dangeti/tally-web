import { useMemo } from "react";
import { budgetSnapshot, commitments, freeMoney, missedDues, useTally } from "../data/store";
import { dueInPeriod } from "../core/schedule";
import { monthKey } from "../core/budget";
import { formatMoney } from "../core/money";
import { dateLocale, t } from "../i18n";
import { Sheet } from "./components";

function Line({ label, value, strong, minus }: { label: string; value: number; strong?: boolean; minus?: boolean }) {
  return (
    <div className="row between gap12 small">
      <span className={strong ? "t-strong" : "t-muted"}>{label}</span>
      <span className={`num${strong ? " t-strong" : ""}`}>{minus && value > 0 ? "−" : ""}{formatMoney(value)}</span>
    </div>
  );
}

/** How today's figure was worked out, line by line, and what it doesn't know. */
export function SafeToSpendSheet({ open, onClose, onSettings }: { open: boolean; onClose: () => void; onSettings: () => void }) {
  const s = useTally();
  const now = new Date();
  const v = useMemo(() => (open ? { snap: budgetSnapshot(s), due: commitments(s).due, money: freeMoney(s) } : null), [open, s]);
  if (!v) return null;
  const { snap, due, money } = v;
  const day = (at: number) => new Date(at).toLocaleDateString(dateLocale(), { day: "numeric", month: "short" });
  const everydayToday = snap.spentToday - snap.billsPaidToday;
  const before = snap.spent - snap.billsPaid - everydayToday;
  const everyday = snap.budget - snap.billsPaid - before - snap.due - snap.reserve;
  const expected = s.recurringIncomes.filter((r) => r.lastLoggedMonth !== monthKey(now) && dueInPeriod({ day: r.day }, now) > now);
  const missed = missedDues(s).length, pending = s.expenses.filter((e) => e.pending).length;
  const gaps = [
    !money ? t("Your bank and cash balances aren't all kept up to date, so this goes by your budget only. Turn on “Update from my expenses and income” for each in Accounts.") : "",
    missed ? t("{n} repeating entries from while you were away aren't confirmed yet.", { n: missed }) : "",
    pending ? t("{n} captured payments are waiting in your Inbox and aren't counted.", { n: pending }) : "",
    ...expected.map((r) => t("{amount} from {name} isn't counted until it arrives.", { amount: formatMoney(r.amount), name: r.source || t("Income") })),
  ].filter(Boolean);

  return (
    <Sheet open onClose={onClose} title={t("How is this calculated?")}>
      <div className="card col gap8" style={{ background: "var(--surface-2)" }}>
        <Line label={t("Monthly budget")} value={snap.budget} strong />
        {snap.billsPaid > 0 && <Line label={t("Bills paid this month")} value={snap.billsPaid} minus />}
        <Line label={t("Other spending before today")} value={before} minus />
        {snap.due > 0 && <Line label={t("Bills still to come")} value={snap.due} minus />}
        {snap.reserve > 0 && <Line label={t("Kept aside")} value={snap.reserve} minus />}
        <hr className="rule" />
        <Line label={t("Left for everyday spending")} value={Math.max(everyday, 0)} strong />
        <Line label={t("Shared over {n} days, a day", { n: snap.daysLeft })} value={snap.safePerDay} />
        <Line label={t("Spent today, apart from bills")} value={everydayToday} minus />
        {snap.limitedByMoney && <Line label={t("Free in your accounts, which is less")} value={Math.max(snap.money ?? 0, 0)} />}
        <hr className="rule" />
        <Line label={t("Safe to spend today")} value={snap.leftToday} strong />
      </div>
      {snap.shortBy > 0 && (
        <p className="small t-strong" style={{ margin: 0, color: "var(--danger)" }}>{t("Spending and bills go {amount} past this month's budget.", { amount: formatMoney(snap.shortBy) })}</p>
      )}

      {due.length > 0 && (
        <div className="col gap8">
          <span className="small t-strong">{t("Bills still to come")}</span>
          <div className="card flush divided" style={{ background: "var(--surface-2)" }}>
            {due.map((c) => (
              <div key={c.key} className="list-row">
                <span className="grow col" style={{ minWidth: 0 }}>
                  <span className="small ellipsis">{c.name}</span>
                  <span className="tiny t-muted">{c.at < now.getTime() ? t("Was due {date}, not in your expenses yet", { date: day(c.at) }) : t("Due {date}", { date: day(c.at) })}</span>
                </span>
                <span className="num small">{formatMoney(c.amount)}</span>
              </div>
            ))}
          </div>
          <span className="tiny t-muted">{t("A bill is held back until it's in your expenses, then it counts as spent. It's never counted twice.")}</span>
        </div>
      )}

      {money && (
        <div className="card col gap8" style={{ background: "var(--surface-2)" }}>
          <Line label={t("In your bank and cash")} value={money.inAccounts} strong />
          {money.onCards > 0 && <Line label={t("Owed on cards")} value={money.onCards} minus />}
          {money.bills > 0 && <Line label={t("Bills not paid by card")} value={money.bills} minus />}
          {money.transfers > 0 && <Line label={t("Savings set to go out")} value={money.transfers} minus />}
          {money.reserve > 0 && <Line label={t("Kept aside")} value={money.reserve} minus />}
          <hr className="rule" />
          <Line label={t("Free in your accounts")} value={money.free} strong />
          <span className="tiny t-muted">{t("An estimate from the balances you entered and what you've logged since. Check it against your bank now and then.")}</span>
        </div>
      )}

      {gaps.length > 0 && (
        <div className="col gap4">
          <span className="small t-strong">{t("What this doesn't include")}</span>
          {gaps.map((g) => <span key={g} className="small t-muted">{g}</span>)}
        </div>
      )}
      <button className="btn block" onClick={() => { onClose(); onSettings(); }}>{t("Change the budget or what's kept aside")}</button>
    </Sheet>
  );
}
