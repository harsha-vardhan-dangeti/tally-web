import { expect, home, signedInDevice, stored, test } from "./cloud";

const type = async (page: import("@playwright/test").Page, text: string) => {
  await home(page, "/app?smart");
  await page.getByRole("dialog").getByRole("textbox").first().fill(text);
};

test("a salary typed into Smart add is saved as income", async ({ page }) => {
  await signedInDevice(page);
  await type(page, "salary 85k credited");
  await page.getByRole("button", { name: "Save income" }).click();
  await expect.poll(() => stored(page, "incomes").then((x) => x.map((i) => [i.source, i.amount]))).toEqual([["Salary", 8_500_000]]);
  expect(await stored(page, "expenses")).toEqual([]);
});

test("Smart add asks which number is the amount before saving", async ({ page }) => {
  await signedInDevice(page);
  await type(page, "coffee 180 sandwich 250");
  await expect(page.getByText("Which is the amount?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Answer the question above" })).toBeDisabled();
  await page.getByRole("button", { name: "₹430 together" }).click();
  await page.getByRole("button", { name: "Log expense" }).click();
  await expect.poll(() => stored(page, "expenses").then((x) => x.map((e) => e.amount))).toEqual([43_000]);
});

test("a wrong guess can be corrected before saving", async ({ page }) => {
  await signedInDevice(page);
  await type(page, "samosa 30");
  await page.getByRole("button", { name: "Edit Samosa" }).click();
  await page.getByLabel("Amount (₹)").fill("45");
  await page.getByRole("combobox", { name: "Category" }).selectOption("food");
  await page.getByRole("button", { name: "Log expense" }).click();
  await expect.poll(() => stored(page, "expenses").then((x) => x.map((e) => [e.amount, e.category]))).toEqual([[4500, "food"]]);
});

test("Smart add says which lines it can't save", async ({ page }) => {
  await signedInDevice(page);
  await type(page, "auto 120\ncoffee with friends");
  await expect(page.getByText(/No amount in “coffee with friends”/)).toBeVisible();
});
