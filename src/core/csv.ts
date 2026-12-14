/**
 * One line of a CSV file. A spreadsheet runs text that starts with one of these as a formula, and the
 * text may come from someone else (a bank's narration, a shared bill), so it gets an apostrophe in
 * front, which spreadsheets show as plain text. Numbers stay numbers.
 */
export function csvLine(cells: string[]): string {
  return cells.map((v) => {
    const safe = /^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }).join(",");
}
