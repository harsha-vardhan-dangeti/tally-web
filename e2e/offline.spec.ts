import { expect, test } from "./cloud";

test("every page opens offline as itself once Tally has been opened", async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: "allow" });
  await ctx.route(/supabase\.co|api\/collect/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto("http://localhost:4199/app");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await ctx.setOffline(true);
  for (const [path, title] of [["/", /^Tally: know/], ["/privacy", /^Privacy/], ["/terms", /^Terms/], ["/pay", /pay/i]] as const) {
    await page.goto(`http://localhost:4199${path}`);
    await expect(page, path).toHaveTitle(title);
  }
  await page.goto("http://localhost:4199/demo");
  await expect(page.getByRole("region", { name: "Sample data" })).toBeVisible();
  await ctx.close();
});
