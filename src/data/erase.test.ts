import { expect, it } from "vitest";
import { db } from "./db";
import { addExpense, eraseAll, exportCSV, getState, load, setSettings } from "./store";
import type { Change } from "./syncCore";

it("deleting all data removes names, rules, groups and payment details too, here and in the account", async () => {
  await load();
  await db.put("kv", { key: "syncAccount", userId: "u", cursor: null });
  setSettings({
    onboarded: true, currency: "USD", language: "hi", monthlyBudget: 50_000, payName: "Asha", upiId: "asha@bank", reserve: 100,
    groups: [{ id: "g", name: "Flat", members: ["Ravi"], createdAt: 1 }], rules: [{ id: "r", match: "ravi", category: "food" } as never],
  });
  addExpense({ amount: 100, category: "food", source: "manual", merchant: "Ravi Stores" });
  await eraseAll();
  const left = JSON.stringify(await Promise.all((["expenses", "kv", "ledger", "bills"] as const).map((s) => db.all(s))));
  expect(left).not.toMatch(/Ravi|Asha|asha|Flat/i);
  // How the app is set up stays, so it doesn't start over in another language.
  expect(getState().settings).toMatchObject({ onboarded: true, currency: "USD", language: "hi", monthlyBudget: 0, groups: [], rules: [], payName: "", upiId: "" });
  const sent = (await db.all<Change>("outbox")).find((c) => c.kind === "settings")!;
  expect(JSON.stringify(sent.data)).not.toMatch(/Ravi|Asha/i);
});

it("a CSV export can't carry a formula", async () => {
  await load();
  addExpense({ amount: 100, category: "food", source: "manual", merchant: '=HYPERLINK("http://x")' });
  expect(exportCSV()).toContain(`"'=HYPERLINK(""http://x"")"`);
});
