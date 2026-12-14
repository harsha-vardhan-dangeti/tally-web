import { evaluate, MAX_AMOUNT } from "./money";
import { guessCategory, type Category } from "./categories";
import { addDays } from "./budget";

export interface ParsedExpense {
  /** "income" is money that came in: a salary, a refund, someone paying you. */
  kind: "expense" | "income";
  amount: number; // paise
  merchant: string | null;
  note: string;
  category: Category;
  splitWith: string[];
  splitWays: number;
  account: string | null;
  date: Date;
  /** "#goa #trip" → ["goa", "trip"]. */
  tags: string[];
  /** Where income came from: "Salary", "Refund" or a name. Null for spending. */
  source: string | null;
  /** What the words don't settle, so the person has to say before it's saved. */
  unsure: ("amount" | "kind")[];
  /** The numbers that could be the amount (paise), when that's unsure. */
  choices: number[];
}

/** Tags in free text: "#goa", "#work-trip". Lowercase, without the #. */
export function tagsIn(text: string): string[] {
  return [...new Set([...text.matchAll(/(?:^|\s)#([\p{L}\p{N}][\p{L}\p{N}_-]{0,29})/gu)].map((m) => m[1].toLowerCase()))];
}

/** What each of the others pays of a bill split equally. */
export const equalShare = (amount: number, ways: number) => Math.floor(amount / Math.max(ways, 1));
/** Your part of a bill split equally. Whoever paid keeps the odd paise, so everyone's parts add up to the bill. */
export const yourShare = (amount: number, ways: number, paidBy = "") =>
  (paidBy.trim() ? equalShare(amount, ways) : amount - equalShare(amount, ways) * (Math.max(ways, 1) - 1));
/** Your part of an expense: the amount set for an unequal split, else an equal share. */
export const myShareOf = (e: { amount: number; splitWays: number; myShare?: number; paidBy?: string }) => e.myShare ?? yourShare(e.amount, e.splitWays, e.paidBy);

export const titleCase = (s: string) =>
  s.split(" ").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

function cut(text: string, m: { index: number; 0: string }): string {
  return text.slice(0, m.index) + " " + text.slice(m.index + m[0].length);
}

// ---------- dates ----------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Takes a date that has already come out of the text: "yesterday", "5 oct", "on the 5th", "last friday", "05/11/2026". */
function takeDate(text: string, now: Date): { date: Date; text: string } {
  const on = (y: number, m: number, d: number): Date | null => {
    const x = new Date(y, m, d, now.getHours(), now.getMinutes(), now.getSeconds());
    return x.getMonth() === m && x.getDate() === d ? x : null;
  };
  // Without a year, the last time that day came round.
  const past = (m: number, d: number, year?: string) => {
    if (year) return on(Number(year.length === 2 ? `20${year}` : year), m, d);
    const x = on(now.getFullYear(), m, d);
    return x && x > now ? on(now.getFullYear() - 1, m, d) : x;
  };
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3));
  const rules: [RegExp, (m: RegExpExecArray) => Date | null][] = [
    [/\bday before yesterday\b/, () => addDays(now, -2)],
    [/\b(?:yesterday|last night)\b/, () => addDays(now, -1)],
    [/\btoday\b/, () => now],
    [/\b(\d{1,2}|a)\s+(day|week)s?\s+ago\b/, (m) => addDays(now, -(m[1] === "a" ? 1 : Number(m[1])) * (m[2] === "week" ? 7 : 1))],
    [/\b(?:on\s+)?(20\d\d)-(\d{1,2})-(\d{1,2})\b/, (m) => on(Number(m[1]), Number(m[2]) - 1, Number(m[3]))],
    [/\b(?:on\s+)?(\d{1,2})([/.-])(\d{1,2})\2(20\d\d|\d\d)\b/, (m) => past(Number(m[3]) - 1, Number(m[1]), m[4])],
    [/\bon\s+(\d{1,2})\/(\d{1,2})\b(?!\/)/, (m) => past(Number(m[2]) - 1, Number(m[1]))],
    // On its own, "1/2" or "3/4" is a fraction.
    [/(?<![\d/.])(?![123]\/[234]\b)(\d{1,2})\/(\d{1,2})\b(?!\/)/, (m) => past(Number(m[2]) - 1, Number(m[1]))],
    [new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MONTH}\\b(?:,?\\s*(20\\d\\d)\\b)?`), (m) => past(month(m[2]), Number(m[1]), m[3])],
    [new RegExp(`\\b(?:on\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\p{L}\\d]|[.,]\\d|\\s*(?:k|lakhs?|lacs?)\\b)`, "u"), (m) => past(month(m[1]), Number(m[2]))],
    [/\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b(?!\s+(?:floor|street|main|cross|birthday))/, (m) => {
      for (let back = 0; back < 3; back++) {
        const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
        const x = on(first.getFullYear(), first.getMonth(), Number(m[1]));
        if (x && x <= now) return x;
      }
      return null;
    }],
    [/\b(last|on)\s+(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)?\b/, (m) => {
      const back = (now.getDay() - WEEKDAYS.indexOf(m[2]) + 7) % 7;
      return addDays(now, -(back || (m[1] === "last" ? 7 : 0)));
    }],
  ];
  for (const [re, read] of rules) {
    const m = re.exec(text);
    const date = m && read(m);
    if (date) return { date, text: cut(text, m) };
  }
  return { date: now, text };
}

// ---------- the amount ----------

const NUMBER = "\\d[\\d,]*(?:\\.\\d+)?";
const AMOUNT = new RegExp(
  `(?<![\\p{L}\\d.])(rs\\.?\\s*|inr\\s*|rupees?\\s*)?(${NUMBER}(?:\\s*[+x×*]\\s*${NUMBER})*)`
  + "(?:\\s*(k|thousand|lakhs?|lacs?|lkh|l|cr|crores?)(?![\\p{L}\\d]))?(?:\\s*(rs\\.?|rupees?|inr|bucks|/-|/=)(?![\\p{L}\\d]))?(?![\\p{L}\\d])", "gu");
/** What a number counts when it isn't money: "2 kg", "3 nights", "20%". */
const QUANTITY = /^\s*(?:%|(?:percent|kgs?|g|gms?|grams?|ml|ltrs?|lit(?:re|er)s?|kms?|m|cm|mm|inch(?:es)?|ft|sqft|gb|tb|mb|mbps|mah|watts?|hrs?|hours?|mins?|minutes?|days?|nights?|weeks?|months?|years?|yrs?|pcs?|pieces?|plates?|packs?|packets?|bottles?|cups?|boxes|dozen|people|persons?|pax|friends?|guests?|tickets?|seats?|items?|units?|am|pm|ways?)\b)/;
/** "4k tv", "5k run": the k is part of a name. */
const NAMED_K = /^\s*(?:tv|television|monitor|display|screen|video|camera|run|marathon|race|steps)\b/;
/** "ending 4321", "order no 123": a number that identifies something. */
const LABEL = /(?:\b(?:ending(?:\s+in)?|no\.?|number|flat|gate|platform|pnr|order|invoice|ref)|x{2,}|#)\s*$/;
const DRINK = /\b(?:milk|petrol|diesel|water|oil|fuel|juice|curd|paint|cola|coke|pepsi|beer)\b/;
const SCALE: Record<string, number> = { k: 1e3, t: 1e3, l: 1e5, c: 1e7 };

interface Candidate { index: number; 0: string; paise: number; strong: boolean; quantity: boolean; label: boolean }

function candidates(text: string): Candidate[] {
  const out: Candidate[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const [whole, before, digits, unit, after] = m;
    const rest = text.slice(m.index + whole.length);
    // Phone and account numbers.
    if (!before && !after && digits.replace(/\D/g, "").length >= 10) continue;
    const value = evaluate(digits.replace(/,/g, ""));
    const paise = Math.round((value ?? 0) * (unit ? SCALE[unit[0]] : 1) * 100);
    if (!(paise > 0) || paise > MAX_AMOUNT) continue;
    const litres = unit === "l" || unit === "lkh";
    out.push({
      index: m.index, 0: whole, paise,
      strong: !!before || !!after || (!!unit && !litres && !(unit === "k" && NAMED_K.test(rest))) || /[+x×*]/.test(digits),
      quantity: (!unit && !after && QUANTITY.test(rest)) || (unit === "k" && NAMED_K.test(rest)),
      label: !before && LABEL.test(text.slice(0, m.index)),
    });
    const last = out[out.length - 1], prev = out[out.length - 2];
    // "2 lakh 50 thousand" is one amount.
    if (prev?.strong && last.strong && unit && !before && paise < prev.paise && /^\s*$/.test(text.slice(prev.index + prev[0].length, m.index))) {
      out.splice(-2, 2, { ...prev, 0: text.slice(prev.index, m.index + whole.length), paise: prev.paise + paise });
      continue;
    }
    // "1.2L" is a lakh; "milk 2l 120" is two litres.
    if (litres) {
      if (DRINK.test(text)) last.quantity = true;
      else last.strong = unit === "lkh";
    }
  }
  return out;
}

/**
 * Which number is the amount. One with a currency or "k" wins; otherwise the largest, when the others
 * are clearly counts, sizes or years. When they aren't, `choices` holds every number it could be.
 */
function pickAmount(text: string): { hit: Candidate; choices: number[] } | null {
  const all = candidates(text);
  let list = all.filter((c) => !c.quantity && !c.label);
  if (!list.length) list = all.filter((c) => c.label && !c.quantity);
  if (!list.length) {
    // "recharge 299 month": probably the amount, but it reads like a quantity.
    const big = all.filter((c) => !c.strong && c.paise > 31_00).sort((a, b) => b.paise - a.paise)[0];
    return big ? { hit: big, choices: [big.paise] } : null;
  }
  const total = list.find((c) => /\btotal(?:\s+(?:of|is|was))?[\s:=]*$/.test(text.slice(0, c.index)));
  if (total) return { hit: total, choices: [] };
  const strong = list.filter((c) => c.strong);
  const unique = (cs: Candidate[]) => [...new Set([...cs].sort((a, b) => a.index - b.index).map((c) => c.paise))];
  if (strong.length) {
    const choices = unique(strong);
    return { hit: strong[0], choices: choices.length > 1 ? choices : [] };
  }
  const isYear = (c: Candidate) => /^\s*(?:19[89]|20[0-4])\d\s*$/.test(c[0]);
  const others = list.filter((c) => !isYear(c));
  const ranked = [...(others.some((c) => c.paise > 31_00) ? others : list)].sort((a, b) => b.paise - a.paise);
  const hit = ranked[0];
  const explained = (c: Candidate) => (isYear(c) && c.paise < hit.paise) || (c.paise <= 31_00 && hit.paise >= c.paise * 5);
  const doubts = list.filter((c) => c !== hit && c.paise !== hit.paise && !explained(c));
  return { hit, choices: doubts.length ? unique([hit, ...doubts]) : [] };
}

// ---------- money in or out ----------

const REFUND = /\b(?:refund(?:ed)?|cashback|reversal|reversed)\b/;
const INCOME = /\b(?:salary|stipend|pension|bonus|dividends?|credited|received|sold|paid me)\b/;
const SPENDING = /\b(?:paid(?! me)|pay|gave|give|sent|bought|spent)\b/;
/** People you pay: "maid salary 3000" is spending. */
const STAFF = /\b(?:maid|driver|cook|cleaner|nanny|watchman|security guard|staff|gardener|tutor|helper|servant|employee)(?:'?s)?\b/;
const SOURCES: [RegExp, string][] = [
  [REFUND, "Refund"], [/\b(?:salary|stipend)\b/, "Salary"], [/\bfreelanc(?:e|ing)\b/, "Freelance"], [/\binterest\b/, "Interest"], [/\bdividends?\b/, "Dividend"],
  [/\brent\b/, "Rent received"], [/\bpension\b/, "Pension"], [/\bbonus\b/, "Bonus"], [/\bgift\b/, "Gift"],
];

function moneyIn(text: string, hit: Candidate): "yes" | "no" | "unclear" {
  if (STAFF.test(text)) return "no";
  if (REFUND.test(text)) return "yes";
  // "got 2000 from mom", but not "got 2 shirts 1500".
  const got = /\bgot\s*$/.test(text.slice(0, hit.index));
  if (!got && !INCOME.test(text)) return "no";
  return SPENDING.test(text) ? "unclear" : "yes";
}

/** "lunch 350 at chutneys, split with arjun" → structured expense. Runs entirely in the browser. */
export function parseExpense(line: string, now = new Date()): ParsedExpense | null {
  const tags = tagsIn(line);
  let text = " " + line.replace(/(\d)\s?L(?![\p{L}\d])/gu, "$1 lkh").toLowerCase()
    .replace(/(?:^|\s)#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu, " ").replace(/[₹$€£৳]/g, " rs ").replace(/\t/g, " ") + " ";

  const dated = takeDate(text, now);
  const { date } = dated;
  // A time of day isn't an amount.
  text = dated.text.replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*[ap]m\b|\b(?:at\s+)?\d{1,2}:\d{2}\b/g, " ");

  let splitWays = 1;
  let splitWith: string[] = [];
  let m = /\bsplit\s+with\s+(\d{1,2})\s+(?:friends?|people|others?|persons?|colleagues|roommates|flatmates)\b/.exec(text);
  if (m) {
    splitWays = Number(m[1]) + 1;
    text = cut(text, m);
  } else {
    m = /\bsplit\s+(?:in\s+|into\s+|by\s+|between\s+|among\s+)?(\d{1,2})(?:\s*(?:ways?|people|persons|friends))?(?![\p{L}\d]|[.,]\d|\s*(?:k|lakhs?|lacs?)\b)/u.exec(text);
    // "split 40 with ravi": with no other number, 40 is the amount.
    if (m && Number(m[1]) > 1 && Number(m[1]) <= 50 && pickAmount(cut(text, m))) {
      splitWays = Number(m[1]);
      // "split 3 with ravi, arjun": the names are still to be read.
      text = `${text.slice(0, m.index)} ${/^\s+with\s/.test(text.slice(m.index + m[0].length)) ? "split" : ""}${text.slice(m.index + m[0].length)}`;
    }
  }

  let picked = pickAmount(text);
  if (!picked) {
    // "coffee180", typed without the space.
    text = text.replace(/(?<![\p{L}\d])(\p{L}{3,})(?=\d)/gu, "$1 ");
    picked = pickAmount(text);
  }
  if (!picked) return null;
  const flow = moneyIn(text, picked.hit);
  text = cut(text, picked.hit).replace(/\b(?:rs\.?|inr|rupees?)(?=\s|$)/g, " ");

  let account: string | null = null;
  const accounts: [string, string][] = [
    ["debit card", "Debit card"], ["credit card", "Credit card"], ["card", "Credit card"], ["cash", "Cash"],
    ["upi", "UPI"], ["gpay", "UPI"], ["phonepe", "UPI"], ["paytm", "UPI"],
  ];
  for (const [word, name] of accounts) {
    const am = new RegExp(`\\b(?:(?:by|via|using|on|with)\\s+)?${word}\\b`, "i").exec(text);
    if (am) {
      account = name;
      text = cut(text, am);
      break;
    }
  }

  if (splitWays === 1 || /\bsplit\s+with\s/.test(text)) {
    // Names can be a list ("ravi, priya and arjun"); the list ends at a full stop, the end, or the next detail.
    m = /split\s+(?:with|between)\s+(.+?)(?=\.|$|,?\s+at\s|,?\s+on\s|,?\s+using\s|,?\s+via\s)/i.exec(text);
    if (m) {
      splitWith = m[1]
        .split(/[,&]/)
        .flatMap((p) => p.split(" and "))
        .map((n) => n.trim())
        .filter((n) => n && n !== "me")
        .map(titleCase);
      splitWays = Math.max(splitWays, splitWith.length + 1);
      text = cut(text, m);
    }
  }

  let merchant: string | null = null;
  m = /\b(?:at|from)\s+([a-z0-9'&.\- ]+?)(?=,|$|\s+for\s|\s+on\s)/i.exec(text);
  if (m) {
    const name = m[1].trim();
    if (name) merchant = titleCase(name);
    text = cut(text, m);
  }

  const income = flow !== "no";
  let source: string | null = null;
  if (income) {
    const known = SOURCES.find(([re]) => re.test(text));
    const payer = /(\p{L}+)\s+paid me(?:\s+back)?\b/u.exec(text);
    source = known?.[1] ?? merchant ?? (payer ? titleCase(payer[1]) : "Other");
    if (known) text = text.replace(known[0], " ");
    if (payer) text = cut(text, payer);
    text = text.replace(/\b(?:credited|received|got|payment|to|in|into|my|account)\b/g, " ");
    // "refund from amazon": the source is "Refund", and Amazon goes in the note.
    if (known && merchant) text = `${merchant} ${text}`;
    merchant = null;
  }

  const note = text
    .replace(/\b(for|on|spent|paid)\b/g, " ")
    .split(/[\s,;:]|(?<!\d)[.-]|[.-](?!\d)/)
    .filter(Boolean)
    .join(" ");

  return {
    kind: income ? "income" : "expense",
    amount: picked.hit.paise,
    merchant,
    note: note ? note[0].toUpperCase() + note.slice(1) : "",
    category: guessCategory(`${note} ${merchant ?? ""}`),
    splitWith: income ? [] : splitWith,
    splitWays: income ? 1 : splitWays,
    account,
    date,
    tags,
    source,
    unsure: [...(picked.choices.length ? ["amount" as const] : []), ...(flow === "unclear" ? ["kind" as const] : [])],
    choices: picked.choices,
  };
}

export function parseLines(text: string, now = new Date()): ParsedExpense[] {
  return text.split(/\r?\n/).map((l) => parseExpense(l, now)).filter((p): p is ParsedExpense => p !== null);
}
