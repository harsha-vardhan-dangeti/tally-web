import { expect, home, plant, signedInDevice, stored, test } from "./cloud";

const month = (back: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() - back, 1).toLocaleDateString("en-CA").slice(0, 7);
};

test("rent missed while Tally was closed is confirmed in one list", async ({ page }) => {
  await signedInDevice(page);
  await page.goto("/privacy");
  await plant(page, "bills", { put: { id: "rent", name: "Rent", amount: 1_500_000, prevAmount: 1_500_000, day: 1, category: "bills", account: "UPI", isSubscription: false, autoLog: true, lastLoggedMonth: month(3) } });
  await home(page);

  await page.getByRole("button", { name: /2 repeating entries came due while you were away/ }).click();
  const sheet = page.getByRole("dialog", { name: "While you were away" });
  await expect(sheet.getByRole("checkbox")).toHaveCount(2);
  await sheet.getByRole("checkbox").first().uncheck();
  await sheet.getByRole("button", { name: "Add 1" }).click();

  await expect(page.getByRole("button", { name: /while you were away/ })).toHaveCount(0);
  const ids = () => stored(page, "expenses").then((x) => x.map((e) => e.id).sort());
  await expect.poll(ids).toEqual([`bill-rent-${month(0)}`, `bill-rent-${month(1)}`].sort());

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: /2 repeating entries/ })).toBeVisible();
  await expect.poll(ids).toEqual([`bill-rent-${month(0)}`]);
});
