import { db, STORES } from "./db";
import { sampleData } from "./sample";
import { load } from "./store";

const DAY_KEY = "demoDay";

/** Opens the demo: today's sample, or what's been tried on it since this morning. */
export async function openDemo(): Promise<void> {
  const made = await db.get<{ value: string }>("kv", DAY_KEY).catch(() => undefined);
  if (made?.value === new Date().toDateString()) await load();
  else await startDemoOver();
}

/** Puts the sample back as it was. Only ever runs on the demo's own database (see DEMO). */
export async function startDemoOver(): Promise<void> {
  const now = new Date();
  const { settings, exportedAt: _at, skipped: _skipped, ...rows } = sampleData(now);
  // If the browser stores nothing, load() is what says so.
  await db.replaceAll([...STORES], { ...rows, kv: [{ key: "settings", value: settings }, { key: DAY_KEY, value: now.toDateString() }] }).catch(() => {});
  await load();
}
