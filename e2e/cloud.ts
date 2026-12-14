import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

interface Row { kind: string; record_id: string; data: any; deleted: boolean; changed_at: string; synced_at: string }

export const person = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, aud: "authenticated", role: "authenticated", email: `person${n}@example.test`,
  app_metadata: {}, user_metadata: { full_name: `Person ${n}` }, created_at: "2026-01-01T00:00:00Z",
});
type Person = ReturnType<typeof person>;

/**
 * Stands in for Supabase: the same newest-edit-wins rule as public.sync_push, kept in memory. Requests
 * are answered inside the browser, so nothing reaches the real project.
 */
export class FakeCloud {
  /** "offline": no connection. "revoked": the sign-in can't be renewed. "down": the server fails. */
  mode: "ok" | "offline" | "revoked" | "down" = "ok";
  /** Records the server refuses, as its checks would. */
  refuses: (r: { kind: string; record_id: string; data: any }) => boolean = () => false;
  pushes = 0;
  /** How long each download takes. */
  downloadMs = 0;
  private accounts = new Map<string, Map<string, Row>>();
  private clock = Date.now();

  private account(id: string) {
    if (!this.accounts.has(id)) this.accounts.set(id, new Map());
    return this.accounts.get(id)!;
  }
  private now() { this.clock = Math.max(this.clock + 1, Date.now()); return new Date(this.clock).toISOString(); }
  private store(userId: string, c: Omit<Row, "synced_at">) {
    const key = `${c.kind}:${c.record_id}`, old = this.account(userId).get(key);
    if (old && Date.parse(c.changed_at) <= Date.parse(old.changed_at)) return false;
    this.account(userId).set(key, { ...c, data: c.deleted ? null : c.data, synced_at: this.now() });
    return true;
  }

  /** What the account holds. */
  records(p: Person, kind = "expense") {
    return [...this.account(p.id).values()].filter((r) => r.kind === kind && !r.deleted).map((r) => r.data);
  }
  /** A change made on another device. */
  elsewhere(p: Person, kind: string, record_id: string, data: any) {
    this.store(p.id, { kind, record_id, data, deleted: data === null, changed_at: new Date().toISOString() });
  }
  /** Removes a record as if it had never been uploaded. */
  forget(p: Person, kind: string, record_id: string) { this.account(p.id).delete(`${kind}:${record_id}`); }

  async attach(ctx: BrowserContext) {
    await ctx.route("**/api/collect", (r) => r.fulfill({ status: 204 }));
    await ctx.route(/supabase\.co/, async (route) => {
      const req = route.request(), url = new URL(req.url());
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
      const answer = (status: number, body: unknown) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });
      if (this.mode === "offline") return route.abort("internetdisconnected");
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.startsWith("/auth/")) {
        if (url.pathname.endsWith("/logout")) return route.fulfill({ status: 204, headers });
        if (this.mode === "revoked") return answer(400, { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
        const who = /refresh-(\d)/.exec(req.postData() ?? "")?.[1] ?? "1";
        return answer(200, session(person(Number(who)), 3600));
      }
      const claims = JSON.parse(Buffer.from((req.headers().authorization ?? "").split(".")[1] ?? "", "base64url").toString() || "{}");
      if (!claims.sub || claims.exp * 1000 < Date.now()) return answer(401, { code: "PGRST303", message: "JWT expired" });
      if (this.mode === "down") return answer(503, { message: "upstream unavailable" });
      if (url.pathname.endsWith("/rpc/sync_push")) {
        this.pushes++;
        const { changes } = req.postDataJSON() as { changes: Omit<Row, "synced_at">[] };
        // One transaction: a refused record undoes the whole batch.
        if (changes.some(this.refuses)) return answer(400, { code: "23514", message: 'new row for relation "sync_records" violates check constraint "sync_records_data_size"' });
        return answer(200, changes.filter((c) => this.store(claims.sub, c)).length);
      }
      if (this.downloadMs) await new Promise((r) => setTimeout(r, this.downloadMs));
      const after = url.searchParams.get("synced_at")?.replace(/^gt\./, "");
      const offset = Number(url.searchParams.get("offset") ?? 0), limit = Number(url.searchParams.get("limit") ?? 1000);
      return answer(200, [...this.account(claims.sub).values()].filter((r) => !after || Date.parse(r.synced_at) > Date.parse(after))
        .sort((a, b) => a.synced_at.localeCompare(b.synced_at)).slice(offset, offset + limit));
    });
  }
}

