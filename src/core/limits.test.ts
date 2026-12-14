import { describe, expect, it } from "vitest";
import { MAX_AMOUNT, parsePaise } from "./money";
import { csvLine } from "./csv";
import { myShareOf, parseExpense, yourShare } from "./smartParser";
import { people, shareOfPerson } from "./people";
import { planGroupBill } from "./groups";
import { parseStatementAmount } from "./statement";
import { fileTooBig } from "./limits";

describe("amounts have a limit", () => {
  it("takes a house, not a typing slip that breaks the totals", () => {
    expect(parsePaise("250000000")).toBe(25_000_000_000);
    expect(parsePaise(String(MAX_AMOUNT / 100))).toBe(MAX_AMOUNT);
    expect(parsePaise("99999999999999")).toBeNull();
    expect(parsePaise("99999999*99999999")).toBeNull();
    expect(parseExpense("rent 99999999999999")).toBeNull();
    expect(parseStatementAmount("9999999999999999")).toBeNull();
  });
  it("keeps sums exact: a thousand of the largest still add up", () => {
    expect(Number.isSafeInteger(MAX_AMOUNT * 900)).toBe(true);
  });
});

describe("a bill that doesn't divide evenly", () => {
  const bill = { amount: 10_000, splitWays: 3, splitWith: "Ravi, Priya" };
  it("leaves the odd paise with whoever paid, so the shares add up to the bill", () => {
    expect(yourShare(10_000, 3)).toBe(3_334);
    expect(myShareOf(bill) + shareOfPerson(bill, "Ravi") + shareOfPerson(bill, "Priya")).toBe(10_000);
  });
  it("charges you the plain share when someone else paid", () => {
    expect(myShareOf({ ...bill, paidBy: "Ravi" })).toBe(3_333);
    const [ravi] = people([{ ...bill, id: "e", paidBy: "Ravi", merchant: "", note: "", occurredAt: 1, pending: false } as never], []);
    expect(ravi.balance).toBe(-3_333);
  });
  it("is the same in a group bill's plan", () => {
    expect(planGroupBill(10_000, "", ["", "Ravi", "Priya"])).toMatchObject({ yourShare: 3_334, each: 3_333 });
    expect(planGroupBill(10_000, "Ravi", ["", "Ravi", "Priya"])).toMatchObject({ yourShare: 3_333, each: 3_333 });
  });
});

describe("a CSV file", () => {
  it("can't run anything when a spreadsheet opens it", () => {
    for (const evil of ['=HYPERLINK("http://x","y")', "+1+1", "-2+3", "@SUM(A1)", "\t=1", "\r=1"]) {
      expect(csvLine([evil]).replace(/^"/, "").startsWith("'"), evil).toBe(true);
    }
  });
  it("leaves ordinary text and numbers as they are", () => {
    expect(csvLine(["Chai", "-12.50", "450.00", "a, b", 'say "hi"', "line\nbreak"])).toBe('Chai,-12.50,450.00,"a, b","say ""hi""","line\nbreak"');
  });
});

describe("files have a size limit", () => {
  it("names the limit", () => {
    expect(fileTooBig({ size: 51 * 1024 * 1024 }, "backup")).toBe("This file is too large. Tally reads backups up to 50 MB.");
    expect(fileTooBig({ size: 1024 }, "backup")).toBeNull();
  });
});
