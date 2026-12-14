import { expect, home, openSettings, person, plant, signedInDevice, signIn, stored, tapRepeat, test } from "./cloud";

const me = person(1);

test("an expense tapped while online uploads", async ({ page, cloud }) => {
  await signedInDevice(page);
  await tapRepeat(page);
  await expect.poll(() => cloud.records(me).length).toBe(1);
});

test("an expense added while a sync is finishing uploads soon after", async ({ page, cloud }) => {
  await signedInDevice(page);
  cloud.downloadMs = 1200;
  const downloading = page.waitForRequest((r) => r.method() === "GET" && r.url().includes("sync_records"));
  await home(page);
  await downloading;
  await tapRepeat(page);
  await expect.poll(() => cloud.records(me).length).toBe(1);
});

test("an expense from a Shortcut link uploads", async ({ page, cloud }) => {
  await signedInDevice(page);
  await home(page, "/app?log=111&note=FromLink");
  await expect.poll(() => cloud.records(me).map((e) => e.note)).toEqual(["FromLink"]);
});

test("an expense logged offline uploads once the connection is back", async ({ page, cloud }) => {
  await signedInDevice(page);
  cloud.mode = "offline";
  await home(page);
  await tapRepeat(page);
  await expect.poll(() => stored(page, "outbox").then((x) => x.length)).toBe(1);
  cloud.mode = "ok";
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => cloud.records(me).length).toBe(1);
});

test("an expense logged offline after the sign-in expired uploads without reopening Tally", async ({ page, cloud }) => {
  await signedInDevice(page);
  await signIn(page, me, -60);
  cloud.mode = "offline";
  await home(page);
  await tapRepeat(page);
  await expect.poll(() => stored(page, "outbox").then((x) => x.length)).toBe(1);
  cloud.mode = "ok";
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => cloud.records(me).length, { timeout: 15_000 }).toBe(1);
});

test("changes made after the sign-in was revoked upload after signing in again", async ({ page, cloud }) => {
  await signedInDevice(page);
  await signIn(page, me, -60);
  cloud.mode = "revoked";
  await home(page);
  await tapRepeat(page);
  await expect.poll(() => stored(page, "outbox").then((x) => x.length)).toBe(1);
  cloud.mode = "ok";
  await signIn(page, me);
  await home(page);
  await expect.poll(() => cloud.records(me).length).toBe(1);
});

test("signing out keeps everything in the account", async ({ page, cloud }) => {
  await signedInDevice(page);
  await home(page, "/app?log=111&note=FromLink");
  await openSettings(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign out" }).last().click();
  await expect(page.getByRole("button", { name: "Use without an account" })).toBeVisible();
  expect(cloud.records(me).map((e) => e.note)).toEqual(["FromLink"]);
  expect(await stored(page, "expenses")).toEqual([]);
});

const old = { id: "missed", amount: 11_100, merchant: "", note: "Missed", category: "food", account: "UPI", occurredAt: Date.now(), createdAt: Date.now(),
  source: "shortcut", pending: false, splitWays: 1, splitWith: "", exclude: false, recurring: false };

/** A device as the last release left it: it has synced, but was never compared with the account. */
const fromLastRelease = async (page: Parameters<typeof stored>[0]) => {
  const account = (await stored(page, "kv")).find((r) => r.key === "syncAccount");
  const { compared: _, ...before } = account;
  await plant(page, "kv", { put: before });
};

test("an expense an older version never uploaded is found and uploaded", async ({ page, cloud }) => {
  await signedInDevice(page);
  await plant(page, "expenses", { put: old });
  await fromLastRelease(page);
  await home(page);
  await expect.poll(() => cloud.records(me).map((e) => e.id)).toEqual(["missed"]);
});

test("an edit an older version never uploaded replaces the account's copy", async ({ page, cloud }) => {
  await signedInDevice(page);
  await tapRepeat(page);
  await expect.poll(() => cloud.records(me).length).toBe(1);
  await expect.poll(() => stored(page, "outbox").then((x) => x.length)).toBe(0);
  await page.goto("/privacy");
  const [e] = await stored(page, "expenses");
  await plant(page, "expenses", { put: { ...e, amount: 99_900 } });
  await fromLastRelease(page);
  await home(page);
  await expect.poll(() => cloud.records(me)[0].amount).toBe(99_900);
});

test("a record deleted on another device stays deleted", async ({ page, cloud }) => {
  await signedInDevice(page);
  await tapRepeat(page);
  await expect.poll(() => cloud.records(me).length).toBe(1);
  const id = cloud.records(me)[0].id;
  await page.goto("/privacy");
  cloud.elsewhere(me, "expense", id, null);
  await fromLastRelease(page);
  await home(page);
  await expect.poll(() => stored(page, "expenses").then((x) => x.length)).toBe(0);
  await page.waitForTimeout(2000);
  expect(cloud.records(me)).toEqual([]);
});

test("signing out is refused while something isn't in the account", async ({ page, cloud }) => {
  await signedInDevice(page);
  await home(page);
  await plant(page, "expenses", { put: old });
  cloud.refuses = (r) => r.record_id === "missed";
  await openSettings(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign out" }).last().click();
  await expect(page.getByText(/1 change hasn't uploaded/)).toBeVisible();
  expect(await stored(page, "expenses")).toHaveLength(1);
});

test("one person's data never goes into another person's account", async ({ page, cloud }) => {
  await signedInDevice(page);
  cloud.mode = "revoked";
  await signIn(page, me, -60);
  await home(page);
  await tapRepeat(page);
  await expect.poll(() => stored(page, "outbox").then((x) => x.length)).toBe(1);
  cloud.mode = "ok";
  await signIn(page, person(2));
  await home(page);
  await page.waitForTimeout(2500);
  expect(cloud.records(person(2))).toEqual([]);
  expect(await stored(page, "expenses")).toHaveLength(1);
  await openSettings(page);
  await expect(page.getByText(/belongs to another account/)).toBeVisible();
});

test("a record the server refuses doesn't hold up the others", async ({ page, cloud }) => {
  await signedInDevice(page);
  cloud.refuses = (r) => r.data?.note === "Lunch";
  for (const name of ["Coffee", "Lunch", "Auto"]) await tapRepeat(page, name);
  await expect.poll(() => cloud.records(me).map((e) => e.note).sort()).toEqual(["Auto", "Coffee"]);
  await openSettings(page);
  await expect(page.getByText(/1 change couldn't upload/)).toBeVisible();
  // Nothing is lost: it stays on this device, and uploads when the server accepts it.
  expect(await stored(page, "expenses")).toHaveLength(3);
  cloud.refuses = () => false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => cloud.records(me).length).toBe(3);
});

test("a server fault isn't mistaken for a bad record", async ({ page, cloud }) => {
  await signedInDevice(page);
  cloud.mode = "down";
  await tapRepeat(page);
  await expect.poll(() => stored(page, "outbox").then((x) => x.length)).toBe(1);
  await openSettings(page);
  await expect(page.getByText(/couldn't reach your account/i)).toBeVisible();
  expect((await stored(page, "outbox"))[0].refused).toBeUndefined();
  cloud.mode = "ok";
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => cloud.records(me).length).toBe(1);
});

