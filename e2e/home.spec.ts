import type { Page } from "@playwright/test";
import { expect, home, localDevice, plant, signedInDevice, stored, test } from "./cloud";

const titles = (page: Page) => page.locator(".dash-card h2").allTextContents();
const expense = (id: string, amount: number, at = Date.now()) => ({
  id, amount, merchant: "Chutneys", note: "lunch", category: "food", account: "UPI", occurredAt: at, createdAt: at, source: "manual",
  pending: false, splitWays: 1, splitWith: "", exclude: false, recurring: false,
});

test("the main figure is readable, and the month recap opens from it by keyboard", async ({ page }) => {
  await localDevice(page, "30000");
  const hero = page.locator(".dash-hero");
  await expect(hero).not.toHaveAttribute("role", "button");
  await hero.getByRole("button", { name: "Month so far" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the four quick actions open what they say", async ({ page }) => {
  await localDevice(page, "30000");
  const actions = page.getByRole("group", { name: "Quick actions" });
  await actions.getByRole("button", { name: "Expense" }).click();
  await expect(page.getByRole("dialog", { name: "Quick add" })).toBeVisible();
  await page.keyboard.press("Escape");
  await actions.getByRole("button", { name: "Income" }).click();
  await expect(page.getByRole("dialog", { name: /income/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await actions.getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("dialog", { name: "Import bank statement" })).toBeVisible();
  await page.keyboard.press("Escape");
  const picker = page.waitForEvent("filechooser");
  await actions.getByRole("button", { name: "Scan receipt" }).click();
  await picker;
  await expect(page.getByRole("dialog", { name: "Type or scan" })).toBeVisible();
});

test("someone new sees only cards that have something to say", async ({ page }) => {
  await localDevice(page, "30000");
  expect(await titles(page)).toEqual(["Recent"]);
  // Where to start, including past payments.
  await expect(page.locator(".dash-card").getByRole("button", { name: /Import a bank statement/ })).toBeVisible();
  await page.locator(".dash-repeats .chip", { hasText: "Coffee" }).click();
  await expect.poll(() => titles(page)).toEqual(["This month", "Where it went", "Recent"]);
});

test("cards can be hidden and moved, and stay that way", async ({ page }) => {
  await localDevice(page, "30000");
  await page.locator(".dash-repeats .chip", { hasText: "Coffee" }).click();
  await expect.poll(() => titles(page)).toEqual(["This month", "Where it went", "Recent"]);
  await page.getByRole("button", { name: "Customise Home" }).click();
  const sheet = page.getByRole("dialog", { name: "Customise Home" });
  await sheet.getByRole("switch", { name: "This month" }).focus();
  await page.keyboard.press("Space");
  const up = sheet.getByRole("button", { name: "Move Recent up" });
  while (await up.isEnabled()) { await up.click(); }
  // Focus stays somewhere useful when the button it was on stops working.
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  await page.keyboard.press("Escape");
  await expect.poll(() => titles(page)).toEqual(["Recent", "Where it went"]);
  await expect.poll(() => stored(page, "kv").then((x) => x.find((r) => r.key === "settings").value.homeCards?.[0])).toEqual({ id: "recent" });
  await home(page);
  expect(await titles(page)).toEqual(["Recent", "Where it went"]);

  await page.getByRole("button", { name: "Customise Home" }).click();
  await page.getByRole("button", { name: "Back to the usual order" }).click();
  await page.keyboard.press("Escape");
  await expect.poll(() => titles(page)).toEqual(["This month", "Where it went", "Recent"]);
});

test("two notices show at a time, the most urgent first, with the rest one tap away", async ({ page }) => {
  // In the evening, with a payment to review, a bill still to come and nothing logged today.
  await page.clock.setFixedTime(new Date(2027, 2, 10, 20));
  await localDevice(page, "30000");
  await page.goto("/privacy");
  const now = new Date(2027, 2, 9, 12).getTime();
  await plant(page, "expenses", { put: { ...expense("caught", 12_000, now), pending: true, source: "capture" } });
  for (let i = 0; i < 12; i++) await plant(page, "expenses", { put: expense(`e${i}`, 9_000 + i, now - 30 * 86_400_000) });
  await plant(page, "expenses", { put: expense("y", 9_000, now) });
  await plant(page, "bills", { put: { id: "rent", name: "Rent", amount: 500_000, prevAmount: 500_000, day: 25, category: "bills", account: "UPI", isSubscription: false, autoLog: true, lastLoggedMonth: "2027-02" } });
  await home(page);
  const notices = page.locator(".dash-banners .banner");
  await expect(notices).toHaveCount(2);
  await expect(notices.first()).toContainText("1 captured payment to review");
  await page.getByRole("button", { name: /more notice/ }).click();
  expect(await notices.count()).toBeGreaterThan(2);
});

test("the figures say what they are", async ({ page }) => {
  await localDevice(page, "30000");
  await page.goto("/privacy");
  await plant(page, "incomes", { put: { id: "pay", amount: 8_000_000, source: "Salary", note: "", account: "UPI", receivedAt: Date.now(), createdAt: Date.now() } });
  await plant(page, "accounts", { put: { id: "bank", name: "HDFC", kind: "bank", balance: 9_000_000, order: 0, updatedAt: Date.now() } });
  await plant(page, "expenses", { put: expense("e", 35_000) });
  await home(page);
  await expect(page.locator(".dash-hero")).toContainText("Budget left");
  await expect(page.locator(".dash-month")).toContainText("Income minus spending");
  await expect(page.locator(".dash-card", { hasText: "Net worth" })).toContainText("What you have, minus what you owe");
});

for (const account of [false, true]) {
  test(`the backup reminder ${account ? "stays quiet when an account holds a copy" : "shows when this browser has the only copy"}`, async ({ page }) => {
    if (account) await signedInDevice(page); else await localDevice(page, "30000");
    await page.goto("/privacy");
    const old = Date.now() - 45 * 86_400_000;
    for (let i = 0; i < 21; i++) await plant(page, "expenses", { put: expense(`old${i}`, 9_000 + i * 731, old + i * 3_600_000) });
    await home(page);
    await expect(page.locator(".dash-recent .row-btn").first()).toBeVisible();
    await expect(page.getByText("Your data lives only in this browser.")).toHaveCount(account ? 0 : 1);
  });
}

test("spending close to last month's says so, not 0% more", async ({ page }) => {
  await localDevice(page, "30000");
  await page.goto("/privacy");
  const now = new Date(), lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 30).getTime(), thisMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 30).getTime();
  const spend = (id: string, amount: number, at: number) => plant(page, "expenses", { put: { id, amount, merchant: "Shop", note: "", category: "food", account: "UPI", occurredAt: at, createdAt: at, source: "manual", pending: false, splitWays: 1, splitWith: "", exclude: false, recurring: false } });
  await spend("then", 1_000_000, lastMonth);
  await spend("now", 1_001_000, thisMonth);
  await home(page);
  await expect(page.getByText("About the same as by this day last month")).toBeVisible();
});
