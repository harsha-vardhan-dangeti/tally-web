import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { addExpense, deleteExpense, setSettings, showToast, useTally } from "../data/store";
import { draftFrom, saveDrafts, type Draft } from "../data/smartAdd";
import { AccountHint, AccountSelect } from "../ui/AccountSelect";
import { categoryMeta, pickableCategories, type Category } from "../core/categories";
import { currencySymbol, evaluate, formatMoney, parsePaise } from "../core/money";
import { fileTooBig } from "../core/limits";
import { parseExpense, yourShare } from "../core/smartParser";
import { parseReceipt } from "../core/receiptParser";
import { CategoryIcon, Icon } from "../ui/icons";
import { Field, Sheet } from "../ui/components";
import { CategorySelect } from "../ui/CategorySelect";
import { t } from "../i18n";
import { CategoryEditor } from "./Categories";

const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** `initialDate` pre-fills the date, e.g. when adding from a day in the calendar. */
export function QuickAdd({ open, onClose, onSmart, onIncome, onGroupBill, initialDate }: {
  open: boolean; onClose: () => void; onSmart: () => void; onIncome?: () => void; onGroupBill?: () => void; initialDate?: Date | null;
}) {
  const s = useTally();
  const [digits, setDigits] = useState("");
  const [category, setCategory] = useState<Category>("food");
  const [addingCategory, setAddingCategory] = useState(false);
  const [sub, setSub] = useState("");
  const subs = s.settings.subcategories[category] ?? [];
  const [account, setAccount] = useState(s.settings.defaultAccount);
  const [date, setDate] = useState(toLocalInput(new Date()));
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(0);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const saveStart = useRef<number | null>(null);
  const swipedSave = useRef(false);

  useEffect(() => {
    if (open) { setDigits(""); setNote(""); setSaved(0); setSub(""); setDate(toLocalInput(initialDate ?? new Date())); setAccount(s.settings.defaultAccount); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The keypad is a calculator: "250+120" saves ₹370.
  const OPS = "+−×÷";
  const isSumText = /[+−×÷]/.test(digits.replace(/[+−×÷]$/, ""));
  const result = evaluate(digits.replace(/[+−×÷]$/, "") || "0");
  const amount = result !== null && result > 0 ? Math.round(result * 100) : 0;

  const tap = (k: string) => {
    if (k === "⌫") return setDigits((d) => d.slice(0, -1));
    if (OPS.includes(k)) {
      // An operator after a number; tapping another one swaps it.
      return setDigits((d) => (!d ? d : OPS.includes(d.slice(-1)) ? d.slice(0, -1) + k : d.length < 30 ? d + k : d));
    }
    setDigits((d) => {
      const current = d.split(/[+−×÷]/).pop() ?? "";
      if (current.length + k.length > 7 || (!current && k.startsWith("0"))) return d;
      return d + k;
    });
  };

  // Physical keyboard on desktop: digits, Backspace, Enter.
  useEffect(() => {
    // While a new category is being made, keys belong to that form, not the amount.
    if (!open || addingCategory) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA") return;
      if (/^\d$/.test(e.key)) tap(e.key);
      else if (e.key === "+") tap("+");
      else if (e.key === "-") tap("−");
      else if (e.key === "*" || e.key === "x") tap("×");
      else if (e.key === "/") { e.preventDefault(); tap("÷"); }
      else if (e.key === "Backspace") tap("⌫");
      else if (e.key === "Enter") save(false);
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") cycle(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const cycle = (dir: number) => {
    const list = pickableCategories(category);
    const i = list.indexOf(category);
    setCategory(list[(i + dir + list.length) % list.length]);
    setSub("");
  };

  const save = (keepOpen: boolean) => {
    if (!amount) return;
    const [y, m, d] = date.split("-").map(Number);
    const when = new Date();
    const occurredAt = toLocalInput(when) === date ? when.getTime() : new Date(y, m - 1, d, 12).getTime();
    const e = addExpense({ amount, category, sub: sub || undefined, merchant: note.trim(), account, occurredAt, source: "manual" });
    navigator.vibrate?.(12);
    setSettings({ defaultAccount: account });
    if (keepOpen) {
      setSaved((n) => n + 1);
      setDigits("");
      setNote("");
      setSub("");
    } else {
      showToast(t("Logged {amount} · {category}", { amount: formatMoney(amount), category: categoryMeta(category).title }), () => deleteExpense(e.id, false));
      onClose();
    }
  };

  const amtDown = (e: RPointerEvent) => { swipeStart.current = { x: e.clientX, y: e.clientY }; };
  const amtUp = (e: RPointerEvent) => {
    const st = swipeStart.current; swipeStart.current = null;
    if (!st) return;
    const dx = e.clientX - st.x;
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(e.clientY - st.y)) cycle(dx < 0 ? 1 : -1);
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("Quick add")}
      actions={<button className="btn ghost" onClick={onSmart}>{t("Type, speak or scan")}</button>}>
      {(onIncome || onGroupBill) && (
        <div className="view-switch kind-switch" role="group" aria-label={t("What are you adding?")}>
          <button aria-pressed="true">{t("Expense")}</button>
          {onIncome && <button aria-pressed="false" onClick={onIncome}>{t("Income")}</button>}
          {onGroupBill && <button aria-pressed="false" onClick={onGroupBill}>Group bill</button>}
        </div>
      )}
      <div className="amount-display" onPointerDown={amtDown} onPointerUp={amtUp}>
        <div className="t-muted small">{saved ? t("Saved {n} · keep going", { n: saved }) : t("New expense")}</div>
        {isSumText && <div className="t-muted small num calc-line">{digits.replace(/([+−×÷])/g, " $1 ")}</div>}
        <div className="big display num" aria-live="polite">{formatMoney(amount)}</div>
        <div className="t-muted tiny">{t("Swipe the amount sideways (or ← →) to change category")}</div>
      </div>

      <div className="cat-grid" role="group" aria-label="Category">
        {pickableCategories(category).map((c) => (
          <button key={c} className="cat-btn" aria-pressed={c === category} onClick={() => { setCategory(c); setSub(""); }}>
            <Icon name={categoryMeta(c).icon} size={20} />{categoryMeta(c).title}
          </button>
        ))}
        <button className="cat-btn cat-new" onClick={() => setAddingCategory(true)}>
          <Icon name="plus" size={20} />{t("New")}
        </button>
      </div>
      <CategoryEditor value={addingCategory ? "new" : null} used={0} onClose={() => setAddingCategory(false)}
        onSaved={(id) => { setCategory(id); setSub(""); }} />

      {subs.length > 0 && (
        <div className="chips" role="group" aria-label="Subcategory" style={{ margin: "-4px 0 0" }}>
          {subs.map((x) => (
            <button key={x} className={`chip${sub === x ? " on" : ""}`} aria-pressed={sub === x} onClick={() => setSub(sub === x ? "" : x)}>{x}</button>
          ))}
        </div>
      )}

      <div className="row pair gap8">
        <div><AccountSelect label={t("Paid from")} value={account} onChange={setAccount} /></div>
        <input aria-label="Date" type="date" value={date} max={toLocalInput(new Date())} onChange={(e) => setDate(e.target.value)} />
      </div>
      <AccountHint account={account} amount={amount} />
      <input type="text" aria-label={t("Merchant or note")} placeholder={t("Merchant or note (optional)")} value={note} onChange={(e) => setNote(e.target.value)} />

      <div className="keypad calc">
        {["1", "2", "3", "÷", "4", "5", "6", "×", "7", "8", "9", "−", "00", "0", "⌫", "+"].map((k) => (
          <button key={k} onClick={() => tap(k)} className={OPS.includes(k) ? "op" : undefined}
            aria-label={k === "⌫" ? "Delete" : k === "+" ? "Plus" : k === "−" ? "Minus" : k === "×" ? "Times" : k === "÷" ? "Divided by" : k}>
            {k === "⌫" ? <Icon name="backspace" /> : k}
          </button>
        ))}
      </div>

      <div className="col gap4">
        <button className="btn primary block" disabled={!amount}
          onClick={() => { if (swipedSave.current) { swipedSave.current = false; return; } save(false); }}
          onPointerDown={(e) => { saveStart.current = e.clientY; }}
          onPointerUp={(e) => {
            if (saveStart.current !== null && saveStart.current - e.clientY > 40) { swipedSave.current = true; save(true); }
            saveStart.current = null;
          }}>
          {amount ? t("Save {amount} · {category}", { amount: formatMoney(amount), category: categoryMeta(category).title }) : t("Enter an amount")}
        </button>
        <button className="btn ghost" disabled={!amount} onClick={() => save(true)}>{t("Save and add another (or swipe up on Save)")}</button>
      </div>
    </Sheet>
  );
}

/** `scan`: opened to read a receipt, so the photo picker comes up straight away. */
export function SmartAdd({ open, scan: scanNow, onClose }: { open: boolean; scan?: boolean; onClose: () => void }) {
  const s = useTally();
  const [text, setText] = useState("");
  const [scanning, setScanning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setText(""); setError(null); setFixes({}); setEditing(null); if (scanNow) fileRef.current?.click(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Corrections belong to the line they were made on, so typing another line keeps them.
  const [fixes, setFixes] = useState<Record<string, Partial<Draft>>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const { rows, skipped } = useMemo(() => {
    const seen = new Map<string, number>();
    const rows: { key: string; draft: Draft }[] = [], skipped: string[] = [];
    for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      const n = (seen.get(line) ?? 0) + 1;
      seen.set(line, n);
      const p = parseExpense(line);
      if (p) rows.push({ key: `${line}#${n}`, draft: draftFrom(p, s) });
      else skipped.push(line);
    }
    return { rows, skipped };
  }, [text, s]);
  const drafts = rows.map((r) => ({ key: r.key, draft: { ...r.draft, ...fixes[r.key] } }));
  const fix = (key: string, patch: Partial<Draft>) => setFixes((f) => ({ ...f, [key]: { ...f[key], ...patch } }));
  const asking = drafts.some((d) => d.draft.unsure.length > 0);
  const ready = drafts.length > 0 && !asking && drafts.every((d) => d.draft.amount > 0);

  const save = () => {
    if (!ready) return;
    const list = drafts.map((d) => d.draft);
    const undo = saveDrafts(list);
    const spent = list.filter((d) => d.kind === "expense").reduce((sum, d) => sum + yourShare(d.amount, d.splitWays), 0);
    const came = list.filter((d) => d.kind === "income").reduce((sum, d) => sum + d.amount, 0);
    showToast([t("Saved {n}", { n: list.length }), spent ? t("{amount} your share", { amount: formatMoney(spent) }) : "", came ? t("{amount} came in", { amount: formatMoney(came) }) : ""].filter(Boolean).join(" · "), undo);
    onClose();
  };

  const scan = async (file: File) => {
    const large = fileTooBig(file, "photo");
    setError(large);
    if (large) return;
    setScanning("Loading text reader…");
    try {
      // Tesseract runs in the browser (WebAssembly); the image never leaves the device.
      const { createWorker } = await import("tesseract.js");
      setScanning("Reading receipt…");
      // Every file comes from Tally itself (see vite.config.ts), never a CDN.
      const worker = await createWorker("eng", 1, {
        workerPath: `${__OCR_BASE__}/worker.min.js`, corePath: `${__OCR_BASE__}/core`, langPath: `${__OCR_BASE__}/lang`, workerBlobURL: false,
      });
      const { data } = await worker.recognize(file);
      await worker.terminate();
      const r = parseReceipt(data.text.split("\n"));
      if (!r.total) { setError("Couldn't find a total. Type the amount instead."); return; }
      const line = `${(r.total / 100).toFixed(2).replace(/\.00$/, "")}${r.merchant ? " at " + r.merchant.toLowerCase() : ""}`;
      setText((t) => (t ? t + "\n" + line : line));
    } catch {
      setError("Couldn't read that image. Check your connection the first time (the reader downloads once), or type it.");
    } finally {
      setScanning(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("Type or scan")}>
      <label className="field">
        <span>{t("Write it how you'd say it, one per line")}</span>
        <textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)}
          placeholder={"lunch 350 at chutneys, split with arjun\nauto 120\nsalary 85k credited"} />
      </label>
      <p className="t-muted tiny" style={{ margin: 0 }}>{t("Tip: tap the microphone on your phone's keyboard to dictate instead of typing.")}</p>

      <div className="row gap8">
        <button className="btn fit" onClick={() => fileRef.current?.click()} disabled={!!scanning}>
          <Icon name="scan" size={18} />{scanning ?? t("Scan a receipt photo")}
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void scan(f); }} />
      </div>
      {error && <p className="small" style={{ color: "var(--danger)", margin: 0 }}>{error}</p>}

      {drafts.length > 0 && (
        <div className="card flush divided" style={{ background: "var(--surface-2)" }}>
          {drafts.map(({ key, draft }) => (
            <SmartRow key={key} draft={draft} open={editing === key} onToggle={() => setEditing(editing === key ? null : key)} onFix={(patch) => fix(key, patch)} />
          ))}
        </div>
      )}
      {skipped.map((line, i) => (
        <p key={i} className="small" style={{ margin: 0, color: "var(--warn)" }}>{t("No amount in “{line}”. Add one, like “auto 120”.", { line: line.length > 40 ? `${line.slice(0, 40)}…` : line })}</p>
      ))}

      <button className="btn primary block" disabled={!ready} onClick={save}>
        {asking ? t("Answer the question above")
          : drafts.length > 1 ? (drafts.every((d) => d.draft.kind === "expense") ? t("Log {n} expenses", { n: drafts.length }) : t("Save {n}", { n: drafts.length }))
          : drafts[0]?.draft.kind === "income" ? t("Save income") : t("Log expense")}
      </button>
      <p className="t-muted tiny" style={{ margin: 0 }}>{t("Understood in your browser. Nothing you type is sent anywhere.")}</p>
    </Sheet>
  );
}

