# Implementation plan

Written on 14 December 2026 from the [codebase audit](CODEBASE_AUDIT.md), [feature inventory](FEATURE_INVENTORY.md) and [usability audit](USABILITY_AUDIT.md).

**Phases 1 and 2 are released.** Phase 3 needs the owner's approval.

| Phase | Purpose | Status |
|---|---|---|
| 0 | Audit | Done |
| [1](#phase-1-correct-and-safe) | Correct and safe | Released |
| [2](#phase-2-clear-and-accessible) | Clear and accessible | Released |
| [3](#phase-3-daily-work) | Daily work | Not started |
| [4](#phase-4-insight-and-planning) | Insight and planning | Not started |
| [5](#phase-5-ready-for-growth) | Ready for growth | Not started |

## Decisions made

The owner agreed to all four on 14 December 2026.

| # | Question | Decision | Needed before |
|---|---|---|---|
| 1 | Does the monthly budget include bills? | Yes, always. Tally holds unpaid bills back from safe to spend, and the setup advice about rent changes to match | Step 6 |
| 2 | What happens to payments missed while Tally was closed? | Show them in one list, all ticked, to confirm once. Adding them silently could repeat payments already logged by hand | Step 4 |
| 3 | What may crash reports contain? | The error type and where it happened, without the message | Step 8 |
| 4 | Should failing tests block a release? | Yes. Run the tests as part of the Vercel build | Step 1 |

## Rules for every step

- One step at a time, each in its own commit, with a test that fails before the fix.
- Run the type check, tests and build, then try the change in a browser.
- Deploy only when the owner says so.
- Never change stored records without a backup and a way to go back.
- Update the [architecture page](architecture.md) and [user guide](user-guide.md) in the same commit.

## Phase 1: Correct and safe

Covers TALLY-002, 003, 004, 005 and 024. Steps are in order. Size compares steps with each other: S is the smallest.

| Step | Work | Fixes | Size | Depends on |
|--:|---|---|---|---|
| 1 | Safety net | Releases that fail tests | S | Decision 4 |
| 2 | Never lose a change | P0-1, part of P0-7 | L | 1 |
| 3 | One bad record can't block sync | P0-2 | M | 2 |
| 4 | Catch up on missed repeats | P0-3, P0-4 | M | 2, decision 2 |
| 5 | Smart add: amount and type | P0-6 | M | 1 |
| 6 | Safe to spend with commitments | P0-5 | L | 4, decision 1 |
| 7 | Failed saves and blocked storage | P0-7 | M | 2 |
| 8 | Privacy and security fixes | The P1 findings in the audit | M | Decision 3 |

**Result, 14 December 2026.** All eight steps are done. 410 unit tests and 26 browser tests pass. What changed from the plan:

- **Step 5:** "credit card bill 5000" is still saved as spending on the card, and "lent 500 to ravi" as an expense.
- **Step 6:** category budgets don't keep a history yet, only the monthly one.
- **Step 8:** the two-account test runs the real migrations in an in-memory Postgres on every build, instead of a separate Supabase project. It doesn't cover the live project's own settings.
- **Step 8:** stored data stays unencrypted. The [threat model](threat-model.md#decisions) says why.
- **Two more development packages** than planned: `fake-indexeddb` and `@electric-sql/pglite`. Neither reaches users.

### Step 1: Safety net

Run the tests inside `npm run build`, so Vercel stops a release that fails. Add a coverage tool, an accurate coverage report and the first browser test: sign in, log, sign out.

- **Files:** `package.json`, `vite.config.ts`, `.github/workflows/ci.yml`, a new `e2e/` folder.
- **New development packages:** `@vitest/coverage-v8` and Playwright. Neither reaches users.
- **Risk:** low. Builds take a little longer.
- **Undo:** revert the commit.

### Step 2: Never lose a change

Queue every change from the moment Tally opens, whether or not the sign-in has been confirmed. Save the record and its queue entry together. Keep trying to restore the sign-in. Before signing out, compare the device with the account, and refuse if anything is missing there.

Some people may already have records that never uploaded. The first sync after this update must find and upload them.

- **Files:** `data/cloud.ts`, `data/store.ts`, `data/db.ts`, `data/syncCore.ts`.
- **Data:** no database change. The queue notes which account it belongs to, so one person's changes can't reach another's account on a shared device.
- **Risk:** high, because this is the code that protects data. An old copy on the device must not replace a newer one in the account, and a record deleted on another device must not come back.
- **Tests:** the five cases in the audit, sign-out, two accounts on one device, and a deletion made on another device.
- **Undo:** revert. The old version ignores the extra note on queue entries.

### Step 3: One bad record can't block sync

When a group is refused, split it until the bad record is found. Set that record aside, upload the rest, and show "1 change couldn't upload" with its name and a retry. Wait longer between retries, up to a limit.

- **Files:** `data/cloud.ts`, `data/syncCore.ts`, `data/db.ts`, `screens/Account.tsx`.
- **Risk:** medium. A temporary server fault must not be treated as a bad record.
- **Undo:** revert. Records that were set aside must return to the queue, so keep them in the queue with a mark.

### Step 4: Catch up on missed repeats

One shared function lists every due date since the last one handled. Bills, salary, EMIs, transfers and card payments all use it. Support the 29th to 31st, using the last day of shorter months.

- **Files:** `core/schedule.ts`, `core/loans.ts`, `core/cards.ts`, `data/store.ts`, a new "While you were away" sheet.
- **Data:** IDs stay the same per bill and period, so nothing is added twice, even from two devices.
- **Risk:** medium. It changes past balances, which is why the person confirms first.
- **Tests:** every repeat type, after one and three months, with a leap year, the 31st and a cancelled bill.
- **Undo:** the confirmed list can be undone in one tap.

### Step 5: Smart add

Choose the amount by meaning, not position: skip dates, counts and model numbers, and read "lakh", "lac" and "L". Recognise income, refunds, "split 3" and "debit card". When the amount or type is unclear, ask before saving. Let each field be corrected in the preview.

- **Files:** `core/smartParser.ts`, `core/money.ts`, `screens/AddSheets.tsx`, `landing/main.ts` (it uses the same parser).
- **Risk:** medium. Sentences that work today must keep working, so record them as tests first.
- **Tests:** the sentences in the audit, plus every current example.
- **Undo:** revert. Nothing stored changes.

### Step 6: Safe to spend with commitments

A new file, `core/safeToSpend.ts`, does the whole calculation:

```
held back  = unpaid bills and EMIs due before the month ends + emergency reserve
today      = max(0, budget − spending before today − held back) ÷ days left
```

- A bill is held back until it's logged, then counts as spending. It is never counted twice.
- Card purchases already count as spending, so card dues are not held back from the budget. They reduce the money available.
- If balances are up to date, the figure can't be more than the money available. Expected income is never included.
- "How is this calculated?" lists each amount, and says what's missing.
- The projection leaves out fixed bills.
- The budget is remembered month by month, so changing it doesn't rewrite the past.

Savings contributions join the calculation in Phase 4, when goals have them.

- **Files:** `core/safeToSpend.ts`, `core/budget.ts`, `core/analytics.ts`, `data/store.ts`, `screens/Dashboard.tsx`, `screens/Plan.tsx`, `screens/Welcome.tsx`, `i18n/`.
- **Data:** new optional settings for the reserve and budget history. Older versions ignore them.
- **Risk:** high for trust. The main figure will drop for anyone with bills. Explain the change once, on Home.
- **Tests:** the audit's rent example, every edge case in the requirements, and that Home, Plan and Reports agree.
- **Undo:** revert. The extra settings are ignored.

### Step 7: Failed saves and blocked storage

If a save fails, take the entry off the totals, keep what was typed, and offer "Try again" and "Download backup". If storage is blocked, explain how to allow it instead of showing "Loading…". Tell other open tabs when something changes.

- **Files:** `data/store.ts`, `data/db.ts`, `App.tsx`, `ui/ErrorBoundary.tsx`.
- **Risk:** medium. Every save passes through this code.
- **Undo:** revert.

### Step 8: Privacy and security fixes

- Correct the jsDelivr statements on the privacy and landing pages.
- Make "Delete all data" remove names, rules, groups and the UPI ID.
- Remove the raw message from crash reports and the crash screen.
- Make CSV exports safe to open in a spreadsheet. Limit file sizes and amounts. Share leftover paise fairly.
- Test the access rules with two accounts.
- Write the threat model, and use it to decide on encrypted storage. Offer password-protected backups using the browser's own encryption (Web Crypto).

**Files:** `privacy.html`, `index.html`, `data/telemetry.ts`, `data/store.ts`, `data/backup.ts`, `core/money.ts`, `core/smartParser.ts`, `SECURITY.md`.
**Risk:** low to medium. A forgotten backup password can't be recovered, and the screen must say so.

**Phase 1 is finished when** every P0 problem has a passing test, the five sync cases upload, and no known way to lose data remains.

## Phase 2: Clear and accessible

Covers TALLY-006, 007, 008, 009, 014 and 015. Needs Phase 1, step 6.

1. Fix the accessibility problems: keyboard use of repeats, focus inside sheets, text size, names of progress bars.
2. Simplify Home, let people hide or reorder cards, and rename the confusing terms.
3. Make bank statement import and receipt scanning easier to find.
4. Landing page: How it works, FAQ, terms, a demo button, a sharing picture, `robots.txt`, a sitemap, the layout shift and the out-of-date "Update ready" text.
5. Setup: explain backups, remember progress, and offer sample data that is kept apart from real records.
6. Remove inline styles where screens are changed anyway. Keep the current colours.

**Main files:** `ui/components.tsx`, `styles.css`, `tokens.css`, `screens/Dashboard.tsx`, `screens/Welcome.tsx`, `index.html`.
**Main risk:** changing pixel sizes to relative ones touches every screen. Compare screenshots at all eight widths.

**Result, 14 December 2026.** All six items are done. 418 unit tests and 67 browser tests pass.

| Check | Before | After |
|---|---|---|
| Accessibility rules broken (axe-core, WCAG 2.2 AA, light and dark) | 9 | 0, with the demo and terms pages included |
| Text with the browser's text size doubled | Stays the same | Doubles, and fits at 390 px |
| Movement while the landing page loads, at worst | 0.09 | 0 |
| Sideways scrolling at the eight widths | None | None |

What changed from the plan:

- **Sizes:** changing to relative sizes alone left 75 of 80 screenshots identical. The other five differed only as much as two runs of the same build do.
- **Setup** doesn't ask for a financial goal, because the answer wouldn't change anything in Tally yet. Phase 4 can add it with goals.
- **Inline styles:** gone from Home and the new screens. About 300 remain in screens this phase barely touched.
- **Also fixed:** signed-in people were told their data lives only in this browser. A payment link opened as the app when offline. The installed app was locked to portrait.
- **One more development package:** `axe-core`, for the accessibility tests. It doesn't reach users.

Still open:

- Save buttons in most forms are greyed out without saying what's missing. Phase 3 rebuilds those forms.
- At 320 px with doubled text, Accounts, People and Quick add scroll sideways a little.
- Older versions of Tally forget the order of Home's cards when they save settings, until they update.

**Undo:** revert. The only new stored setting is `homeCards`, which older versions ignore.

## Phase 3: Daily work

Covers TALLY-010, 011, 012, 013, 021 and 022.

1. Import: edit every field, list unreadable rows, undo an import later, compare receipts.
2. Budgets: rollover, adjustable alerts, planning from money received, amounts set aside for yearly costs.
3. Refunds linked to their purchase, in full or in part.
4. Sync groups, rules and categories as separate records.
5. Settings in sections, with a theme choice.

**Database:** item 4 needs a migration that allows new record types. Release it before the app update. Older versions of Tally skip types they don't know, so keep the old copy in settings until those versions are gone.
**Main risk:** item 4 moves existing data. Rehearse it on a copy, and take a backup first.

## Phase 4: Insight and planning

Covers TALLY-017, 018, 019, 020 and 023.

1. Goals: amount needed each month, pausing, emergency funds, and their place in safe to spend.
2. Insights: show the evidence, allow dismissing, stay quiet without enough history.
3. Reminders, off by default and without amounts on the lock screen.
4. Weekly summary, budget history and printing.
5. A few more anonymous counts, such as setup finished and sync failed. Update the privacy page first.

**Main risk:** web apps can't reliably remind people while closed without a push server. On iPhone, the app must be on the Home Screen. Decide whether that is worth running.

## Phase 5: Ready for growth

Covers TALLY-016, 024 and 025.

1. Load each tab only when opened.
2. Draw only the visible part of long lists, and speed up logging with 50,000 expenses.
3. Browser tests for all 19 critical journeys, plus accessibility and screen size checks.
4. The remaining documents: database, testing, limitations and decision records. `ARCHITECTURE.md` is the existing `architecture.md`: a Mac treats the two names as one file.
5. Remove unused code. Measure again and compare with the audit.

## Not planned

The six [future ideas](FEATURE_INVENTORY.md#future-ideas-tally-027) are assessed but not scheduled. Also left out, with reasons:

- **A new framework, state library or database.** Nothing in the audit needs one.
- **The suggested colours.** The current ones pass more contrast checks.
- **An AI model for parsing or insights.** Fixed rules work offline, can be tested and keep records on the device.
- **Renaming Tally.** A decision for the owner.

## Checks that need a person

- Look at the new Hindi, Telugu and Tamil text. It hasn't been read by a native speaker.
- Old crash reports in the live database may still hold error messages. Decide whether to delete them.
- Read the [terms](../terms.html). They describe how Tally works in plain words, but no lawyer has checked them.
- Share the website's link in WhatsApp after the release, to see the picture.
- Try sign-in, offline use and Shortcuts on a real iPhone and Android phone.
- Use Tally with VoiceOver and TalkBack.
- Check the allowed sign-in addresses in Supabase.
- Rehearse going back to an earlier version on Vercel.
- Run the [sessions with real people](USABILITY_AUDIT.md#testing-with-real-people).
