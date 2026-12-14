import { describe, expect, it } from "vitest";
import { parseExpense, parseLines } from "./smartParser";

const now = new Date(2026, 11, 14, 18); // Monday 14 December 2026
const p = (text: string) => parseExpense(text, now)!;
const rupees = (text: string) => { const r = parseExpense(text, now); return r && r.amount / 100; };
const day = (text: string) => p(text).date.toLocaleDateString("en-CA");

describe("sentences that already worked", () => {
  it.each([
    ["chai 20 gpay", 20], ["petrol 2k yesterday", 2000], ["rent 15k paid", 15000], ["auto 120", 120], ["groceries 850 card", 850],
    ["₹1.2k amazon", 1200], ["dinner 1,800 split 3 ways yesterday", 1800], ["lunch 350 at chutneys, split with arjun", 350],
    ["450 swiggy hdfc regalia", 450], ["movie 600 split with ravi and priya", 600], ["coffee rs 99.50", 99.5], ["Rs.250 parking", 250],
    ["7up 40", 40], ["1,20,000 bike", 120000], ["coffee180", 180],
  ])("%s", (text, amount) => expect(rupees(text)).toBe(amount));
});

describe("the amount", () => {
  it.each([
    ["laptop 1.2 lakh", 120_000], ["car 8.5 lakhs", 850_000], ["bike 1 lac", 100_000], ["laptop 1.2L", 120_000], ["flat 1.5 crore", 15_000_000],
    ["iphone 15 79900", 79_900], ["bought 2 coffees 180", 180], ["dinner 2400 for 4", 2400], ["dinner for 4 people 2400", 2400],
    ["galaxy s23 90000", 90_000], ["5g recharge 299", 299], ["milk 2l 120", 120], ["rice 5 kg 400", 400], ["petrol 5 litres 510", 510],
    ["shoes 20% off 2500", 2500], ["4k tv 35000", 35_000], ["insurance 2026 12000", 12_000], ["cab at 9pm 350", 350], ["cab 8:30 pm 350", 350],
    ["card ending 4321 900", 900], ["hotel 3 nights 9000", 9000], ["pen drive 64gb 800", 800], ["3 x 120 samosa", 360], ["250+120 lunch", 370],
    ["2 coffees rs 180", 180], ["80/- tea", 80], ["tea 80/-", 80], ["called 9876543210 500", 500], ["gold 2 lakh 50 thousand", 250_000],
  ])("%s", (text, amount) => {
    expect(rupees(text)).toBe(amount);
    expect(p(text).unsure).toEqual([]);
  });

  it("finds none in a quantity on its own", () => {
    for (const x of ["bought 2 kg rice", "20% off", "5 nights", "meet at 9pm", "lunch on 5 oct"]) expect(parseExpense(x, now)).toBeNull();
  });

  it("asks when more than one number could be it", () => {
    const r = p("coffee 180 sandwich 250");
    expect(r.unsure).toEqual(["amount"]);
    expect(r.choices).toEqual([18_000, 25_000]);
    expect(p("flight 234 5400").unsure).toEqual(["amount"]);
    expect(p("samosa 20 chai 10").unsure).toEqual(["amount"]);
  });

  it("keeps the other numbers in the note", () => {
    expect(p("1.5l water 40").note).toBe("1.5l water");
    expect(p("iphone 15 79900").note).toBe("Iphone 15");
    expect(p("bought 2 coffees 180").note).toBe("Bought 2 coffees");
  });
});