/** One line as Tally understood it. Asks what it can't tell, and opens to correct the rest. */
function SmartRow({ draft: d, open, onToggle, onFix }: { draft: Draft; open: boolean; onToggle: () => void; onFix: (patch: Partial<Draft>) => void }) {
  const income = d.kind === "income";
  const title = d.name || (income ? t("Income") : categoryMeta(d.category).title);
  const [amount, setAmount] = useState("");
  useEffect(() => { if (open) setAmount(String(d.amount / 100)); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const answered = (what: Draft["unsure"][number]) => d.unsure.filter((u) => u !== what);
  const pick = (value: number) => onFix({ amount: value, unsure: answered("amount") });
  const direction = (kind: Draft["kind"]) => onFix({ kind, unsure: answered("kind") });
  const together = d.choices.reduce((sum, c) => sum + c, 0);
  return (
    <div className="col gap8" style={{ padding: 14 }}>
      <div className="row gap12">
        {income ? <span className="cat-icon income-icon" style={{ width: 32, height: 32 }}><Icon name="download" size={16} /></span> : <CategoryIcon category={d.category} size={32} />}
        <span className="grow t-strong ellipsis">{title}</span>
        <span className={`t-strong num${income ? " in" : ""}`}>{income ? "+" : ""}{formatMoney(d.amount, { showPaise: true })}</span>
        <button className="btn ghost small-btn" aria-expanded={open} aria-label={open ? t("Done") : t("Edit {name}", { name: title })} onClick={onToggle}>{open ? t("Done") : t("Edit")}</button>
      </div>

      {d.unsure.includes("amount") && (
        <div className="col gap8" role="group" aria-label={t("Which is the amount?")}>
          <span className="small t-strong">{t("Which is the amount?")}</span>
          <div className="row gap8 wrap">
            {d.choices.map((c) => <button key={c} className="chip" onClick={() => pick(c)}>{formatMoney(c, { showPaise: true })}</button>)}
            {d.choices.length > 1 && <button className="chip" onClick={() => pick(together)}>{t("{amount} together", { amount: formatMoney(together, { showPaise: true }) })}</button>}
          </div>
        </div>
      )}
      {d.unsure.includes("kind") && (
        <div className="col gap8" role="group" aria-label={t("Did you spend this, or did it come in?")}>
          <span className="small t-strong">{t("Did you spend this, or did it come in?")}</span>
          <div className="row gap8 wrap">
            <button className="chip" onClick={() => direction("expense")}>{t("I spent it")}</button>
            <button className="chip" onClick={() => direction("income")}>{t("It came in")}</button>
          </div>
        </div>
      )}

      {open ? (
        <div className="col gap8">
          <div className="view-switch" role="group" aria-label={t("What are you adding?")}>
            <button aria-pressed={!income} onClick={() => direction("expense")}>{t("Expense")}</button>
            <button aria-pressed={income} onClick={() => direction("income")}>{t("Income")}</button>
          </div>
          <div className="row gap8">
            <Field label={`${t("Amount")} (${currencySymbol()})`}>
              <input type="text" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); pick(parsePaise(e.target.value) ?? 0); }} />
            </Field>
            <Field label={t("Date")}>
              <input type="date" value={toLocalInput(d.date)} max={toLocalInput(new Date())} onChange={(e) => {
                if (!e.target.value) return;
                const [y, m, day] = e.target.value.split("-").map(Number);
                onFix({ date: new Date(y, m - 1, day, d.date.getHours(), d.date.getMinutes()) });
              }} />
            </Field>
          </div>
          <Field label={income ? t("From") : t("Merchant or note")}><input type="text" value={d.name} onChange={(e) => onFix({ name: e.target.value })} /></Field>
          {!income && <CategorySelect label={t("Category")} value={d.category} onChange={(category) => onFix({ category, sub: undefined })} />}
          <AccountSelect label={income ? t("Received in") : t("Paid from")} value={d.account} onChange={(account) => onFix({ account })} />
        </div>
      ) : (
        <div className="row gap4 wrap">
          <span className="tag">{income ? (d.paysBack ? t("Pays you back") : t("Income")) : categoryMeta(d.category).title}</span>
          {d.note && <span className="tag">{d.note}</span>}
          <span className="tag">{sameDayLabel(d.date)}</span>
          <span className="tag">{d.account}</span>
          {!income && d.sub && <span className="tag">{d.sub}</span>}
          {!income && d.tags.map((x) => <span key={x} className="tag">#{x}</span>)}
          {!income && d.splitWays > 1 && (
            <span className="tag accent">
              Split {d.splitWith.length ? "with " + d.splitWith.join(", ") : d.splitWays + " ways"} · you {formatMoney(yourShare(d.amount, d.splitWays))}
            </span>
          )}
        </div>
      )}
      {income && d.paysBack && (
        <button className="btn ghost small-btn" style={{ alignSelf: "flex-start" }} onClick={() => onFix({ paysBack: undefined })}>
          {t("{name} isn't paying me back. Save it as income", { name: d.paysBack })}
        </button>
      )}
    </div>
  );
}

function sameDayLabel(d: Date) {
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}) });
}