export function session(p: Person, expiresIn: number) {
  const exp = Math.floor(Date.now() / 1000) + expiresIn;
  const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return {
    access_token: `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: p.id, exp, role: "authenticated" })}.c2ln`,
    refresh_token: `refresh-${p.id.slice(-1)}`, token_type: "bearer", expires_in: expiresIn, expires_at: exp, user: p,
  };
}

/** Puts a sign-in in the browser, as returning from Google does. Call it on a page that isn't the app. */
export async function signIn(page: Page, p = person(1), expiresIn = 3600) {
  await page.goto("/privacy");
  const ref = await page.evaluate(() => fetch("/app", { method: "HEAD" }).then((r) => /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(r.headers.get("content-security-policy") ?? "")![1]));
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [`sb-${ref}-auth-token`, JSON.stringify(session(p, expiresIn))]);
}

export const home = async (page: Page, path = "/app") => {
  await page.goto(path);
  await expect(page.locator(".dash-repeats .chip").first()).toBeVisible();
};

/** Signed in, set up and synced once. */
export async function signedInDevice(page: Page, p = person(1)) {
  await signIn(page, p);
  await page.goto("/app");
  const skip = page.getByRole("button", { name: "Skip for now" });
  await expect(skip.or(page.locator(".dash-repeats .chip").first())).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await expect.poll(() => stored(page, "outbox").then((x) => x.length)).toBe(0);
  await expect.poll(() => stored(page, "kv").then((x) => x.some((r) => r.key === "syncAccount"))).toBe(true);
}

/** Set up without an account, with a monthly budget. */
export async function localDevice(page: Page, budget: string) {
  await page.goto("/app");
  await page.getByRole("button", { name: "Use without an account" }).click();
  await page.getByLabel("Monthly budget").fill(budget);
  await page.getByRole("button", { name: /^Start with/ }).click();
  await expect(page.locator(".dash-repeats .chip").first()).toBeVisible();
}

/** Everything in one of the browser's stores. */
export const stored = (page: Page, name: string): Promise<any[]> => page.evaluate((s) => new Promise((res, rej) => {
  const open = indexedDB.open("tally");
  open.onerror = () => rej(open.error);
  open.onsuccess = () => {
    const all = open.result.transaction(s).objectStore(s).getAll();
    all.onsuccess = () => { open.result.close(); res(all.result); };
  };
}), name);

/** Writes straight to the browser's storage, as an older version of Tally left it. */
export const plant = (page: Page, name: string, change: { put?: any; delete?: string }) => page.evaluate(([s, c]) => new Promise<void>((res) => {
  const open = indexedDB.open("tally");
  open.onsuccess = () => {
    const t = open.result.transaction(s as string, "readwrite"), o = t.objectStore(s as string);
    const x = c as { put?: any; delete?: string };
    if (x.put) o.put(x.put);
    if (x.delete) o.delete(x.delete);
    t.oncomplete = () => { open.result.close(); res(); };
  };
}), [name, change] as const);

export const tapRepeat = (page: Page, name = "Coffee") => page.locator(".dash-repeats .chip", { hasText: name }).first().click();

export async function openSettings(page: Page) {
  await page.locator(".page-head button").last().click();
  const item = page.getByRole("button", { name: /Settings/ });
  const sheet = page.getByRole("dialog");
  await expect(item.or(sheet).first()).toBeVisible();
  if (!(await page.getByText("Your data", { exact: true }).isVisible())) await item.first().click();
  await expect(page.getByText("Your data", { exact: true })).toBeVisible();
}

export const test = base.extend<{ cloud: FakeCloud }>({
  cloud: [async ({ context }, use) => {
    const cloud = new FakeCloud();
    await cloud.attach(context);
    await use(cloud);
  }, { auto: true }],
});
export { expect };
