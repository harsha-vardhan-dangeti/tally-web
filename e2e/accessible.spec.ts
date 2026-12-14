import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import { expect, home, localDevice, plant, stored, test } from "./cloud";

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

/** Rules a page breaks, as "rule: the element". The security policy blocks added scripts, so it runs from here. */
async function problems(page: Page): Promise<string[]> {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    const r = await (window as any).axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "label-content-name-mismatch": { enabled: true }, "nested-interactive": { enabled: true } },
    });
    return r.violations.flatMap((v: any) => v.nodes.map((n: any) => `${v.id}: ${n.html.slice(0, 140)}`));
  });
}

const focused = (page: Page) => page.evaluate(() => {
  const a = document.activeElement!;
  return { inDialog: !!a.closest('[role="dialog"]'), name: a.getAttribute("aria-label") ?? a.textContent ?? "" };
});

/** A card near its limit, a loan, a goal, a category budget and some income: one of everything with a bar. */
async function fill(page: Page) {
  const now = Date.now(), month = new Date().toISOString().slice(0, 7);
  await page.goto("/privacy");
  await plant(page, "accounts", { put: { id: "card", name: "Axis card", kind: "card", balance: 4_000_000, limit: 10_000_000, statementDay: 5, dueDay: 20, order: 1, updatedAt: now, balanceSetAt: now, tracked: true } });
  await plant(page, "accounts", { put: { id: "bank", name: "HDFC", kind: "bank", balance: 9_000_000, order: 0, updatedAt: now, balanceSetAt: now, tracked: true } });
  await plant(page, "goals", { put: { id: "goa", name: "Goa trip", target: 5_000_000, saved: 1_000_000, deadline: null } });
  await plant(page, "loans", { put: { id: "bike", name: "Bike loan", lender: "HDFC", category: "transport", account: "UPI", autoLog: false, lastLoggedMonth: month, createdAt: now, principal: 10_000_000, rate: 10, months: 24, emi: 461_449, startAt: now - 100 * 86_400_000, day: 5 } });
  await plant(page, "budgets", { put: { category: "food", limit: 500_000 } });
  await plant(page, "incomes", { put: { id: "pay", amount: 8_000_000, source: "Salary", note: "", account: "HDFC", receivedAt: now, createdAt: now } });
  await plant(page, "expenses", { put: { id: "lunch", amount: 35_000, merchant: "Chutneys", note: "lunch", category: "food", account: "UPI", occurredAt: now, createdAt: now, source: "manual", pending: false, splitWays: 1, splitWith: "", exclude: false, recurring: false } });
  await home(page);
}

for (const key of ["Enter", "Space"]) {
  test(`${key} on a one-tap repeat logs it, once`, async ({ page }) => {
    await localDevice(page, "30000");
    await page.locator(".dash-repeats .chip", { hasText: "Coffee" }).focus();
    await page.keyboard.press(key);
    await expect(page.getByRole("status").filter({ hasText: "Logged Coffee" })).toBeVisible();
    await expect.poll(() => stored(page, "expenses").then((x) => x.length)).toBe(1);
  });

  test(`${key} on an expense opens it`, async ({ page }) => {
    await localDevice(page, "30000");
    await fill(page);
    await page.goto("/app#activity");
    await page.locator(".swipe-front").first().focus();
    await page.keyboard.press(key);
    await expect(page.getByRole("dialog")).toBeVisible();
  });
}

test("a tap logs a repeat once, and holding it opens its editor without logging", async ({ page }) => {
  await localDevice(page, "30000");
  const coffee = page.locator(".dash-repeats .chip", { hasText: "Coffee" });
  await coffee.click();
  await expect.poll(() => stored(page, "expenses").then((x) => x.length)).toBe(1);
  await coffee.click({ delay: 700 });
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await stored(page, "expenses")).toHaveLength(1);
});

test("repeats can be edited without holding", async ({ page }) => {
  await localDevice(page, "30000");
  const repeats = page.locator(".dash-repeats");
  await repeats.getByRole("button", { name: "Edit repeats" }).focus();
  await page.keyboard.press("Enter");
  await repeats.getByRole("button", { name: /^Edit Coffee/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await stored(page, "expenses")).toHaveLength(0);
  await page.keyboard.press("Escape");
  await repeats.getByRole("button", { name: "Done" }).click();
  await repeats.locator(".chip", { hasText: "Coffee" }).click();
  await expect.poll(() => stored(page, "expenses").then((x) => x.length)).toBe(1);
});

test("Tab stays inside an open sheet, both ways, and goes back where it was", async ({ page }) => {
  await localDevice(page, "30000");
  const search = page.getByRole("button", { name: /^Search/ });
  await search.focus();
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog")).toBeVisible();
  for (const key of ["Tab", "Shift+Tab"]) {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press(key);
      const at = await focused(page);
      expect(at.inDialog, `${key} ${i + 1} left the sheet for “${at.name}”`).toBe(true);
      seen.add(at.name);
    }
    expect(seen.size).toBeGreaterThan(5);
  }
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
});

test("larger text in the browser makes Tally's text larger, and everything still fits", async ({ page }) => {
  await localDevice(page, "30000");
  await fill(page);
  const sizes = () => page.evaluate(() => [".page-head h1", ".dash-hero .amount", ".dash-card h2", ".dash-repeats .chip", ".section-title"].map((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize)));
  const before = await sizes();
  const larger = () => page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await larger();
  const after = await sizes();
  before.forEach((size, i) => expect(after[i]).toBeGreaterThanOrEqual(size * 1.9));
  for (const tab of ["home", "activity", "accounts", "reports", "plan", "people"]) {
    await page.evaluate((h) => { location.hash = h; }, tab);
    await expect(page.locator(".page")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), tab).toBeLessThanOrEqual(0);
  }
});

for (const scheme of ["light", "dark"] as const) {
  test(`no screen breaks an accessibility rule, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await localDevice(page, "30000");
    await fill(page);
    const found: Record<string, string[]> = {};
    const check = async (name: string) => { const p = await problems(page); if (p.length) found[name] = p; };
    for (const tab of ["home", "activity", "accounts", "reports", "plan", "people"]) {
      await page.evaluate((h) => { location.hash = h; }, tab);
      await expect(page.locator(".page")).toBeVisible();
      await page.waitForTimeout(300);
      await check(tab);
    }
    for (const key of ["n", "s", "i", "g", "/"]) {
      await page.keyboard.press(key);
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.waitForTimeout(300);
      await check(`sheet ${key}`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    for (const path of ["/", "/privacy", "/terms", "/demo"]) { await page.goto(path); await page.waitForTimeout(300); await check(path); }
    expect(found).toEqual({});
  });
}

test("Tally can be used with the phone on its side", async ({ page, request }) => {
  expect(await (await request.get("/manifest.webmanifest")).json()).not.toHaveProperty("orientation");
  await localDevice(page, "30000");
  await fill(page);
  await page.setViewportSize({ width: 740, height: 360 });
  for (const tab of ["home", "activity", "accounts", "reports", "plan", "people"]) {
    await page.evaluate((h) => { location.hash = h; }, tab);
    await expect(page.locator(".page")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), tab).toBeLessThanOrEqual(0);
  }
  await page.keyboard.press("i");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(/amount/i).first().fill("500");
  await sheet.getByRole("button", { name: "Add income" }).click();
  await expect(sheet).toHaveCount(0);
});
