import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/bricolage-grotesque";
import "./landing.css";
import { parseExpense, yourShare, type ParsedExpense } from "../core/smartParser";
import { sameDay } from "../core/budget";
import { snapshot } from "../core/safeToSpend";
import { formatMoney } from "../core/money";
import { categoryMeta } from "../core/categories";

/**
 * The hero demo: Tally's real parser and budget maths, on a sample month. Nothing is stored.
 *
 * The sample is always on day 18 of a 30-day month, so index.html can carry the same figures and
 * nothing changes when this script starts. e2e/landing.spec.ts checks that they match.
 */
const BUDGET = 30_000_00; // paise
const SPENT_BEFORE = 15_050_00;
const SAMPLE_DAY = new Date(2026, 5, 18);
const now = new Date();
const logged: ParsedExpense[] = [];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLInputElement>("demo-input");
const parseOut = $("demo-parse");
const log = $("demo-log");

const total = (list: ParsedExpense[]) => list.filter((p) => p.kind === "expense").reduce((t, p) => t + yourShare(p.amount, p.splitWays), 0);

function renderBudget() {
  const today = total(logged.filter((p) => sameDay(p.date, now)));
  const earlier = total(logged) - today;
  const snap = snapshot(BUDGET, SPENT_BEFORE + earlier + today, today, SAMPLE_DAY);
  $("demo-safe").textContent = formatMoney(snap.leftToday);
  $("demo-spent").textContent = formatMoney(snap.spent);
  $("demo-left").textContent = formatMoney(snap.left);
  $("demo-days").textContent = String(snap.daysLeft);
  $("demo-bar").style.width = `${Math.min(snap.fractionUsed, 1) * 100}%`;
}

function field(label: string, value: string, tint?: string) {
  const wrap = document.createElement("div");
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = label;
  dd.textContent = value;
  if (tint) dd.style.setProperty("--tint", tint);
  if (tint) dd.className = "cat";
  wrap.append(dt, dd);
  return wrap;
}

function renderParse() {
  const p = parseExpense(input.value, now);
  parseOut.replaceChildren();
  if (!p) {
    parseOut.append(field("Waiting for", "an amount, like 350 or 1.2k"));
    return;
  }
  const meta = categoryMeta(p.category);
  parseOut.append(field("Amount", formatMoney(p.amount, { showPaise: true })));
  if (p.splitWays > 1) parseOut.append(field("Your share", `${formatMoney(yourShare(p.amount, p.splitWays))} of ${p.splitWays}`));
  if (p.kind === "income") parseOut.append(field("Money in", p.source ?? "Income"));
  else parseOut.append(field("Category", meta.title, meta.tint));
  if (p.merchant) parseOut.append(field("At", p.merchant));
  if (p.note) parseOut.append(field("Note", p.note));
  if (p.splitWith.length) parseOut.append(field("Split with", p.splitWith.join(", ")));
  if (p.account) parseOut.append(field("Paid by", p.account));
  if (!sameDay(p.date, now)) parseOut.append(field("When", p.date.toLocaleDateString([], { day: "numeric", month: "short" })));
}

function renderLog() {
  log.replaceChildren(...logged.slice(-3).reverse().map((p) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    const amt = document.createElement("span");
    name.textContent = p.source || p.merchant || p.note || categoryMeta(p.category).title;
    amt.textContent = `${p.kind === "income" ? "+" : "−"}${formatMoney(yourShare(p.amount, p.splitWays))}`;
    amt.className = "num";
    li.style.setProperty("--tint", categoryMeta(p.category).tint);
    li.append(name, amt);
    return li;
  }));
}

// Proof that the demo is local: count network requests the page makes after the first keystroke.
let watching = false;
let requests = 0;
function watchNetwork() {
  if (watching || typeof PerformanceObserver === "undefined") return;
  watching = true;
  try {
    new PerformanceObserver((list) => {
      requests += list.getEntries().length;
      $("demo-requests").textContent = String(requests);
    }).observe({ type: "resource" });
  } catch {
    // Older browsers: leave the counter at 0 rather than guess.
  }
}

input.addEventListener("input", () => { watchNetwork(); renderParse(); });
$("demo-form").addEventListener("submit", (e) => {
  e.preventDefault();
  watchNetwork();
  const p = parseExpense(input.value, now);
  if (!p) { input.focus(); return; }
  logged.push(p);
  input.value = "";
  renderParse();
  renderLog();
  renderBudget();
});
document.querySelectorAll<HTMLButtonElement>("[data-try]").forEach((b) => b.addEventListener("click", () => {
  watchNetwork();
  input.value = b.dataset.try ?? "";
  renderParse();
  input.focus();
}));

// People who already use Tally on this device get straight to their data.
try {
  if (localStorage.getItem("tally:onboarded")) {
    document.querySelectorAll("[data-open-app]").forEach((a) => { a.textContent = "Open your Tally"; });
  }
} catch {
  // Storage blocked: keep the default label.
}

renderParse();
renderBudget();
document.documentElement.dataset.demo = "ready";
