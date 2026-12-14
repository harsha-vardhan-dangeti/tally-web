/**
 * The sample-data demo at /demo: the same app on made-up records. It's a page of its own so that nothing
 * has to be switched on or off. This page's database has another name (db.ts), it has no sign-in or sync
 * (cloud.ts), it sends no usage counts (telemetry.ts) and other tabs don't hear about its changes (store.ts).
 */
export const DEMO = typeof location !== "undefined" && /^\/demo(\.html)?\/?$/.test(location.pathname);
