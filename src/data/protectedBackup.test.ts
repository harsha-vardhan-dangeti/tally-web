import { describe, expect, it } from "vitest";
import { isProtected, protect, unprotect } from "./protectedBackup";
import { BackupError, parseBackup } from "./backup";

const json = JSON.stringify({ app: "tally", version: 1, expenses: [{ id: "a", amount: 100, occurredAt: 1, note: "Ravi's rent" }] });

describe("a backup with a password", () => {
  it("can't be read without it, and opens with it", async () => {
    const file = await protect(json, "correct horse");
    expect(file).not.toContain("Ravi");
    expect(isProtected(file)).toBe(true);
    expect(isProtected(json)).toBe(false);
    expect(await unprotect(file, "correct horse")).toBe(json);
  });
  it("says when the password is wrong", async () => {
    await expect(unprotect(await protect(json, "right one"), "wrong one")).rejects.toThrow(/password/i);
  });
  it("refuses a file that was changed", async () => {
    const f = JSON.parse(await protect(json, "correct horse"));
    f.data = `${f.data[0] === "A" ? "B" : "A"}${f.data.slice(1)}`;
    await expect(unprotect(JSON.stringify(f), "correct horse")).rejects.toThrow(BackupError);
  });
  it("is different every time, even with the same password", async () => {
    expect(JSON.parse(await protect(json, "pw pw pw pw")).data).not.toBe(JSON.parse(await protect(json, "pw pw pw pw")).data);
  });
  it("doesn't let a file ask for endless work", async () => {
    const f = JSON.parse(await protect(json, "correct horse"));
    f.key.iterations = 1e9;
    await expect(unprotect(JSON.stringify(f), "correct horse")).rejects.toThrow(BackupError);
  });
  it("is explained when a version without passwords would read it", async () => {
    const file = await protect(json, "correct horse");
    expect(() => parseBackup(file)).toThrow(/password/i);
  });
  it("keeps every character of every script", async () => {
    const text = JSON.stringify({ a: "किराया అద్దె வாடகை ₹ 🏠" });
    expect(await unprotect(await protect(text, "पासवर्ड १२३४"), "पासवर्ड १२३४")).toBe(text);
  });
});
