import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the real migrations in a real Postgres (in memory) and tries to reach one person's records as
 * another. Supabase provides the roles, auth.users and auth.uid(); they're recreated here the way
 * Supabase defines them, with its default of granting new tables to every role.
 */
const ASHA = "00000000-0000-4000-8000-000000000001", RAVI = "00000000-0000-4000-8000-000000000002";
let db: PGlite;

/** Runs `sql` as a request from a browser would: with a role, and the signed-in person's claims. */
async function as<T = Record<string, unknown>>(who: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [who ? JSON.stringify({ sub: who, role: "authenticated" }) : "{}"]);
    await tx.exec(`set local role ${who ? "authenticated" : "anon"}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}
const push = (who: string | null, record_id: string, data: unknown, changed_at = "2026-12-01T00:00:00Z", deleted = false) =>
  as<{ sync_push: number }>(who, "select public.sync_push($1::jsonb)", [JSON.stringify([{ kind: "expense", record_id, data, deleted, changed_at }])]).then((r) => r[0].sync_push);
const seen = (who: string) => as<{ user_id: string; data: { note: string } | null }>(who, "select * from public.sync_records order by record_id");

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    insert into auth.users values ('${ASHA}'), ('${RAVI}');`);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await push(ASHA, "rent", { note: "Asha's rent" });
}, 60_000);

describe("two people's records", () => {
  it("are visible only to their owner", async () => {
    expect((await seen(ASHA)).map((r) => r.data?.note)).toEqual(["Asha's rent"]);
    expect(await seen(RAVI)).toEqual([]);
    expect(await as(RAVI, "select * from public.sync_records where user_id = $1", [ASHA])).toEqual([]);
  });

  it("can't be changed or deleted by someone else", async () => {
    expect(await as(RAVI, "update public.sync_records set data = '{}' where user_id = $1 returning 1", [ASHA])).toEqual([]);
    expect(await as(RAVI, "delete from public.sync_records where user_id = $1 returning 1", [ASHA])).toEqual([]);
    expect((await seen(ASHA))[0].data?.note).toBe("Asha's rent");
  });

  it("can't be added to, or moved to, someone else's account", async () => {
    await expect(as(RAVI, "insert into public.sync_records (user_id, kind, record_id, data, changed_at) values ($1, 'expense', 'x', '{}', now())", [ASHA])).rejects.toThrow(/row-level security/);
    await push(RAVI, "mine", { note: "Ravi's" });
    await expect(as(RAVI, "update public.sync_records set user_id = $1 where record_id = 'mine'", [ASHA])).rejects.toThrow(/row-level security/);
  });

  it("stay apart when both use the same record ID", async () => {
    await push(RAVI, "rent", { note: "Ravi's rent" }, "2026-12-09T00:00:00Z");
    expect((await seen(ASHA)).map((r) => r.data?.note)).toEqual(["Asha's rent"]);
  });

  it("can't be reached without signing in", async () => {
    await expect(as(null, "select * from public.sync_records")).rejects.toThrow(/permission denied/);
    await expect(push(null, "x", {})).rejects.toThrow(/permission denied/);
  });
});

describe("the sync function", () => {
  it("keeps the newest edit", async () => {
    await push(ASHA, "chai", { note: "new" }, "2026-12-05T00:00:00Z");
    expect(await push(ASHA, "chai", { note: "old" }, "2026-12-04T00:00:00Z")).toBe(0);
    expect((await seen(ASHA)).find((r) => r.data?.note === "new")).toBeTruthy();
  });
  it("removes the contents of a deleted record", async () => {
    await push(ASHA, "gone", { note: "secret" });
    await push(ASHA, "gone", null, "2026-12-06T00:00:00Z", true);
    expect(JSON.stringify(await seen(ASHA))).not.toContain("secret");
  });
  it("refuses a record that's too large, and kinds it doesn't know", async () => {
    const big = Array.from({ length: 9000 }, (_, i) => `${i}-${(i * 7919) % 10007}`).join(" ");
    await expect(push(ASHA, "big", { note: big })).rejects.toThrow(/sync_records_data_size/);
    await expect(as(ASHA, "select public.sync_push($1::jsonb)", [JSON.stringify([{ kind: "spy", record_id: "x", data: {}, changed_at: "2026-12-01T00:00:00Z" }])])).rejects.toThrow(/kind_check/);
  });
});

it("usage counts, crash reports and feedback can't be read or written from a browser", async () => {
  for (const table of ["usage_events", "client_errors", "feedback", "usage_daily"]) {
    for (const who of [ASHA, null]) await expect(as(who, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
  }
  await expect(as(ASHA, "insert into public.feedback (message) values ('x')")).rejects.toThrow(/permission denied/);
});

it("every table has row-level security on", async () => {
  const { rows } = await db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
  expect(rows).toEqual([]);
});
