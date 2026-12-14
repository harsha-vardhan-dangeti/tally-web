import { expect, home, localDevice, signedInDevice, stored, test } from "./cloud";

const bar = /Sample data/;

test("trying the sample data leaves someone's own records exactly as they were", async ({ page }) => {
  await localDevice(page, "30000");
  await page.locator(".dash-repeats .chip", { hasText: "Coffee" }).click();
  await expect.poll(() => stored(page, "expenses").then((x) => x.length)).toBe(1);
  const mine = { expenses: await stored(page, "expenses"), kv: await stored(page, "kv") };

  await home(page, "/demo");
  await expect(page.getByText(bar)).toBeVisible();
  await expect(page.locator(".dash-hero .amount")).not.toHaveText("₹0");
  await expect(page.locator(".dash-card h2")).toContainText(["This month", "Coming up"]);
  // Changing it, and wiping it, still only touches the sample.
  await page.locator(".dash-repeats .chip").first().click();
  await expect(page.getByRole("status").filter({ hasText: /Logged/ })).toBeVisible();
  await page.reload();
  await expect(page.getByText(bar)).toBeVisible();

  await page.getByRole("link", { name: "Use my own money" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator(".dash-repeats .chip").first()).toBeVisible();
  await expect(page.getByText(bar)).toHaveCount(0);
  expect(await stored(page, "expenses")).toEqual(mine.expenses);
  expect((await stored(page, "kv")).find((r) => r.key === "settings")).toEqual(mine.kv.find((r) => r.key === "settings"));
});

test("a change to the sample can be started over", async ({ page }) => {
  await home(page, "/demo");
  const recent = page.locator(".recent-list .row-btn").first();
  const before = await recent.textContent();
  await page.locator(".dash-repeats .chip").first().click();
  await expect(recent).not.toHaveText(before!);
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(recent).toHaveText(before!);
});

test("someone new goes from the sample to setting up, with nothing carried over", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("link", { name: /sample data/i }).click();
  await expect(page.getByText(bar)).toBeVisible();
  await page.getByRole("link", { name: "Use my own money" }).click();
  await expect(page.getByRole("button", { name: "Use without an account" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("tally:onboarded"))).toBeNull();
  expect(await stored(page, "expenses")).toHaveLength(0);
});

test("the sample never reaches an account, even for someone signed in", async ({ page, cloud }) => {
  await signedInDevice(page);
  const before = cloud.pushes;
  await home(page, "/demo");
  await page.locator(".dash-repeats .chip").first().click();
  await expect(page.getByRole("status").filter({ hasText: /Logged/ })).toBeVisible();
  // No photo, no sync: the header offers Settings, as on a device without an account.
  await expect(page.getByRole("button", { name: /^Account:/ })).toHaveCount(0);
  await page.waitForTimeout(3000);
  expect(cloud.pushes).toBe(before);
  await home(page);
  await expect(page.getByRole("button", { name: /^Account:/ })).toBeVisible();
});

test("the sample isn't counted in usage", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/collect")) sent.push(r.postData() ?? ""); });
  await home(page, "/demo");
  await page.locator(".dash-repeats .chip").first().click();
  await page.waitForTimeout(500);
  await page.goto("/privacy");
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
});
