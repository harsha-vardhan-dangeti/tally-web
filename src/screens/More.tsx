import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  budgetSnapshot, counts, deleteExpense, eraseAll, exportCSV, exportJSON, exportXLSX, expenseTitle, getState, inMonth, restoreBackup,
  setSettings, share, showToast, SOURCE_LABEL, undoRestore, updateExpense, useTally, type Expense,
} from "../data/store";
import { BackupError, parseBackup, type Backup } from "../data/backup";
import { isProtected } from "../data/protectedBackup";
import { fileTooBig } from "../core/limits";
import { OpenBackup, ProtectBackup } from "../ui/BackupPassword";
import { backupFileName, download, downloadBlob } from "../ui/download";
import { addMonths, dayOfMonth, monthLabel, startOfDay } from "../core/budget";
import { allCategories, categoryMeta, pickableCategories, type Category } from "../core/categories";
import { CURRENCIES, currencySymbol, formatMoney, parsePaise } from "../core/money";
import { LANGUAGES, t, type Lang } from "../i18n";
import { setUsageAllowed, track, usageAllowed } from "../data/telemetry";
import { Icon } from "../ui/icons";
import { Empty, Field, Sheet, SwipeRow, Toggle } from "../ui/components";
import { ExpenseRowView, SwipeExpense } from "./Activity";
import { enableLock, lockSupported } from "./lock";
import { AccountSection } from "./Account";
import { ImportSheet } from "./Import";
import { CategoriesSheet } from "./Categories";
import { RulesSheet } from "./Rules";
import { useCloud } from "../data/cloud";
import { CategorySelect } from "../ui/CategorySelect";

// ---------------- Inbox ----------------

export function Inbox({ onOpen }: { onOpen: (e: Expense) => void }) {
  const s = useTally();
  const pending = s.expenses.filter((e) => e.pending);
  const origin = typeof location !== "undefined" ? location.origin : "";

  const confirm = (e: Expense) => {
    updateExpense(e.id, { pending: false });
    showToast(`Confirmed ${expenseTitle(e)}`, () => updateExpense(e.id, { pending: true }));
  };

  return (
    <div className="page">
      <header className="page-head">
        <div className="col"><h1 className="display">Inbox</h1><span className="t-muted small">Captured payments wait here until you confirm them.</span></div>
        {pending.length > 1 && (
          <button className="btn" onClick={() => {
            pending.forEach((e) => updateExpense(e.id, { pending: false }));
            showToast(`Confirmed ${pending.length} expenses`, () => pending.forEach((e) => updateExpense(e.id, { pending: true })));
          }}>Confirm all</button>
        )}
      </header>

      {pending.length === 0 ? (
        <div className="card"><Empty title="All caught up" body="Payments captured from an iPhone Shortcut or Apple Pay automation land here for a one-tap confirm." /></div>
      ) : (
        <div className="card flush">
          {pending.map((e) => (
            <SwipeRow key={e.id} onOpen={() => onOpen(e)} onFullLeft={() => deleteExpense(e.id)}
              left={[{ label: "Discard", icon: "close", color: "#C2321F", run: () => deleteExpense(e.id) }]}
              right={[{ label: "Confirm", icon: "check", color: "#0B7A47", run: () => confirm(e) }]}>
              <div className="col">
                <div style={{ padding: "8px 14px 0" }} className="tiny t-muted">{SOURCE_LABEL[e.source]} · {new Date(e.occurredAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</div>
                <ExpenseRowView e={e} />
                <div className="row gap8" style={{ padding: "0 14px 12px" }} onPointerDown={(ev) => ev.stopPropagation()} onPointerUp={(ev) => ev.stopPropagation()}>
                  <CategorySelect label="Category" value={e.category} onChange={(category) => updateExpense(e.id, { category })} style={{ flex: 1 }} />
                  <button className="icon-btn" aria-label="Discard" onClick={() => deleteExpense(e.id)}><Icon name="close" size={18} /></button>
                  <button className="btn primary" onClick={() => confirm(e)}>Confirm</button>
                </div>
              </div>
            </SwipeRow>
          ))}
        </div>
      )}
      {pending.length > 0 && <p className="t-muted tiny" style={{ textAlign: "center", margin: 0 }}>Swipe right to confirm, left to discard</p>}

      <section className="col gap8">
        <div className="section-title"><span>Log from anywhere on your iPhone</span></div>
        <div className="card col gap12 small">
          <Tip title="One-tap Shortcut (Action Button, Back Tap, Siri)">
            Shortcuts app → <b>+</b> → add action <b>Open URLs</b> with<br />
            <code className="inline">{origin}/app?log=180&amp;note=Coffee&amp;cat=food</code><br />
            Name it “Log coffee”. Then assign it in Settings → Action Button, or Accessibility → Touch → Back Tap, or just say “Hey Siri, log coffee”.
          </Tip>
          <Tip title="Apple Pay automation → Inbox">
            Shortcuts → Automation → <b>+</b> → <b>Transaction</b> → your cards → Run Immediately → action <b>Open URLs</b>:<br />
            <code className="inline">{origin}/app?capture=[Amount]&amp;merchant=[Merchant]</code><br />
            (insert the Amount and Merchant variables). Each tap-to-pay lands here as pending.
          </Tip>
          <Tip title="Important on iPhone">
            Shortcuts open links in <b>Safari</b>. If you use Tally from a Home Screen icon, turn off <b>Open as Web App</b> when adding it, so it shares Safari's data. Otherwise the two keep separate data.
          </Tip>
        </div>
      </section>
    </div>
  );
}

function Tip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="col gap4">
      <span className="t-strong">{title}</span>
      <span className="t-muted" style={{ lineHeight: 1.6 }}>{children}</span>
    </div>
  );
}

