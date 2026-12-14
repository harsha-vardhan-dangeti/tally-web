import { expect, stored, test } from "./cloud";

test("choosing to go without an account says what that risks", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByText(/clear this browser's data or lose the device/i)).toBeVisible();
});

test("setup picks up where it was left after closing Tally", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Use without an account" }).click();
  await page.getByLabel("Monthly budget").fill("42000");
  await page.getByText("More options").click();
  await page.getByLabel(/Monthly income/).fill("70000");
  await page.getByLabel("My month starts on").selectOption("25");
  await page.reload();
  await expect(page.getByLabel("Monthly budget")).toHaveValue("42000");
  await expect(page.getByLabel(/Monthly income/)).toHaveValue("70000");
  await expect(page.getByLabel("My month starts on")).toHaveValue("25");

  await page.getByRole("button", { name: /^Start with/ }).click();
  await expect(page.locator(".dash-repeats .chip").first()).toBeVisible();
  const saved = (await stored(page, "kv")).find((r) => r.key === "settings").value;
  expect(saved).toMatchObject({ onboarded: true, monthlyBudget: 4_200_000, monthlyIncome: 7_000_000, monthStartDay: 25 });
  // What was typed isn't left lying around.
  expect(await page.evaluate(() => Object.entries(localStorage).filter(([, v]) => v.includes("42000")))).toEqual([]);
});

test("going back forgets the choice, and skipping needs no figures", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Use without an account" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Use without an account" })).toBeVisible();
  await page.getByRole("button", { name: "Use without an account" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.locator(".dash-repeats .chip").first()).toBeVisible();
});

test("an unreadable budget says so instead of only greying out the button", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Use without an account" }).click();
  await page.getByLabel("Monthly budget").fill("lots");
  await expect(page.getByText("Enter the budget as a number, like 55000.")).toBeVisible();
});
