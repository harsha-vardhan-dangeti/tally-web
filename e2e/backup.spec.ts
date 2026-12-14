import { readFileSync } from "node:fs";
import { expect, localDevice, openSettings, stored, tapRepeat, test } from "./cloud";

test("a backup with a password restores only with it, after everything was deleted", async ({ page }) => {
  await localDevice(page, "30000");
  await tapRepeat(page);
  await openSettings(page);
  await page.getByRole("button", { name: "Back up with a password" }).click();
  const save = page.getByRole("button", { name: "Save protected backup" });
  await page.getByLabel("Password for this backup").fill("correct horse");
  await page.getByLabel("Type it again").fill("correct hors");
  await expect(page.getByText("The two passwords are different.")).toBeVisible();
  await expect(save).toBeDisabled();
  await page.getByLabel("Type it again").fill("correct horse");
  const [file] = await Promise.all([page.waitForEvent("download"), save.click()]);
  const text = readFileSync(await file.path(), "utf8");
  expect(text).not.toContain("Coffee");

  await page.getByRole("button", { name: "Delete all data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect.poll(() => stored(page, "expenses")).toEqual([]);

  await page.locator('input[type=file][accept*="json"]').setInputFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer: Buffer.from(text) });
  await page.getByLabel("This backup has a password").fill("wrong one");
  await page.getByRole("button", { name: "Open backup" }).click();
  await expect(page.getByText(/That password doesn't open this backup/)).toBeVisible();
  await page.getByLabel("This backup has a password").fill("correct horse");
  await page.getByRole("button", { name: "Open backup" }).click();
  await page.getByRole("button", { name: "Replace and restore" }).click();
  await expect.poll(() => stored(page, "expenses").then((x) => x.length)).toBe(1);
  // Closing Settings must not write the old, empty budget back.
  await page.keyboard.press("Escape");
  await expect(page.locator(".dash-hero")).toContainText("₹180 of ₹30,000");
});
