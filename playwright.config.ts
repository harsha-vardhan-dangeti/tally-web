import { readFileSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The address the security policy allows. Every request to it is answered by e2e/cloud.ts, so these
// tests never reach the real project. The key is a placeholder for the same reason.
const supabase = /https:\/\/[a-z0-9]+\.supabase\.co/.exec(readFileSync("vercel.json", "utf8"))![0];
const PORT = 4199;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // macOS slows timers in windows nobody is looking at, so an upload due in 1.5 s can take several.
  // Still well under the minute between routine syncs, so a change that missed its upload fails.
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "line",
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    // A developer's own Chrome, so nothing needs downloading. CI installs Chromium.
    channel: process.env.CI ? undefined : "chrome",
    serviceWorkers: "block",
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
  },
  webServer: {
    command: `npx vite build --outDir .e2e-dist --emptyOutDir --logLevel error && npx vite preview --outDir .e2e-dist --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/app`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NEXT_PUBLIC_SUPABASE_URL: supabase, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key" },
  },
});