// ---------------- Search ----------------

export function Search({ open, onClose, onOpen }: { open: boolean; onClose: () => void; onOpen: (e: Expense) => void }) {
  const s = useTally();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | null>(null);
  const results = useMemo(() => {
    const query = q.trim().toLowerCase();
    return s.expenses.filter((e) => !e.pending && (!cat || e.category === cat) &&
      (!query || (query.startsWith("#")
        ? (e.tags ?? []).some((x) => `#${x}`.startsWith(query))
        : [e.merchant, e.note, e.account, categoryMeta(e.category).title, e.sub ?? "", ...(e.tags ?? []), (e.amount / 100).toString()]
          .some((f) => f.toLowerCase().includes(query)))));
  }, [q, cat, s.expenses]);
  const total = results.reduce((t, e) => t + share(e), 0);

  return (
    <Sheet open={open} onClose={onClose} title="Search">
      <input type="search" autoFocus placeholder="Merchant, note, amount or #tag…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search expenses" />
      <div className="chips" style={{ margin: "0 -20px", padding: "2px 20px" }}>
        {pickableCategories().map((c) => (
          <button key={c} className={`chip${cat === c ? " on" : ""}`} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>{categoryMeta(c).title}</button>
        ))}
      </div>
      <div className="row between small"><span className="t-strong">{results.length} results</span><span className="t-strong num">{formatMoney(total)}</span></div>
      <div className="card flush" style={{ background: "var(--surface-2)" }}>
        {results.slice(0, 200).map((e) => <SwipeExpense key={e.id} e={e} onOpen={() => onOpen(e)} />)}
        {results.length === 0 && <Empty title="No matches" body="Try a merchant name, a note or an amount." />}
      </div>
    </Sheet>
  );
}

// ---------------- Recap ----------------

