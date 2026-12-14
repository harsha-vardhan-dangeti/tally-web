import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
// Serve `vite preview` with the same security headers as production, so CSP problems show up locally.
const productionHeaders: Record<string, string> = Object.fromEntries(
  vercel.headers.find((h: { source: string }) => h.source === "/(.*)").headers.map((h: { key: string; value: string }) => [h.key, h.value]),
);

const PAGES: Record<string, string> = { "/": "index.html", "/app": "app.html", "/privacy": "privacy.html", "/pay": "pay.html", "/terms": "terms.html", "/demo": "demo.html" };
const STATIC = ["manifest.webmanifest", "forward.js", "icons/icon-192.png", "icons/icon-512.png"];

/**
 * Writes dist/sw.js once the build is on disk: its version is a hash of every output file, and it
 * precaches exactly the files that exist. A missing file would make the service worker fail to install.
 */
function serviceWorker(): Plugin {
  return {
    name: "tally-service-worker",
    apply: "build",
    writeBundle(options) {
      const outDir = options.dir!;
      const assets = readdirSync(join(outDir, "assets")).filter((n) => !n.endsWith(".map")).sort().map((n) => `assets/${n}`);
      const files = [...Object.values(PAGES), ...assets, ...STATIC];
      for (const f of files) if (!existsSync(join(outDir, f))) throw new Error(`Service worker would precache a missing file: ${f}`);
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      // Statement-import libraries and font subsets for other scripts are large and rarely needed:
      // the service worker caches them the first time they're used instead of on install.
      const onDemand = (f: string) => /^assets\/(xlsx|pdf)[.-]|-(cyrillic|greek|vietnamese)[a-z-]*\.woff2$|-italic[a-z-]*\.woff2$/.test(f);
      const precache = [...Object.keys(PAGES), ...[...assets.filter((f) => !onDemand(f)), ...STATIC].map((f) => `/${f}`)];
      const source = readFileSync("sw/service-worker.js", "utf8")
        .replace("const VERSION = __VERSION__;", `const VERSION = ${JSON.stringify(hash.digest("hex").slice(0, 12))};`)
        .replace("const PRECACHE = __PRECACHE__;", `const PRECACHE = ${JSON.stringify(precache)};`);
      if (/__VERSION__|__PRECACHE__/.test(source)) throw new Error("Service worker template placeholders were not filled in");
      writeFileSync(join(outDir, "sw.js"), source);
    },
  };
}

/**
 * The receipt scanner's text reader (Tesseract), served from Tally itself instead of a CDN, so the
 * only code that can run on Tally's pages is code that shipped in this build. The files are large
 * and used only when someone scans a receipt, so they aren't precached by the service worker.
 */
const OCR_VERSION: string = JSON.parse(readFileSync("node_modules/tesseract.js/package.json", "utf8")).version;
const OCR_BASE = `/ocr/${OCR_VERSION}`;
const OCR_FILES: Record<string, string> = {
  "worker.min.js": "node_modules/tesseract.js/dist/worker.min.js",
  // Tally reads receipts with the LSTM engine only; the worker picks the fastest build this browser supports.
  "core/tesseract-core-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
  "core/tesseract-core-simd-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "core/tesseract-core-relaxedsimd-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "lang/eng.traineddata.gz": "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
};
function ocrFiles(): Plugin {
  return {
    name: "tally-ocr-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0] ?? "";
        const src = path.startsWith(`${OCR_BASE}/`) ? OCR_FILES[path.slice(OCR_BASE.length + 1)] : undefined;
        if (!src) return next();
        res.setHeader("content-type", src.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        res.end(readFileSync(src));
      });
    },
    generateBundle() {
      for (const [name, src] of Object.entries(OCR_FILES)) {
        this.emitFile({ type: "asset", fileName: `${OCR_BASE.slice(1)}/${name}`, source: readFileSync(src) });
      }
    },
  };
}

export default defineConfig({
  appType: "mpa",
  // NEXT_PUBLIC_* are the public Supabase URL and key the Vercel integration provides. Secret keys
  // (service role, Postgres URLs) have other names and are never bundled.
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  plugins: [react(), ocrFiles(), serviceWorker()],
  // Which build sent a crash report. Vercel sets the commit; local builds say "local".
  define: {
    __RELEASE__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7)),
    __OCR_BASE__: JSON.stringify(OCR_BASE),
  },
  build: {
    target: "es2022",
    sourcemap: false,
    // The CSP allows fonts from this site only (font-src 'self'), so small fonts must stay files, not data: URLs.
    assetsInlineLimit: (file: string) => (file.endsWith(".woff2") ? false : undefined),
    rollupOptions: { input: { landing: "index.html", app: "app.html", privacy: "privacy.html", pay: "pay.html", terms: "terms.html", demo: "demo.html", notFound: "404.html" } },
  },
  preview: { headers: productionHeaders },
  test: {
    environment: "node",
    // An IndexedDB in memory. Without one every save fails, and Tally takes back what isn't saved.
    setupFiles: ["fake-indexeddb/auto"],
    // Browser tests in e2e/ run with Playwright (npm run test:browser).
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    coverage: {
      include: ["src/**/*.{ts,tsx}", "api/*.ts"], exclude: ["**/*.test.ts"], reporter: ["text-summary", "json-summary"],
      // The calculations must stay thoroughly tested. Screens and sync are covered by the browser tests instead.
      thresholds: { "src/core/**": { lines: 95 } },
    },
  },
} as any);
