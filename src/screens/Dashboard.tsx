import { Fragment, useContext, useMemo, useState, type ReactNode } from "react";
import {
  accountsNow, backupOverdueDays, billsIn, budgetSnapshot, budgetSpent, cardActivity, cardLimitUsage, cardSpendByMonth, cardStatus, counts, homeBalance, inMonth, investmentsSummary,
  missedDues, nextDue, recurringSuggestions, unlinkedCardExpenses, unlinkedGroups, useTally, type Account, type Chip, type Expense,
} from "../data/store";
import { DEMO } from "../data/demo";
import { useCloud } from "../data/cloud";
import { homeCards, type HomeCard } from "../core/homeCards";
import { addMonths, dayOfMonth, daysInMonth, monthKey, monthLabel, monthRange } from "../core/budget";
import { people, peopleTotals } from "../core/people";
import { loanStatus } from "../core/loans";
import { dateLocale, t } from "../i18n";
import { categoryMeta, type Category } from "../core/categories";
import { categoryBreakdown, cumulative, insights, monthStats, spendIn } from "../core/analytics";
import { myShareOf } from "../core/smartParser";
import { netWorthSeries, savingsRate } from "../core/reports";
import { formatMoney } from "../core/money";
import { CategoryIcon, Icon } from "../ui/icons";
import { Progress } from "../ui/components";
import { BarList, LegendItem, PaceChart, Sparkline } from "../ui/charts";
import { CardSheet } from "../ui/CardSheet";
import { SafeToSpendSheet } from "../ui/SafeToSpendSheet";
import { MissedSheet } from "../ui/MissedSheet";
import { homeCardTitle, HomeCardsSheet } from "../ui/HomeCardsSheet";
import { LinkAccountsSheet } from "../ui/LinkAccountsSheet";
import { TallyMarks } from "../ui/tally";
import { ProfileButton, ShellContext } from "../ui/ProfileMenu";
import { ChipButton, ChipEditor, ExpenseRowView, greeting } from "./Activity";

export type Destination = "activity" | "reports" | "plan" | "people" | "accounts";

const RECAP_SEEN = "tally:recapSeen";
const HELD_SEEN = "tally:heldBackSeen";
const seenRecap = (key: string) => { try { return localStorage.getItem(RECAP_SEEN) === key; } catch { return false; } };

/** Notices shown before "more": a wall of them hides the one that matters. */
const NOTICES = 2;

/**
 * Home: today's number first, then the ways to add money in and out, then cards in the order the person
 * chose (see core/homeCards.ts). Each card leads to the screen with the detail, and waits until it has some.
 */
