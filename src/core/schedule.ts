/**
 * When repeating things fall due: bills every week, month or year. Each period has a key
 * ("2026-11", "2026", "w2026-11-09") so a payment is added once per period, on any device.
 */

export type Every = "week" | "month" | "year";

export interface Repeat {
  every?: Every; // missing: monthly
  day: number; // day of the month, 1–31 (month and year); shorter months use their last day
  weekday?: number; // 0 = Sunday … 6 (week)
  month?: number; // 0 = January … 11 (year)
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const mondayOf = (d: Date) => { const m = midnight(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };

/** Day `day` of a month, or the month's last day when it's shorter. */
const dayOf = (year: number, month: number, day: number) => new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()), 9);

/** The due date within the period containing `now` (this week, month or year). */
export function dueInPeriod(r: Repeat, now: Date): Date {
  const every = r.every ?? "month";
  if (every === "week") {
    const mon = mondayOf(now);
    return new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + (((r.weekday ?? 1) + 6) % 7), 9);
  }
  if (every === "year") return dayOf(now.getFullYear(), r.month ?? 0, r.day);
  return dayOf(now.getFullYear(), now.getMonth(), r.day);
}

/** Key of the period containing `now`, matching the keys stored as "last logged". */
export function periodKey(r: Repeat, now: Date): string {
  const every = r.every ?? "month";
  if (every === "week") return `w${ymd(mondayOf(now))}`;
  if (every === "year") return String(now.getFullYear());
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
}

/** The next due date on or after today. */
export function nextDueDate(r: Repeat, from = new Date()): Date {
  const today = midnight(from);
  const due = midnight(dueInPeriod(r, from));
  return due >= today ? due : midnight(dueInPeriod(r, shift(r, from, 1)));
}

/** The first day of the period `n` periods from the one containing `d`. */
function shift(r: Repeat, d: Date, n: number): Date {
  const every = r.every ?? "month";
  if (every === "week") { const m = mondayOf(d); return new Date(m.getFullYear(), m.getMonth(), m.getDate() + 7 * n); }
  if (every === "year") return new Date(d.getFullYear() + n, 0, 1);
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** The due dates from `start` up to, but not on, `end`. */
export function duesBetween(r: Repeat, start: Date, end: Date): Date[] {
  const out: Date[] = [];
  for (let d = shift(r, start, 0); d < end; d = shift(r, d, 1)) {
    const due = dueInPeriod(r, d);
    if (due >= start && due < end) out.push(due);
  }
  return out;
}

/** The key of the period before the one containing `now`. */
export const lastPeriodKey = (r: Repeat, now: Date) => periodKey(r, shift(r, now, -1));

/** The due date in the period a key stands for, or null when it isn't one of this repeat's keys. */
export function dueForKey(r: Repeat, key: string): Date | null {
  const m = /^(w)?(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(key);
  if (!m) return null;
  const start = new Date(Number(m[2]), m[3] ? Number(m[3]) - 1 : 0, m[4] ? Number(m[4]) : 1);
  return periodKey(r, start) === key ? dueInPeriod(r, start) : null;
}

/**
 * Every due date up to today in the periods after `lastKey`, the last one added. With no last one
 * there's no telling when it began, so only this period's counts. At most a year of weeks.
 */
export function duesSince(r: Repeat, lastKey: string, now: Date): Date[] {
  const last = dueForKey(r, lastKey);
  const out: Date[] = [];
  for (let d = last ? shift(r, last, 1) : shift(r, now, 0); d <= now; d = shift(r, d, 1)) {
    const due = dueInPeriod(r, d);
    if (midnight(due) <= now) out.push(due);
  }
  return out.slice(-53);
}

/** A cost spread over a month, for "subscriptions cost ₹X a month". */
export const monthlyEquivalent = (amount: number, every: Every = "month") =>
  every === "week" ? Math.round((amount * 52) / 12) : every === "year" ? Math.round(amount / 12) : amount;

export const EVERY_LABEL: Record<Every, string> = { week: "Every week", month: "Every month", year: "Every year" };
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