export function Recap({ open, onClose, onShare }: { open: boolean; onClose: () => void; onShare: () => void }) {
  const s = useTally();
  const now = new Date();
  const snap = budgetSnapshot(s, now);
  const thisMonth = inMonth(s.expenses, now).filter(counts);
  const last = addMonths(now, -1);
  const lastSoFar = inMonth(s.expenses, last).filter((e) => counts(e) && dayOfMonth(new Date(e.occurredAt)) <= dayOfMonth(now));
  const sum = (l: Expense[], c: Category) => l.filter((e) => e.category === c).reduce((t, e) => t + share(e), 0);
  const changes = allCategories().map(({ id: c }) => ({ c, now: sum(thisMonth, c), before: sum(lastSoFar, c) }))
    .filter((x) => x.now || x.before).sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before)).slice(0, 5);
  const biggest = [...thisMonth].sort((a, b) => share(b) - share(a))[0];
  const spendDays = new Set(thisMonth.map((e) => dayOfMonth(new Date(e.occurredAt))));
  const noSpend = Array.from({ length: dayOfMonth(now) - 1 }, (_, i) => i + 1).filter((d) => !spendDays.has(d)).length;
  const logged = new Set(s.expenses.filter((e) => !e.pending).map((e) => startOfDay(new Date(e.occurredAt)).getTime()));
  let streak = 0;
  let d = startOfDay(now);
  if (!logged.has(d.getTime())) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  while (logged.has(d.getTime())) { streak++; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); }
  const diff = snap.budget - snap.projected;
  const projected = snap.budget ? snap.projected / snap.budget : 0;

  return (
    <Sheet open={open} onClose={onClose} title={t("{month} so far", { month: monthLabel(now) })}
      actions={<button className="btn ghost" onClick={onShare}><Icon name="upload" size={16} />{t("Share")}</button>}>
      <div className="card col gap8" style={{ background: "var(--surface-2)" }}>
        <span className="t-muted small">Forecast for month end</span>
        <span className="display num" style={{ fontSize: "1.625rem" }}>You'll spend about {formatMoney(snap.projected)}</span>
        {snap.hasBudget && (
          <>
            <span className="t-strong small" style={{ color: diff >= 0 ? "var(--good)" : "var(--danger)" }}>
              {formatMoney(Math.abs(diff))} {diff >= 0 ? "under" : "over"} budget at this pace
            </span>
            <div className="progress" style={{ display: "flex" }}>
              <div style={{ width: `${Math.min(snap.fractionUsed, 1) * 100}%`, background: "var(--accent)", borderRadius: 0 }} />
              <div style={{ width: `${Math.max(Math.min(projected, 1) - Math.min(snap.fractionUsed, 1), 0) * 100}%`,
                background: "repeating-linear-gradient(135deg, var(--accent) 0 5px, transparent 5px 10px)", opacity: 0.6, borderRadius: 0 }} />
            </div>
            <div className="row between tiny t-muted num"><span>Spent {formatMoney(snap.spent)}</span><span>Budget {formatMoney(snap.budget)}</span></div>
          </>
        )}
        <span className="tiny t-muted">Your everyday spending at today's pace, plus this month's bills, paid and still to come.</span>
      </div>

      {changes.length > 0 && (
        <div className="col gap8">
          <span className="t-strong small">Compared with this point last month</span>
          <div className="card flush divided" style={{ background: "var(--surface-2)" }}>
            {changes.map(({ c, now: n, before }) => {
              const pct = before ? Math.round(((n - before) / before) * 100) : null;
              return (
                <div key={c} className="list-row">
                  <span className="grow col"><span className="t-strong">{categoryMeta(c).title}</span>
                    <span className="tiny t-muted num">{formatMoney(n)} vs {formatMoney(before)}</span></span>
                  <span className={`tag ${pct === null ? "" : pct > 0 ? "warn" : "good"}`}>{pct === null ? "new" : `${pct > 0 ? "+" : ""}${pct}%`}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="card flush divided" style={{ background: "var(--surface-2)" }}>
        {biggest && <div className="list-row"><span className="grow t-muted">Biggest spend</span><span className="t-strong">{expenseTitle(biggest)} · {formatMoney(share(biggest))}</span></div>}
        <div className="list-row"><span className="grow t-muted">No-spend days</span><span className="t-strong">{noSpend}</span></div>
        <div className="list-row"><span className="grow t-muted">Logging streak</span><span className="t-strong">{streak} day{streak === 1 ? "" : "s"}</span></div>
        {s.settings.monthlyIncome > 0 && (
          <div className="list-row"><span className="grow t-muted">Saved of income so far</span>
            <span className="t-strong">{Math.round(((s.settings.monthlyIncome - snap.spent) / s.settings.monthlyIncome) * 100)}%</span></div>
        )}
      </div>
    </Sheet>
  );
}

// ---------------- Settings ----------------

export function Settings({ open, onClose, onFeedback }: { open: boolean; onClose: () => void; onFeedback: () => void }) {
  const s = useTally();
  const signedIn = useCloud().user !== null;
  const [budget, setBudget] = useState("");
  const [income, setIncome] = useState("");
  const [reserve, setReserve] = useState("");
  const [opened, setOpened] = useState({ monthlyBudget: 0, monthlyIncome: 0, reserve: 0 });
  const [seen, setSeen] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const [importing, setImporting] = useState(false);
  const [categories, setCategories] = useState(false);
  const [rules, setRules] = useState(false);
  const [incoming, setIncoming] = useState<Backup | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [protecting, setProtecting] = useState(false);
  const [sealed, setSealed] = useState<string | null>(null);
  const [usage, setUsage] = useState(usageAllowed);
  const fileRef = useRef<HTMLInputElement>(null);
  // Also after a restore: the form must show the new budget, or closing Settings would write the old one back.
  const syncForm = () => {
    const { monthlyBudget, monthlyIncome, reserve = 0 } = getState().settings;
    setOpened({ monthlyBudget, monthlyIncome, reserve });
    setBudget(monthlyBudget ? String(monthlyBudget / 100) : "");
    setIncome(monthlyIncome ? String(monthlyIncome / 100) : "");
    setReserve(reserve ? String(reserve / 100) : "");
  };
  if (open !== seen) {
    setSeen(open);
    if (open) {
      syncForm();
      setConfirmErase(false);
      setIncoming(null);
      setProtecting(false);
      setSealed(null);
    }
  }
  const openBackup = (text: string) => {
    try { setIncoming(parseBackup(text)); }
    catch (err) { showToast(err instanceof BackupError ? err.message : "Couldn't read that file. Nothing on this device was changed."); }
  };
  const restore = async (backup: Backup) => {
    setRestoring(true);
    try {
      await restoreBackup(backup);
      syncForm();
      setIncoming(null);
      showToast(`Restored ${backup.expenses.length} expenses`, () => { void undoRestore().then(() => { syncForm(); showToast("Swapped in your earlier data"); }); });
    } catch {
      showToast("Couldn't restore. Nothing on this device was changed.");
    } finally {
      setRestoring(false);
    }
  };
  const close = () => {
    // Only what was changed here: another tab may have changed the others since this opened.
    const typed = { monthlyBudget: parsePaise(budget) ?? 0, monthlyIncome: parsePaise(income) ?? 0, reserve: parsePaise(reserve) ?? 0 };
    const changed = Object.entries(typed).filter(([k, v]) => v !== opened[k as keyof typeof typed]);
    if (changed.length) setSettings(Object.fromEntries(changed));
    onClose();
  };
  const stamp = new Date().toISOString().slice(0, 10);
  const count = (n: number, noun: string, plural = `${noun}s`) => `${n} ${n === 1 ? noun : plural}`;
  const date = (t: number) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <Sheet open={open} onClose={close} title={t("Settings")}>
        <div className="row gap8">
          <Field label={`${t("Monthly budget")} (${currencySymbol()})`}><input type="text" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="55000" /></Field>
          <Field label={`${t("Monthly income")} (${currencySymbol()})`}><input type="text" inputMode="numeric" value={income} onChange={(e) => setIncome(e.target.value)} placeholder={t("optional")} /></Field>
        </div>
        <Field label={`${t("Keep aside each month")} (${currencySymbol()})`}><input type="text" inputMode="numeric" value={reserve} onChange={(e) => setReserve(e.target.value)} placeholder={t("optional")} /></Field>
        <p className="t-muted tiny" style={{ margin: 0 }}>{t("Include rent and other bills in the budget. Tally holds back the ones still to come, and what you keep aside, then shares the rest over the days left.")}</p>

        <div className="row gap8">
          <Field label={t("Language")}>
            <select value={s.settings.language} onChange={(e) => { setSettings({ language: e.target.value as Lang }); track("language_changed", { lang: e.target.value }); }}>
              {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.native}{l.id !== "en" ? ` · ${l.name}` : ""}</option>)}
            </select>
          </Field>
          <Field label={t("Currency")}>
            <select value={s.settings.currency} onChange={(e) => { setSettings({ currency: e.target.value }); track("currency_changed", { currency: e.target.value }); }}>
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
            </select>
          </Field>
        </div>
        {s.settings.language !== "en" && (
          <p className="t-muted tiny" style={{ margin: 0 }}>{t("The main screens are translated. Some detailed screens are still in English.")}</p>
        )}
        <p className="t-muted tiny" style={{ margin: 0 }}>{t("Changing the currency changes the symbol only. Amounts you've logged aren't converted.")}</p>

        <Field label={t("Month starts on")}>
          <select value={s.settings.monthStartDay} onChange={(e) => setSettings({ monthStartDay: Number(e.target.value) })}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d === 1 ? t("The 1st (calendar month)") : t("Day {n}", { n: d })}</option>)}
          </select>
        </Field>
        <p className="t-muted tiny" style={{ margin: 0 }}>{t("Pick the day your salary arrives, and your budget, safe to spend and reports run from that day to the day before it next month.")}</p>

        <AccountSection />

        <div className="card flush divided" style={{ background: "var(--surface-2)", boxShadow: "none" }}>
          <button className="list-row row-btn" onClick={() => setCategories(true)}>
            <Icon name="grid" size={20} />
            <span className="grow col"><span className="t-strong">{t("Categories")}</span>
              <span className="t-muted tiny">{t("Add your own, rename or hide them")}</span></span>
            <Icon name="next" size={16} />
          </button>
          <button className="list-row row-btn" onClick={() => setRules(true)}>
            <Icon name="split" size={20} />
            <span className="grow col"><span className="t-strong">{t("Rules")}</span>
              <span className="t-muted tiny">{s.settings.rules.length ? `${s.settings.rules.length} rule${s.settings.rules.length === 1 ? "" : "s"} · ` : ""}“Swiggy is always Food”</span></span>
            <Icon name="next" size={16} />
          </button>
          <button className="list-row row-btn" onClick={onFeedback}>
            <Icon name="chat" size={20} />
            <span className="grow col"><span className="t-strong">{t("Send feedback")}</span>
              <span className="t-muted tiny">{t("An idea, a bug, something missing")}</span></span>
            <Icon name="next" size={16} />
          </button>
        </div>

        <div className="card" style={{ background: "var(--surface-2)", padding: "0 14px" }}>
          <Toggle label={t("Share anonymous usage and crash reports")}
            hint={t("Counts like “an expense was added” and where errors happen in the app, to see what to fix. Never amounts, names, notes or merchants.")}
            checked={usage} onChange={(v) => { setUsageAllowed(v); setUsage(v); }} />
        </div>

        <div className="card" style={{ background: "var(--surface-2)", padding: "0 14px" }}>
          <Toggle label="Lock with Face ID / Touch ID" hint={lockSupported() ? "A privacy screen using your device's passkey sign-in. It does not encrypt data." : "Not supported in this browser"}
            checked={!!s.settings.lockCredentialId}
            onChange={async (v) => {
              if (!v) return setSettings({ lockCredentialId: null });
              const id = await enableLock();
              if (id) { setSettings({ lockCredentialId: id }); showToast("App lock on"); }
              else showToast("Couldn't turn on the lock in this browser");
            }} />
          {s.settings.lockCredentialId && (
            <label className="toggle-row">
              <span className="t-strong">{t("Ask again after")}</span>
              <select value={s.settings.lockAfter} onChange={(e) => setSettings({ lockAfter: Number(e.target.value) })} style={{ width: "auto" }}>
                <option value={0}>{t("Leaving the app")}</option>
                <option value={1}>{t("1 minute away")}</option>
                <option value={5}>{t("5 minutes away")}</option>
                <option value={15}>{t("15 minutes away")}</option>
                <option value={60}>{t("1 hour away")}</option>
              </select>
            </label>
          )}
        </div>

        <div className="col gap8">
          <span className="t-strong small">{t("Your data")}</span>
          <p className="t-muted small" style={{ margin: 0 }}>
            {signedIn
              ? "Stored in this browser and synced to your account. Other Tally users can't see it."
              : "Everything you log is stored only in this browser on this device."}
            {s.settings.lastBackupAt ? ` Last backup ${new Date(s.settings.lastBackupAt).toLocaleDateString()}.` : " Back up regularly — clearing website data deletes it."}
          </p>
          <div className="row gap8 wrap">
            <button className="btn" onClick={() => { download(backupFileName(), exportJSON(), "application/json"); setSettings({ lastBackupAt: Date.now() }); }}>
              <Icon name="download" size={18} />Back up (JSON)
            </button>
            <button className="btn" aria-expanded={protecting} onClick={() => { setSealed(null); setProtecting(!protecting); }}><Icon name="lock" size={18} />{t("Back up with a password")}</button>
            <button className="btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} />Restore</button>
            <button className="btn" onClick={() => download(`tally-${stamp}.csv`, exportCSV(), "text/csv")}>Export CSV</button>
            <button className="btn" onClick={async () => {
              try { downloadBlob(`tally-${stamp}.xlsx`, await exportXLSX()); }
              catch { showToast(t("Couldn't make the Excel file. Check your connection and try again.")); }
            }}><Icon name="download" size={18} />{t("Export Excel")}</button>
            <button className="btn" onClick={() => setImporting(true)}><Icon name="upload" size={18} />Import bank statement</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const large = fileTooBig(f, "backup");
              if (large) { showToast(large); return; }
              setIncoming(null);
              setSealed(null);
              setProtecting(false);
              const text = await f.text();
              if (isProtected(text)) setSealed(text); else openBackup(text);
            }} />
          </div>
          {protecting && <ProtectBackup onDone={() => setProtecting(false)} />}
          {sealed && <OpenBackup text={sealed} onCancel={() => setSealed(null)} onOpen={(json) => { setSealed(null); openBackup(json); }} />}
          {incoming && (
            <div className="card col gap8" style={{ background: "var(--warn-soft)" }} role="alertdialog" aria-label="Confirm restore">
              <span className="small t-strong" style={{ color: "var(--warn)" }}>Replace the data on this device?</span>
              <span className="small">
                The backup{incoming.exportedAt ? ` from ${date(Date.parse(incoming.exportedAt))}` : ""} has {count(incoming.expenses.length, "expense")},
                {" "}{count(incoming.incomes.length, "income entry", "income entries")}, {count(incoming.bills.length, "bill")},
                {" "}{count(incoming.accounts.length, "account")} and {count(incoming.goals.length, "goal")}.
                It replaces the {count(s.expenses.length, "expense")} here. You can put the current data back afterwards.
                {incoming.skipped > 0 && ` ${count(incoming.skipped, "unreadable row")} will be left out.`}
              </span>
              <div className="row gap8">
                <button className="btn" onClick={() => setIncoming(null)} disabled={restoring}>Cancel</button>
                <button className="btn primary" onClick={() => restore(incoming)} disabled={restoring}>{restoring ? "Restoring…" : "Replace and restore"}</button>
              </div>
            </div>
          )}
          {s.restorePointAt && !incoming && (
            <div className="row gap8 between small" style={{ flexWrap: "wrap" }}>
              <span className="t-muted">Tally kept a copy of the data it replaced on {date(s.restorePointAt)}. Swapping keeps a copy of what's here now.</span>
              <button className="btn ghost" onClick={async () => {
                try { await undoRestore(); syncForm(); showToast("Swapped in your earlier data"); }
                catch (err) { showToast((err as Error).message); }
              }}>Swap it back</button>
            </div>
          )}
        </div>

        {!confirmErase ? (
          <button className="btn danger block" onClick={() => setConfirmErase(true)}>Delete all data</button>
        ) : (
          <div className="card col gap8" style={{ background: "var(--danger-soft)" }}>
            <span className="small" style={{ color: "var(--danger)" }}>{signedIn ? "Delete everything you've entered, including people, groups, categories and your UPI ID, from this browser and from your account on all your devices? This can't be undone." : "Delete everything you've entered, including people, groups, categories and your UPI ID? This can't be undone."}</span>
            <div className="row gap8">
              <button className="btn" onClick={() => setConfirmErase(false)}>Cancel</button>
              <button className="btn primary" style={{ background: "var(--danger)" }} onClick={async () => {
                try { await eraseAll(); syncForm(); showToast("All data deleted"); setConfirmErase(false); }
                catch { showToast(t("Couldn't delete. Your data is still here. Try again.")); }
              }}>Delete everything</button>
            </div>
          </div>
        )}
        <p className="t-muted tiny" style={{ margin: 0 }}>Keyboard: <span className="kbd">N</span> new expense · <span className="kbd">S</span> type or scan · <span className="kbd">/</span> search · <span className="kbd">Esc</span> close</p>
      </Sheet>
      <ImportSheet open={importing} onClose={() => setImporting(false)} />
      <CategoriesSheet open={categories} onClose={() => setCategories(false)} />
      <RulesSheet open={rules} onClose={() => setRules(false)} />
    </>
  );
}

// ---------------- Onboarding ----------------
