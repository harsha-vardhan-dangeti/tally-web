import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, home, localDevice, openSettings, signedInDevice, stored, tapRepeat, test } from "./cloud";

/** Lets a test make the browser refuse to save, as it does when the device is full. */
const breakable = (page: Page) => page.addInitScript(() => {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    if ((window as any).full) throw new DOMException("No space", "QuotaExceededError");
    return put.apply(this, a as [any]);
  };
});
const setFull = (page: Page, v: boolean) => page.evaluate((x) => { (window as any).full = x; }, v);

test("an expense that can't be saved stays off the totals until it is", async ({ page }) => {
  await breakable(page);
  await localDevice(page, "30000");
  const hero = page.locator(".dash-hero");
  await setFull(page, true);
  await tapRepeat(page);

  const bar = page.getByRole("alert");
  await expect(bar).toContainText("Coffee · ₹180 isn't saved");
  await expect(bar).toContainText("storage is full");
  await expect(hero).toContainText("₹0 of ₹30,000");

  // The backup has it, as this may be the only copy.
  const [file] = await Promise.all([page.waitForEvent("download"), bar.getByRole("button", { name: "Download backup" }).click()]);
  expect(JSON.parse(readFileSync(await file.path(), "utf8")).expenses.map((e: any) => e.merchant || e.note)).toEqual(["Coffee"]);

  await bar.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Still couldn't save")).toBeVisible();
  await setFull(page, false);
  await bar.getByRole("button", { name: "Try again" }).click();
  await expect(bar).toHaveCount(0);
  await expect(hero).toContainText("₹180 of ₹30,000");
  expect(await stored(page, "expenses")).toHaveLength(1);
});

test("signing out is refused while something isn't saved", async ({ page }) => {
  await breakable(page);
  await signedInDevice(page);
  await setFull(page, true);
  await tapRepeat(page);
  await expect(page.getByRole("alert")).toBeVisible();
  await page.locator(".profile-btn").first().click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).last().click();
  await expect(page.getByText(/1 change hasn't uploaded/)).toBeVisible();
});

test("blocked storage is explained instead of loading forever", async ({ page }) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...a) {
      if (!sessionStorage.getItem("allowed")) throw new DOMException("denied", "SecurityError");
      return open.apply(this, a as [any]);
    };
  });
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Tally can't open its storage" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("allowed", "1"));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Use without an account" })).toBeVisible();
});

test("a second tab shows what the first one saved", async ({ page, context }) => {
  await localDevice(page, "30000");
  const second = await context.newPage();
  await home(second);
  await tapRepeat(page);
  await expect(second.locator(".dash-hero")).toContainText("₹180 of ₹30,000");
  await tapRepeat(second, "Auto");
  await expect(page.locator(".dash-hero")).toContainText("₹300 of ₹30,000");
});

test("closing Settings in one tab keeps a budget set in another", async ({ page, context }) => {
  await localDevice(page, "30000");
  const second = await context.newPage();
  await home(second);
  await openSettings(page);
  await openSettings(second);
  await second.getByRole("dialog").getByLabel("Monthly budget").fill("40000");
  await second.keyboard.press("Escape");
  await expect(second.locator(".dash-hero")).toContainText("of ₹40,000");
  await expect(page.locator(".dash-hero")).toContainText("of ₹40,000");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await expect(page.locator(".dash-hero")).toContainText("of ₹40,000");
});