export function Home({ onOpen, onAdd, onIncome, onScan, onImport, onSearch, onRecap, onInbox, onSettings, go }: {
  onOpen: (e: Expense) => void; onAdd: (day?: Date) => void; onIncome: () => void; onScan: () => void; onImport: () => void;
  onSearch: () => void; onRecap: () => void; onInbox: () => void; onSettings: () => void; go: (to: Destination) => void;
}) {
  const s = useTally();
  const [chipMenu, setChipMenu] = useState<Chip | null>(null);
  const [newChip, setNewChip] = useState(false);
  const [editChips, setEditChips] = useState(false);
  const [customising, setCustomising] = useState(false);
  const [allNotices, setAllNotices] = useState(false);
  // Someone signed in has a copy in their account, and the demo has nothing to lose.
  const safe = useCloud().user !== null || DEMO;
  const shell = useContext(ShellContext);
  const now = new Date();
  const snap = budgetSnapshot(s, now);
  const days = daysInMonth(now);
  const [start, end] = monthRange(now);

  const month = useMemo(() => inMonth(s.expenses, now).filter((e) => !e.pending), [s.expenses]); // eslint-disable-line react-hooks/exhaustive-deps
  const received = s.incomes.filter((x) => x.receivedAt >= start.getTime() && x.receivedAt < end.getTime()).reduce((t, x) => t + x.amount, 0);
  const income = received || s.settings.monthlyIncome;
  const rate = savingsRate(income, snap.spent);
  // Six beside the main figure on wide screens; four elsewhere.
  const recent = s.expenses.filter((e) => !e.pending).slice(0, 6);
  const found = useMemo(() => recurringSuggestions(s, now.getTime()), [s.expenses, s.bills, s.settings.dismissedRecurring]); // eslint-disable-line react-hooks/exhaustive-deps
  // Insights compare months, so only monthly budgets go in.
  const bills = useMemo(() => billsIn(s, now), [s.expenses, s.bills, s.loans, s.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const note = useMemo(() => insights(s.expenses, now, now, s.settings.monthlyBudget, s.budgets.filter((b) => !b.period || b.period === "month"), bills)[0],
    [s.expenses, s.budgets, s.settings.monthlyBudget, bills]); // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => netWorthSeries(accountsNow(s), now, 6, s.loans), [s.accounts, s.loans, s.expenses, s.incomes, s.ledger]); // eslint-disable-line react-hooks/exhaustive-deps
  const folks = useMemo(() => people(s.expenses, s.ledger), [s.expenses, s.ledger]);
  const owe = peopleTotals(folks);
  const inv = investmentsSummary(s);
  const cards = s.accounts.filter((a) => a.kind === "card");
  const unlinked = unlinkedCardExpenses(s);
  // This month against the same days of last month.
  const stats = useMemo(() => monthStats(s.expenses, now, now, bills), [s.expenses, bills]); // eslint-disable-line react-hooks/exhaustive-deps
  const prevStats = useMemo(() => monthStats(s.expenses, addMonths(now, -1), now), [s.expenses]); // eslint-disable-line react-hooks/exhaustive-deps
  const sameDays = Math.min(stats.elapsed, prevStats.days);
  const prevSame = sameDays > 0 ? cumulative(prevStats.daily)[sameDays - 1] : 0;
  const prevByCat = useMemo(() => {
    const [ps] = monthRange(addMonths(now, -1));
    const m = new Map<Category, number>();
    for (const e of spendIn(s.expenses, ps, new Date(ps.getFullYear(), ps.getMonth(), ps.getDate() + sameDays))) m.set(e.category, (m.get(e.category) ?? 0) + myShareOf(e));
    return m;
  }, [s.expenses, sameDays]); // eslint-disable-line react-hooks/exhaustive-deps
  const monthly = s.budgets.filter((b) => !b.period || b.period === "month");
  const where = categoryBreakdown(s.expenses, now, monthly).filter((c) => c.total > 0).slice(0, 5);
  const otherSpend = stats.total - where.reduce((x, c) => x + c.total, 0);
  const otherBudgets = s.budgets.filter((b) => b.period === "week" || b.period === "year").map((b) => ({ ...b, spent: budgetSpent(b, s, now) }));
  // Card spending this month, and by the same day last month.
  const cardMonths = useMemo(() => cardSpendByMonth(s, 2, now), [s.expenses, s.accounts]); // eslint-disable-line react-hooks/exhaustive-deps
  const cardThis = cardMonths[1]?.spent ?? 0;
  const cardPrev = useMemo(() => {
    const ps = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const cut = new Date(ps.getFullYear(), ps.getMonth(), now.getDate() + 1).getTime();
    return cardSpendByMonth({ ...s, expenses: s.expenses.filter((e) => e.occurredAt < cut) }, 2, now)[0]?.spent ?? 0;
  }, [s.expenses, s.accounts]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cardOpen, setCardOpen] = useState<string | null>(null);
  const [incomeLink, setIncomeLink] = useState(false);
  // Entries logged against "UPI", "Cash" or nothing, once there's an account they could go to.
  const canLink = s.accounts.some((a) => a.kind === "bank" || a.kind === "cash");
  const looseGroups = useMemo(() => (canLink ? unlinkedGroups(s) : []), [s, canLink]);
  const looseCount = looseGroups.reduce((x, g) => x + g.expenses.length + g.incomes.length + g.ledger.length, 0);

  // In the first week of a month, offer last month's recap picture once.
  const lastMonth = addMonths(now, -1);
  const lastKey = monthKey(lastMonth);
  const [recapSeen, setRecapSeen] = useState(() => seenRecap(lastKey));
  const lastMonthCount = useMemo(() => inMonth(s.expenses, lastMonth).filter(counts).length, [s.expenses, lastKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const offerRecap = !DEMO && dayOfMonth(now) <= 7 && lastMonthCount >= 5 && !recapSeen;
  const markRecapSeen = () => { try { localStorage.setItem(RECAP_SEEN, lastKey); } catch { /* storage blocked */ } setRecapSeen(true); };
  const netWorth = series[series.length - 1]?.net ?? 0;
  // Only against a month with account balances recorded: loans alone would make a huge false jump.
  const prevNet = series.length > 1 && series[series.length - 2].assets ? series[series.length - 2].net : null;
  // What net worth is made of; the rows add up to it.
  const latest = series[series.length - 1] ?? { assets: 0, debts: 0, net: 0 };
  const cardOwed = cards.reduce((x, a) => x + Math.max(0, homeBalance(a, s)), 0);
  const worth = [
    { label: t("Bank and cash"), value: latest.assets - inv.value, detail: "" },
    { label: t("Investments"), value: inv.value, detail: inv.withReturns && inv.invested ? `${inv.gain >= 0 ? "+" : "−"}${(Math.abs(inv.gain / inv.invested) * 100).toFixed(1)}%` : "" },
    { label: t("Credit cards"), value: -cardOwed, detail: "" },
    { label: t("Loans"), value: -Math.max(0, latest.debts - cardOwed), detail: "" },
  ].filter((r) => r.value !== 0);

  // Bills and found subscriptions due in the next 14 days.
  const horizon = now.getTime() + 14 * 86_400_000;
  const upcoming = [
    ...s.bills.filter((b) => !b.cancelledAt).map((b) => ({ key: b.id, name: b.name, amount: b.amount, at: nextDue(b, now).getTime(), category: b.category, found: false })),
    ...found.filter((r) => !r.maybeStopped).map((r) => ({ key: r.key, name: r.name, amount: r.amount, at: r.nextAt, category: r.category, found: true })),
    ...s.loans.flatMap((l) => {
      const next = loanStatus(l, now.getTime()).nextDue;
      return next ? [{ key: `loan-${l.id}`, name: `${l.name} EMI`, amount: l.emi, at: next.getTime(), category: l.category, found: false }] : [];
    }),
    ...s.accounts.flatMap((a) => {
      const bill = cardStatus(a, s, now);
      return bill?.due ? [{ key: `card-${a.id}`, name: `${a.name} bill`, amount: bill.due.amount, at: bill.due.date.getTime(), category: "bills", found: false }] : [];
    }),
  ].filter((u) => u.at <= horizon).sort((a, b) => a.at - b.at);
  const upcomingTotal = upcoming.reduce((t, u) => t + u.amount, 0);

  const pending = s.expenses.filter((e) => e.pending).length;
  const missed = missedDues(s).length;
  const [missedOpen, setMissedOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  // Safe to spend used to ignore bills still to come. Say once why the figure is lower.
  const [heldSeen, setHeldSeen] = useState(() => { try { return localStorage.getItem(HELD_SEEN) !== null; } catch { return true; } });
  const markHeldSeen = () => { try { localStorage.setItem(HELD_SEEN, "1"); } catch { /* storage blocked */ } setHeldSeen(true); };
  const explainHeld = !DEMO && snap.hasBudget && snap.due > 0 && !heldSeen;
  const backupDays = safe ? null : backupOverdueDays(s);
  const hour = now.getHours();
  const loggedToday = month.some((e) => new Date(e.occurredAt).toDateString() === now.toDateString());
  const foundMonthly = found.filter((r) => !r.maybeStopped).reduce((t, r) => t + r.monthlyCost, 0);

  // Most urgent first.
  const notices: { key: string; node: ReactNode }[] = [];
  const notice = (key: string, show: boolean, node: ReactNode) => { if (show) notices.push({ key, node }); };
  notice("inbox", pending > 0, (
    <button className="banner" onClick={onInbox}>
      <Icon name="inbox" size={20} />
      <span className="grow">{pending === 1 ? t("1 captured payment to review") : t("{n} captured payments to review", { n: pending })}</span>
      <Icon name="next" size={16} />
    </button>
  ));
  notice("missed", missed > 0, (
    <button className="banner" onClick={() => setMissedOpen(true)}>
      <Icon name="repeat" size={20} />
      <span className="grow">{missed === 1 ? t("1 repeating entry came due while you were away") : t("{n} repeating entries came due while you were away", { n: missed })}</span>
      <Icon name="next" size={16} />
    </button>
  ));
  notice("backup", backupDays !== null, (
    <button className="banner" onClick={onSettings}>
      <Icon name="download" size={20} />
      <span className="grow">{s.settings.lastBackupAt
        ? t("Last backup was {n} days ago. Your data lives only in this browser.", { n: backupDays ?? 0 })
        : t("You haven't backed up yet. Your data lives only in this browser.")}</span>
      <Icon name="next" size={16} />
    </button>
  ));
  notice("held", explainHeld, (
    <div className="banner info">
      <Icon name="info" size={20} />
      <button className="grow" onClick={() => { markHeldSeen(); setHowOpen(true); }}>
        {t("Safe to spend now holds back {amount} for bills still to come, so it's lower than before.", { amount: formatMoney(snap.due) })}
      </button>
      <button className="icon-btn" aria-label={t("Dismiss")} onClick={markHeldSeen}><Icon name="close" size={16} /></button>
    </div>
  ));
  notice("recap", offerRecap, (
    <div className="banner info recap-banner">
      <Icon name="sparkle" size={20} />
      <button className="grow" onClick={() => { markRecapSeen(); shell.openRecapShare("last"); }}>
        {t("Your {month} recap is ready. Share it?", { month: monthLabel(lastMonth, dateLocale()) })}
      </button>
      <button className="icon-btn" aria-label={t("Dismiss")} onClick={markRecapSeen}><Icon name="close" size={16} /></button>
    </div>
  ));
  notice("found", foundMonthly > 0, (
    <button className="banner info" onClick={() => go("plan")}>
      <Icon name="repeat" size={20} />
      <span className="grow">{found.length === 1
        ? t("1 repeating charge found, about {amount} a month. Check it in Plan.", { amount: formatMoney(foundMonthly) })
        : t("{n} repeating charges found, about {amount} a month. Check them in Plan.", { n: found.length, amount: formatMoney(foundMonthly) })}</span>
      <Icon name="next" size={16} />
    </button>
  ));
  notice("today", !loggedToday && hour >= 19 && month.length > 0, (
    <button className="banner info" onClick={() => onAdd()}><Icon name="plus" size={20} /><span className="grow">{t("Anything to log for today?")}</span></button>
  ));
  const shownNotices = allNotices ? notices : notices.slice(0, NOTICES);
  const moreNotices = notices.length - shownNotices.length;

  /** What each card shows, or null while it has nothing to say. */
  const content: Record<HomeCard, ReactNode> = {
    month: stats.count > 0 || received > 0 || prevStats.total > 0 ? (
      <DashCard className="dash-month" title={homeCardTitle("month")} sub={monthLabel(now, dateLocale())} action={t("Reports")} onAction={() => go("reports")}>
        {note && (
          <div className={`dash-note ${note.tone}`}>
            <Icon name={note.tone === "warn" ? "alert" : note.tone === "good" ? "check" : "info"} size={16} />
            <span><strong>{note.title}.</strong> {note.detail}</span>
          </div>
        )}
        <div className="dash-stats">
          <Stat label={t("Spent")} value={formatMoney(stats.total)}
            detail={prevStats.total > 0 && prevSame > 0 ? (Math.abs(stats.total / prevSame - 1) < 0.005 ? t("About the same as by this day last month") : stats.total > prevSame
              ? t("{pct}% more than by this day last month", { pct: Math.round((stats.total / prevSame - 1) * 100) })
              : t("{pct}% less than by this day last month", { pct: Math.round((1 - stats.total / prevSame) * 100) })) : undefined}
            tone={prevSame > 0 && stats.total > prevSame * 1.1 ? "warn" : prevSame > 0 && stats.total < prevSame ? "good" : undefined} />
          <Stat label={received ? t("Income") : t("Expected income")} value={income ? formatMoney(income) : "—"}
            detail={income ? undefined : t("Add income to see what's left")} />
          <Stat label={!income || income >= stats.total ? t("Income minus spending") : t("Overspent")} value={income ? formatMoney(Math.abs(income - stats.total)) : "—"}
            detail={rate !== null && rate > 0 ? t("{n}% saved", { n: Math.round(rate * 100) }) : undefined} tone={income && income < stats.total ? "warn" : undefined} />
          <Stat label={t("A day, on average")} value={formatMoney(stats.dailyAvg)}
            detail={stats.projected !== null && stats.elapsed < stats.days ? t("About {amount} by month end", { amount: formatMoney(stats.projected) }) : undefined} />
        </div>
        {stats.count > 0 && (
          <div className="dash-pace">
            <PaceChart days={stats.days} elapsed={stats.elapsed} current={cumulative(stats.daily)} previous={cumulative(prevStats.daily)}
              budget={snap.hasBudget ? snap.budget : 0} projected={stats.projected} monthName={monthLabel(now, dateLocale())} prevName={monthLabel(addMonths(now, -1), dateLocale())} />
            <div className="viz-legend">
              <LegendItem kind="line" label={monthLabel(now, dateLocale())} />
              {stats.projected !== null && stats.elapsed < stats.days && <LegendItem kind="dash" label={t("Estimate at this pace")} />}
              {prevStats.total > 0 && <LegendItem kind="muted" label={monthLabel(addMonths(now, -1), dateLocale())} />}
              {snap.hasBudget && <LegendItem kind="ref" label={t("Even budget pace")} />}
            </div>
          </div>
        )}
      </DashCard>
    ) : null,

    upcoming: upcoming.length > 0 ? (
      <DashCard title={homeCardTitle("upcoming")} sub={t("{amount} in 14 days", { amount: formatMoney(upcomingTotal) })} action={t("Plan")} onAction={() => go("plan")}>
        <ul className="due-list">
          {upcoming.slice(0, 4).map((u) => {
            const d = new Date(u.at);
            const soon = u.at - now.getTime() < 3 * 86_400_000;
            return (
              <li key={u.key}>
                <span className={`due-date${soon ? " soon" : ""}`}><strong>{d.getDate()}</strong><span>{d.toLocaleDateString(dateLocale(), { month: "short" })}</span></span>
                <span className="grow col">
                  <span className="t-strong ellipsis">{u.name}</span>
                  <span className="tiny t-muted">{u.found ? t("Found in your spending") : categoryMeta(u.category).title}</span>
                </span>
                <span className="num t-strong">{formatMoney(u.amount)}</span>
              </li>
            );
          })}
          {upcoming.length > 4 && <li className="tiny t-muted">{t("and {n} more", { n: upcoming.length - 4 })}</li>}
        </ul>
      </DashCard>
    ) : null,

    where: where.length > 0 || otherBudgets.length > 0 ? (
      <DashCard title={homeCardTitle("where")} sub={prevStats.total > 0 ? t("Against the same days last month") : undefined} action={t("Reports")} onAction={() => go("reports")}>
        {where.length > 0 && (
          <BarList markerLabel={t("budget")} rows={where.map((c) => {
            const before = prevByCat.get(c.category) ?? 0;
            const diff = c.total - before;
            return {
              key: c.category, lead: <CategoryIcon category={c.category} size={32} />, label: categoryMeta(c.category).title, value: c.total, marker: c.limit,
              // How it compares with the same days last month, beside the name; over budget wins.
              flag: c.limit && c.total > c.limit ? <span className="tiny t-strong t-danger">{t("Over budget")}</span>
                : prevStats.total > 0 && diff !== 0 ? <span className={`tiny num ${diff < 0 ? "t-good" : before && diff > before * 0.25 ? "t-warn" : "t-muted"}`}>
                  {diff > 0 ? "▲" : "▼"} {formatMoney(Math.abs(diff))}</span> : undefined,
            };
          })} />
        )}
        {otherSpend > 0 && <span className="tiny t-muted">{t("{amount} in other categories", { amount: formatMoney(otherSpend) })}</span>}
        {otherBudgets.map((b) => <BudgetMini key={b.category} label={`${categoryMeta(b.category).title} · ${b.period === "week" ? t("this week") : t("this year")}`} spent={b.spent} limit={b.limit} />)}
      </DashCard>
    ) : null,

    recent: (
      <DashCard className="dash-recent" title={homeCardTitle("recent")} action={t("All activity")} onAction={() => go("activity")} flush>
        {recent.length === 0 ? (
          <div className="dash-empty">
            <p className="t-muted small flat">{t("Nothing logged yet. Tap a repeat above, or press + to add what you spent.")}</p>
            <button className="btn primary" onClick={() => onAdd()}>{t("Log an expense")}</button>
            <button className="btn" onClick={onImport}><Icon name="upload" size={16} />{t("Import a bank statement")}</button>
          </div>
        ) : (
          <div className="recent-list">
            {recent.map((e) => <button key={e.id} className="row-btn" onClick={() => onOpen(e)}><ExpenseRowView e={e} /></button>)}
          </div>
        )}
      </DashCard>
    ),

    cards: cards.length > 0 || unlinked.length > 0 ? (
      <DashCard title={homeCardTitle("cards")} sub={cardsSub(s, cards)} action={t("Accounts")} onAction={() => go("accounts")}>
        <div className="col gap12">
          {cards.slice(0, 4).map((a) => {
            const u = cardLimitUsage(a, s);
            const bill = cardStatus(a, s, now);
            const act = cardActivity(a, s, now, 1);
            const spent = act.periods[0]?.spent ?? 0;
            const line = bill?.due
              ? t("{amount} due {date}", { amount: formatMoney(bill.due.amount), date: bill.due.date.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" }) })
              : spent ? (a.statementDay ? t("{amount} spent this statement", { amount: formatMoney(spent) }) : t("{amount} spent this month", { amount: formatMoney(spent) }))
              : a.tracked ? t("Nothing spent on it yet") : t("Tap to have it follow your expenses");
            return (
              <button key={a.id} className="col gap4 card-dash-row" onClick={() => setCardOpen(a.id)}>
                <span className="row between small wide">
                  <span className="t-strong ellipsis">{a.name}</span>
                  <span className={`num t-strong${act.owed > 0 ? " t-warn" : ""}`}>{act.owed < 0 ? "+" : ""}{formatMoney(Math.abs(act.owed))}</span>
                </span>
                {u && <Progress label={t("{name}: limit used", { name: a.name })} value={u.share} tone={u.tone === "over" ? "over" : u.tone === "near" ? "warn" : "ok"} />}
                <span className="tiny t-muted">{line}</span>
              </button>
            );
          })}
          {cardThis > 0 && (
            <span className="tiny t-muted">{cardPrev > 0
              ? t("{amount} on cards this month, {prev} by this day last month", { amount: formatMoney(cardThis), prev: formatMoney(cardPrev) })
              : t("{amount} on cards this month", { amount: formatMoney(cardThis) })}</span>
          )}
          {unlinked.length > 0 && (
            <div className="row between gap8">
              <span className="tiny t-warn">{t("{amount} paid by “Credit card” isn't on any card yet", { amount: formatMoney(unlinked.reduce((x, e) => x + e.amount, 0)) })}</span>
              {cards.length > 0
                ? <button className="btn ghost small-btn" onClick={() => setCardOpen(cards[0].id)}>{t("Choose the card")}</button>
                : <button className="btn ghost small-btn" onClick={() => go("accounts")}>{t("Add your card")}</button>}
            </div>
          )}
        </div>
      </DashCard>
    ) : null,

    worth: s.accounts.length > 0 || s.loans.length > 0 || looseCount > 0 || owe.owedToYou > 0 || owe.youOwe > 0 ? (
      <DashCard title={homeCardTitle("worth")} sub={t("What you have, minus what you owe")} action={t("Accounts")} onAction={() => go("accounts")}>
        {(s.accounts.length > 0 || s.loans.length > 0) && (
          <>
            <div className="row between gap12 end wrap">
              <div className="col gap4">
                <span className="display num figure-m">{netWorth < 0 ? "−" : ""}{formatMoney(Math.abs(netWorth))}</span>
                {prevNet !== null && prevNet !== netWorth && (
                  <span className={`tiny t-strong ${netWorth > prevNet ? "in" : "out"}`}>{netWorth > prevNet ? "▲" : "▼"} {t("{amount} since last month", { amount: formatMoney(Math.abs(netWorth - prevNet)) })}</span>
                )}
              </div>
              <Sparkline values={series.map((p) => p.net)} />
            </div>
            <dl className="dash-breakdown">
              {worth.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}{r.detail && <span className="tiny t-muted"> · {r.detail}</span>}</dt>
                  <dd className={`num${r.value < 0 ? " owe" : ""}`}>{r.value < 0 ? "−" : ""}{formatMoney(Math.abs(r.value))}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {looseCount > 0 && (
          <div className="row between gap8">
            <span className="tiny t-warn">{looseCount === 1
              ? t("1 entry isn't linked to any of your accounts")
              : t("{n} entries aren't linked to any of your accounts", { n: looseCount })}</span>
            <button className="btn ghost small-btn" onClick={() => setIncomeLink(true)}>{t("Link them")}</button>
          </div>
        )}
        {(owe.owedToYou > 0 || owe.youOwe > 0) && (
          <button className="dash-people" onClick={() => go("people")}>
            <Icon name="split" size={16} />
            <span className="grow small">{[owe.owedToYou ? t("{amount} owed to you", { amount: formatMoney(owe.owedToYou) }) : "", owe.youOwe ? t("you owe {amount}", { amount: formatMoney(owe.youOwe) }) : ""].filter(Boolean).join(" · ")}</span>
            <Icon name="next" size={14} />
          </button>
        )}
      </DashCard>
    ) : null,
  };
  // The first card sits beside the main figure on wide screens; the rest fill the columns below.
  const [lead, ...others] = homeCards(s.settings.homeCards).filter((c) => !c.hidden && content[c.id] !== null);

  return (
    <div className="page dash">
      <SafeToSpendSheet open={howOpen} onClose={() => setHowOpen(false)} onSettings={onSettings} />
      <MissedSheet open={missedOpen} onClose={() => setMissedOpen(false)} />
      <header className="page-head">
        <div className="col">
          <span className="eyebrow">{greeting(hour)}</span>
          <h1 className="display">{now.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })}</h1>
        </div>
        <div className="row gap8">
          <button className="icon-btn" onClick={onSearch} aria-label={`${t("Search")} (/)`}><Icon name="search" size={20} /></button>
          <ProfileButton />
        </div>
      </header>

      <div className="dash-side col gap16">
      {/* A tap anywhere on it opens the recap; the button inside does the same for the keyboard and screen readers. */}
      <section className="hero dash-hero" aria-labelledby="hero-label" onClick={onRecap}>
        <div className="row between gap12 top">
          <div className="col gap4">
            <span className="label" id="hero-label">{snap.hasBudget ? t("Safe to spend today") : t("Spent this month")}</span>
            <span className="amount display num">{formatMoney(snap.hasBudget ? snap.leftToday : snap.spent)}</span>
          </div>
          {snap.hasBudget && <span className="pill num">{t("{spent} of {budget}", { spent: formatMoney(snap.spent), budget: formatMoney(snap.budget) })}</span>}
        </div>
        <TallyMarks days={days} today={dayOfMonth(now)} />
        {snap.hasBudget ? (
          <div className="stats">
            <div className="col"><span>{snap.left >= 0 ? t("Budget left") : t("Over budget")}</span><span className="num">{formatMoney(Math.abs(snap.left))}</span></div>
            <div className="col"><span>{t("Days left")}</span><span className="num">{snap.daysLeft}</span></div>
            <div className="col"><span>{t("Spent today")}</span><span className="num">{formatMoney(snap.spentToday)}</span></div>
          </div>
        ) : (
          <button className="btn" onClick={(e) => { e.stopPropagation(); onSettings(); }}>{t("Set a monthly budget to see what's safe each day")}</button>
        )}
        <div className="hero-foot">
          <span>{!snap.hasBudget ? null
            : snap.shortBy > 0 ? t("Spending and bills go {amount} past this month's budget.", { amount: formatMoney(snap.shortBy) })
            : snap.limitedByMoney ? t("Limited to what's free in your accounts.")
            : snap.due > 0 ? t("{amount} held back for bills still to come.", { amount: formatMoney(snap.due) }) : null}</span>
          {snap.hasBudget && <button onClick={(e) => { e.stopPropagation(); setHowOpen(true); }}>{t("How is this calculated?")}</button>}
          <button onClick={(e) => { e.stopPropagation(); onRecap(); }}>{t("Month so far")}</button>
        </div>
      </section>

      <div className="quick-actions" role="group" aria-label={t("Quick actions")}>
        <button onClick={() => onAdd()}><Icon name="plus" size={20} />{t("Expense")}</button>
        <button onClick={onIncome}><Icon name="download" size={20} />{t("Income")}</button>
        <button onClick={onScan}><Icon name="scan" size={20} />{t("Scan receipt")}</button>
        <button onClick={onImport}><Icon name="upload" size={20} />{t("Import")}</button>
      </div>

      <section className="col gap8 dash-repeats">
        <div className="section-title">
          <span>{editChips ? t("Tap a repeat to change it") : t("One-tap repeats")}</span>
          {s.chips.length > 0 && (
            <button className="btn ghost small-btn" aria-label={editChips ? undefined : t("Edit repeats")} onClick={() => setEditChips(!editChips)}>{editChips ? t("Done") : t("Edit")}</button>
          )}
        </div>
        <div className="chips">
          {s.chips.map((c) => <ChipButton key={c.id} chip={c} editing={editChips} onEdit={setChipMenu} />)}
          <button className="chip dashed" onClick={() => setNewChip(true)}>+ {t("Pin")}</button>
        </div>
      </section>

      {notices.length > 0 && (
        <div className="col gap8 dash-banners">
          {shownNotices.map((n) => <Fragment key={n.key}>{n.node}</Fragment>)}
          {moreNotices > 0 && (
            <button className="btn ghost small-btn" onClick={() => setAllNotices(true)}>{moreNotices === 1 ? t("1 more notice") : t("{n} more notices", { n: moreNotices })}</button>
          )}
        </div>
      )}
      </div>

      {lead && <div className="dash-lead">{content[lead.id]}</div>}

      {/* The rest fill columns as tightly as they fit: no card is stretched to match another. */}
      {others.length > 0 && <div className="dash-grid" data-cards={Math.min(others.length, 3)}>{others.map((c) => <Fragment key={c.id}>{content[c.id]}</Fragment>)}</div>}

      <button className="btn ghost dash-customise" onClick={() => setCustomising(true)}><Icon name="grid" size={16} />{t("Customise Home")}</button>

      <HomeCardsSheet open={customising} onClose={() => setCustomising(false)} />
      <ChipEditor chip={chipMenu} open={chipMenu !== null || newChip} onClose={() => { setChipMenu(null); setNewChip(false); }} />
      <CardSheet cardId={cardOpen} onClose={() => setCardOpen(null)} onOpenExpense={onOpen} />
      <LinkAccountsSheet open={incomeLink} onClose={() => setIncomeLink(false)} />
    </div>
  );
}

function DashCard({ title, sub, action, onAction, flush, className, children }: {
  title: string; sub?: string; action?: string; onAction?: () => void; flush?: boolean; className?: string; children: ReactNode;
}) {
  return (
    <section className={`card dash-card${flush ? " flush" : ""}${className ? ` ${className}` : ""}`}>
      <header className="dash-card-head">
        <div className="col">
          <h2>{title}</h2>
          {sub && <span className="tiny t-muted num">{sub}</span>}
        </div>
        {action && <button className="btn ghost small-btn" onClick={onAction}>{action}<Icon name="next" size={14} /></button>}
      </header>
      {children}
    </section>
  );
}

function Stat({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: "warn" | "good" }) {
  return (
    <div className="dash-stat">
      <span className="tiny t-muted">{label}</span>
      <span className="num dash-stat-value">{value}</span>
      {detail && <span className={`tiny ${tone ? `t-${tone}` : "t-muted"}`}>{detail}</span>}
    </div>
  );
}

function BudgetMini({ label, spent, limit }: { label: string; spent: number; limit: number }) {
  const f = limit ? spent / limit : 0;
  return (
    <div className="col gap4">
      <div className="row between small">
        <span className="t-strong">{label}</span>
        <span className={`num ${f > 1 ? "t-danger" : "t-muted"}`}>{formatMoney(spent)} / {formatMoney(limit)}</span>
      </div>
      <Progress label={label} value={f} tone={f > 1 ? "over" : f > 0.8 ? "warn" : "ok"} />
    </div>
  );
}


/** "You owe ₹14,000 · ₹14,000 of ₹1,50,000 used" across your cards. */
function cardsSub(s: ReturnType<typeof useTally>, cards: Account[]): string | undefined {
  const owed = cards.reduce((x, a) => x + Math.max(0, homeBalance(a, s)), 0);
  const usages = cards.map((a) => cardLimitUsage(a, s)).filter((u): u is NonNullable<typeof u> => !!u);
  const used = usages.reduce((x, u) => x + u.used, 0), limit = usages.reduce((x, u) => x + u.limit, 0);
  return [
    cards.length ? t("You owe {amount}", { amount: formatMoney(owed) }) : "",
    usages.length ? t("{pct}% of limit used", { pct: Math.round((used / limit) * 100) }) : "",
  ].filter(Boolean).join(" · ") || undefined;
}
