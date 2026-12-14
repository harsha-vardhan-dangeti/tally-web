import { expect, home, localDevice, plant, test } from "./cloud";

test("rent still to come is held back, and the figure explains itself", async ({ page }) => {
  // The first of the month, so the whole month is ahead.
  await page.clock.setFixedTime(new Date(2027, 2, 1, 12));
  await localDevice(page, "30000");
  const hero = page.locator(".dash-hero");
  await expect(hero.locator(".amount")).toHaveText("₹967");

  await page.goto("/privacy");
  await plant(page, "bills", { put: { id: "rent", name: "Rent", amount: 1_500_000, prevAmount: 1_500_000, day: 5, category: "bills", account: "UPI", isSubscription: false, autoLog: true, lastLoggedMonth: "2027-02" } });
  await home(page);
  await expect(hero.locator(".amount")).toHaveText("₹483");

  // Said once, and not again after it's dismissed.
  const notice = page.getByText(/now holds back ₹15,000/);
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await home(page);
  await expect(notice).toHaveCount(0);

  // By keyboard, as the card behind it opens something else.
  await hero.getByRole("button", { name: /How is this calculated/ }).focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "How is this calculated?" });
  await expect(sheet.getByText("Rent")).toBeVisible();
  await expect(sheet.getByText("Shared over 31 days, a day")).toBeVisible();
});