describe("the date", () => {
  it.each([
    ["dinner 5 oct 900", "2026-10-05"], ["dinner oct 5 900", "2026-10-05"], ["dinner 5th october 900", "2026-10-05"], ["gift 25 dec 900", "2025-12-25"],
    ["emi 12.5k on 5th", "2026-12-05"], ["emi 12.5k on the 20th", "2026-11-20"], ["lunch 300 last friday", "2026-12-11"], ["lunch 300 on monday", "2026-12-14"],
    ["lunch 300 last monday", "2026-12-07"], ["lunch 300 day before yesterday", "2026-12-12"], ["lunch 300 yesterday", "2026-12-13"], ["lunch 300 today", "2026-12-14"],
    ["lunch 300 on 5/12", "2026-12-05"], ["lunch 300 05/11/2026", "2026-11-05"], ["lunch 300 2026-11-05", "2026-11-05"], ["lunch 300 3 days ago", "2026-12-11"],
    ["dinner 5 oct 2025 900", "2025-10-05"], ["lunch 300", "2026-12-14"],
  ])("%s", (text, date) => {
    expect(day(text)).toBe(date);
    expect(p(text).unsure).toEqual([]);
  });
  it("leaves dates out of the note and the amount", () => {
    const r = p("dinner 5 oct 900");
    expect([r.amount, r.note]).toEqual([90_000, "Dinner"]);
    expect(p("emi 12.5k on 5th").note).toBe("Emi");
  });
  it("isn't fooled by a fraction or a date that doesn't exist", () => {
    expect(day("1/2 kg paneer 200")).toBe("2026-12-14");
    expect(day("lunch 300 on 31/2")).toBe("2026-12-14");
  });
});

describe("splits", () => {
  it.each([
    ["dinner 2400 split 3", 3], ["dinner 2400 split by 3", 3], ["dinner 2400 split between 3", 3], ["dinner 2400 split in 3", 3], ["dinner 2400 split 3 ways", 3],
    ["dinner 2400 split with 3 friends", 4], ["split 600 with ravi", 2], ["split 40 with ravi", 2],
  ])("%s", (text, ways) => expect(p(text).splitWays).toBe(ways));
  it("keeps the names and the amount", () => {
    expect(p("pizza 499 split 3 with ravi, arjun")).toMatchObject({ amount: 49_900, splitWays: 3, splitWith: ["Ravi", "Arjun"], note: "Pizza" });
    expect(p("dinner split with ravi and priya 900 gpay")).toMatchObject({ splitWith: ["Ravi", "Priya"], account: "UPI" });
    expect(p("split 40 with ravi")).toMatchObject({ amount: 4000, splitWith: ["Ravi"] });
    expect(p("dinner split with ravi 600")).toMatchObject({ amount: 60_000, splitWith: ["Ravi"] });
  });
});

describe("money coming in", () => {
  it.each([
    ["salary 85k credited", 85_000, "Salary"], ["received 500 from ravi", 500, "Ravi"], ["got 2000 from mom", 2000, "Mom"], ["bonus 10000", 10_000, "Bonus"],
    ["cashback 50 paytm", 50, "Refund"], ["refund 1200 amazon", 1200, "Refund"], ["amazon refunded 1200", 1200, "Refund"], ["freelance payment received 20k", 20_000, "Freelance"],
    ["interest 340 credited", 340, "Interest"], ["rent received 15k", 15_000, "Rent received"], ["salary 85000", 85_000, "Salary"], ["ravi paid me back 500", 500, "Ravi"],
  ])("%s", (text, amount, source) => {
    expect(p(text)).toMatchObject({ kind: "income", source, unsure: [] });
    expect(rupees(text)).toBe(amount);
  });
  it.each(["paid maid salary 3000", "driver salary 12000", "gave 500 to ravi", "credit card bill 5000", "gift for mom 2000", "rent 15k paid", "home loan interest 8000"])(
    "%s is spending", (text) => expect(p(text)).toMatchObject({ kind: "expense", unsure: [] }));
  it("asks when the words point both ways", () => {
    expect(p("salary 12000 paid").unsure).toEqual(["kind"]);
  });
  it("keeps where a refund came from", () => {
    expect(p("refund 1200 amazon").note).toBe("Amazon");
  });
});

describe("what it was paid with", () => {
  it("tells a debit card from a credit card", () => {
    expect(p("groceries 850 debit card").account).toBe("Debit card");
    expect(p("groceries 850 credit card").account).toBe("Credit card");
    expect(p("groceries 850 card").account).toBe("Credit card");
  });
});

it("reads each line on its own", () => {
  expect(parseLines("auto 120\nsalary 85k credited\nhello", now).map((x) => x.kind)).toEqual(["expense", "income"]);
});
