/** The largest files Tally opens. Past these a phone's browser runs out of memory and closes the page. */
const MB = 1024 * 1024;
const LIMITS = { backup: { mb: 50, what: "backups" }, statement: { mb: 20, what: "statements" }, export: { mb: 10, what: "Splitwise exports" }, photo: { mb: 25, what: "photos" } };

/** What to tell the person when a file is over the limit, or null when it's fine. */
export function fileTooBig(file: { size: number }, kind: keyof typeof LIMITS): string | null {
  const { mb, what } = LIMITS[kind];
  return file.size > mb * MB ? `This file is too large. Tally reads ${what} up to ${mb} MB.` : null;
}
/** Rows read from one spreadsheet. A small file can unpack into millions. */
export const MAX_SHEET_ROWS = 50_000;
