import type { Page } from "@playwright/test";
import { expect, test } from "./cloud";

const SITE = "https://tally-web-kappa.vercel.app";
const PUBLIC = ["/", "/privacy", "/terms"];

const demoFigures = (page: Page) => page.evaluate(() => ["demo-safe", "demo-spent", "demo-left", "demo-days", "demo-parse"].map((id) => document.getElementById(id)!.textContent!.replace(/\s+/g, "")));

test("the first screen says what Tally is for, and offers starting or looking around", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Know what you can safely spend today.");
  const hero = page.locator(".hero-site");
  await expect(hero.getByRole("link", { name: "Start tracking free" })).toHaveAttribute("href", "/app");
  await expect(hero.getByText("Start without an account. Your financial data stays under your control.")).toBeVisible();
  await hero.getByRole("link", { name: "Explore the demo" }).click();
  await expect(page.getByRole("region", { name: "Sample data" })).toBeVisible();
});

test("the page goes from benefits to how it works, features, privacy, uses, questions and starting", async ({ page }) => {
  await page.goto("/");
  const ids = await page.locator("main > section").evaluateAll((all) => all.map((s) => s.id));
  expect(ids).toEqual(["", "benefits", "how", "features", "data", "uses", "questions", "start"]);
  for (const id of ids.filter(Boolean)) await expect(page.locator(`#${id} h2`)).toHaveCount(1);
  await expect(page.locator("#how ol > li")).toHaveCount(3);
  const first = page.locator("#questions details").first();
  await expect(first.locator("p").first()).toBeHidden();
  await first.locator("summary").press("Enter");
  await expect(first.locator("p").first()).toBeVisible();
});

test("the demo's figures are in the page from the start, agree with each other, and follow what's logged", async ({ page, browser }) => {
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const before = await plain.newPage();
  await before.goto("http://localhost:4199/");
  const written = await demoFigures(before);
  await plain.close();

  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-demo", "ready");
  expect(await demoFigures(page)).toEqual(written);

  const rupees = (s: string) => Number(s.replace(/[^\d]/g, ""));
  const [safe, spent, left, days] = written.map(rupees);
  expect(spent + left).toBe(30_000);
  expect(safe).toBe(Math.floor(left / days));
  await page.getByRole("button", { name: "auto 120 by cash" }).click();
  await page.getByRole("button", { name: "Log", exact: true }).click();
  expect((await demoFigures(page)).map(rupees).slice(0, 3)).toEqual([safe - 120, spent + 120, left - 120]);
});

for (const [name, width, height] of [["phone", 390, 844], ["laptop", 1280, 800]] as const) {
  test(`nothing jumps while the page loads on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      (window as any).shift = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).shift += e.value; }).observe({ type: "layout-shift", buffered: true });
    });
    // A slow connection, where the typefaces arrive after the text is already up, the headline's last.
    await page.route("**/*.woff2", async (r) => { await new Promise((ok) => setTimeout(ok, r.request().url().includes("bricolage") ? 700 : 250)); await r.continue(); });
    await page.goto("/");
    await page.waitForTimeout(400);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.fonts.check('700 20px "Bricolage Grotesque Variable"'))).toBe(true);
    expect(await page.evaluate(() => (window as any).shift)).toBeLessThan(0.02);
  });
}

test("a shared link shows a picture, and search engines get the right address", async ({ page, request }) => {
  await page.goto("/");
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`).getAttribute("content");
  const image = await meta("og:image");
  expect(image).toMatch(new RegExp(`^${SITE}/.+\\.png$`));
  expect(await meta("og:image:alt")).toBeTruthy();
  expect(await meta("og:url")).toBe(`${SITE}/`);
  expect(await meta("twitter:card")).toBe("summary_large_image");
  const png = await (await request.get(new URL(image!).pathname)).body();
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  expect(png.length).toBeLessThan(300_000);
  for (const path of PUBLIC) {
    await page.goto(path);
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(SITE + path);
  }
});

test("the sitemap lists the public pages, and the app's own pages stay out of search", async ({ page, request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  // A page a crawler may not open can still be listed, because its "noindex" is never read.
  expect(robots).not.toMatch(/Disallow: \/(app|demo|pay)/);
  const listed = [...(await (await request.get("/sitemap.xml")).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(listed).toEqual(PUBLIC.map((p) => SITE + p));
  for (const path of PUBLIC) { await page.goto(path); await expect(page.locator('meta[name="robots"]')).toHaveCount(0); }
  for (const path of ["/app", "/demo", "/pay"]) { await page.goto(path); await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex"); }
});

test("privacy, terms and help are linked from the foot of every page", async ({ page }) => {
  for (const path of PUBLIC) {
    await page.goto(path);
    const foot = page.getByRole("navigation", { name: "Footer" });
    for (const [name, href] of [["Privacy", "/privacy"], ["Terms", "/terms"], ["Help and feedback", "/app?feedback"]]) {
      if (href !== path) await expect(foot.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  }
  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms");
});

test("someone who hasn't set Tally up can still ask for help", async ({ page }) => {
  await page.goto("/app?feedback");
  const form = page.getByRole("dialog", { name: "Send feedback" });
  await form.getByLabel("What would make Tally better?").fill("How do I import a statement?");
  const sent = page.waitForRequest("**/api/collect");
  await form.getByRole("button", { name: "Send feedback" }).click();
  expect((await sent).postData()).toContain("How do I import a statement?");
  await expect(page.getByText("Thanks, your feedback was sent")).toBeVisible();
  await expect(page.getByRole("button", { name: "Use without an account" })).toBeVisible();
});

test("the website uses the names the app uses", async ({ page }) => {
  for (const path of PUBLIC) {
    await page.goto(path);
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/Smart add|Update ready/i);
  }
});

test("larger text in the browser makes the website's text larger, and it still fits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of PUBLIC) {
    await page.goto(path);
    const size = () => page.evaluate(() => ["h1", "h2", "main p"].map((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize)));
    const before = await size();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    (await size()).forEach((s, i) => expect(s).toBeGreaterThanOrEqual(before[i] * 1.9));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
});
