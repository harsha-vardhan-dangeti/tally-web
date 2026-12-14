import { expect, it, vi } from "vitest";

const inserted: Record<string, unknown>[] = [];
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: () => ({ insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null }; }, delete: () => ({ lt: async () => ({ error: null }) }) }) }),
}));
vi.stubEnv("SUPABASE_URL", "https://x.supabase.co");
vi.stubEnv("SUPABASE_SECRET_KEY", "test");

it("drops the message an older version of Tally still sends with a crash", async () => {
  const { POST } = await import("../api/collect");
  const body = { device: "12345678", release: "r", error: {
    message: "Can't read ₹25,000 rent to Ravi", path: "/app#plan", userAgent: "UA",
    stack: "TypeError: rent to Ravi\n    at saveRavi (/assets/app.js:1:2)",
  } };
  const res = await POST(new Request("https://tally.test/api/collect", { method: "POST", body: JSON.stringify(body) }));
  expect(res.status).toBeLessThan(300);
  expect(inserted).toHaveLength(1);
  expect(JSON.stringify(inserted[0])).not.toContain("Ravi");
  expect(inserted[0]).toMatchObject({ message: "Error", stack: "/assets/app.js:1:2" });
});
