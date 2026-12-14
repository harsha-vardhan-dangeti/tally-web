# Codebase audit

> **A record of 14 December 2026, before any fixes.** The P0 and P1 problems below were fixed in [Phase 1](IMPLEMENTATION_PLAN.md#phase-1-correct-and-safe).

Checked on 14 December 2026 against commit `fd9ec05`, the version that is live. No app code was changed.

Tally has a sound base: exact amounts, offline storage, strict security rules and no known vulnerable packages. **It isn't ready for the next stage of features, because some records never reach the account, and signing out can then delete the only copy.** It can also skip repeating payments and save the wrong amount from a typed sentence.

- [Critical problems](#critical-problems)
- [Baseline](#baseline)
- [Architecture](#architecture)
- [Database](#database)
- [Security and privacy](#security-and-privacy)
- [When something fails](#when-something-fails)
- [Smart add](#smart-add)
- [Tests](#tests)
- [Performance](#performance)
- [Code to remove](#code-to-remove)
- [What was not checked](#what-was-not-checked)

Each requirement's status is in the [feature inventory](FEATURE_INVENTORY.md). The fixes are in the [implementation plan](IMPLEMENTATION_PLAN.md).

## Critical problems

"Reproduced" means it was made to happen in a test. No real account or user data was used.

| # | Problem | What the person sees | Evidence |
|---|---|---|---|
| P0-1 | Some changes never upload, and signing out then deletes them | "Synced just now", then the expense is gone | Reproduced |
| P0-2 | One record the server refuses blocks every other upload | "Sync failed" until that record is fixed | Reproduced |
| P0-3 | Missed bills, salary, EMIs and transfers are skipped | Spending and balances are wrong after a break from the app | Reproduced for bills and salary; read in code for EMIs and transfers |
| P0-4 | Card auto-pay happens only if Tally is opened on the due date | The bill shows Overdue and the balances are wrong | Reproduced |
| P0-5 | Safe to spend ignores bills, EMIs, card dues and savings | A daily figure that is too high, until rent is paid | Reproduced |
| P0-6 | Smart add saves income as spending and misreads some amounts | "salary 85k credited" becomes ₹85,000 spent | Reproduced |
| P0-7 | A failed save stays on screen | The expense disappears on the next visit | Reproduced |

### P0-1: Changes that never upload

When someone is signed in, each change should join a queue (the `outbox`) and then upload. These cases skip the queue:

| How the change was made | Queued | Uploaded later |
|---|--:|--:|
| Tapped in the app, online | Yes | Yes |
| Tapped, offline, recently signed in | Yes | Yes |
| iPhone Shortcut link (`?log=`) | No | **No** |
| Tapped, offline, more than an hour since last use | No | **No** |
| Tapped, after the sign-in was revoked | No | **No** |

In the sign-out test, an expense was logged from a Shortcut link. Tally said it was synced and would come back after signing in again. Signing out removed it from the device, and it had never reached the account.

**Why:** the store reports changes only once `startCloud()` ([cloud.ts:225](../src/data/cloud.ts#L225)) has finished checking the sign-in.

- Shortcut links, automatic bills and data repairs run before that.
- If an expired sign-in can't be renewed offline, `startCloud()` stops and doesn't try again during that visit.
- Signing in again as the same person doesn't look for records that were missed.
- A record and its queue entry are saved separately ([store.ts:507](../src/data/store.ts#L507)), so closing the app between the two loses the entry.

**Until this is fixed:** download a backup before signing out.

### P0-2: One refused record blocks the rest

Changes upload in groups of 200. If the server refuses one, for example because it is over 64 KB, the whole group fails. Tally sends the same group again every minute. Nothing sets the bad record aside or says which one it is.

### P0-3 and P0-4: Missed repeats

Tally adds only the current period. The test opened Tally on 14 December after a break since 20 September:

| Repeat | Expected | Added |
|---|--:|--:|
| Monthly bill | 3 | 1 |
| Weekly bill | 13 | 1 |
| Monthly salary | 3 | 1 |

Card auto-pay looks for a bill that is still due. Once the due date passes, the bill becomes overdue and auto-pay no longer finds it. Opening Tally on 3 December for a bill due on the 2nd made no payment.

Code: `runDueBills`, `runDueIncome`, `runDueLoans`, `runDueTransfers` and `runDueCardPayments` in [store.ts](../src/data/store.ts).

### P0-5: Safe to spend

The figure is the budget minus spending, divided by the days left. It is calculated correctly, but leaves out money that is already promised.

With a ₹30,000 budget on 1 December and ₹15,000 rent due on the 5th:

| Day | Shown today | With rent held back |
|---|--:|--:|
| 1 December | ₹967 | ₹483 |
| 5 December, rent added | ₹0 | ₹555 |
| 6 December | ₹576 | ₹576 |

This assumes nothing else is spent. The last column is worked out by hand, not shown by the app.

- Setup advises leaving rent out of the budget if it's added as a bill. Automatic bills do count toward the budget, so following that advice makes the figure wrong.
- The month-end projection multiplies spending so far by the days in the month. After the rent it projected ₹77,500.
- Past months are compared with today's budget, so changing the budget changes how old months look.

### P0-6: Smart add

See [Smart add](#smart-add).

### P0-7: A failed save

With storage full, Tally says "Couldn't save to this browser's storage", but the expense stays on screen and counts in every total. After a reload it is gone. There is no advice and no way to try again.

## Baseline

| Check | Result |
|---|---|
| Types (`npx tsc --noEmit -p .`) | Pass |
| Tests (`npx vitest run`) | 199 of 199 pass, 28 files |
| Build and its security check (`npm run build`) | Pass |
| Known vulnerabilities (`npm audit`) | 0 |
| Linter | None is set up |

The app file is 762 KB (217 KB compressed). Seven packages have minor updates waiting; none is a security fix.

## Architecture

[Architecture](architecture.md) describes how the code fits together. The overall shape is right and needs no rewrite.

**Keep:** calculations in `src/core` are separate from screens and storage, amounts are whole paise, every way of logging goes through one function, and large readers (PDF, Excel, receipts, Supabase) load only when used.

| Finding | Effect | Suggested change |
|---|---|---|
| `store.ts` is 1,975 lines and does loading, saving, totals, repeats, backup and links | Hard to change safely | Split it by subject as each part is worked on |
| All settings are one synced record, including groups, rules and categories | Edits on two devices undo each other | Sync groups and rules as separate records |
| Two open tabs don't know about each other | Reproduced: the second tab's change erased the first's | Tell other tabs when something changes |
| `Plan.tsx` (869 lines) holds five features | Slow to work on | Split by feature |
| Similar "run what's due" code exists five times | The same bug in all five | One shared function for working out missed dates |

No duplicate components stood out while reading the screens.

## Database

One table holds people's records: `sync_records`, with one row per record and an index for downloading changes in order. Three more hold usage counts, crash reports and feedback. This suits an app that works offline.

- Each person can reach only their own rows, and only the server can read the other three tables.
- The database checks the record type, ID length and size. It doesn't check that an amount is a whole number or that a date is valid, so a bad version of the app could store bad data.
- The database in the browser has no indexes because everything is read at the start.

## Security and privacy

No critical weakness was found. The live site sends every expected security header, the build contains no server keys, and nothing allows raw HTML.

| Priority | Finding |
|---|---|
| P1 | The privacy page and landing page say the receipt reader comes from jsDelivr. Tally now serves it itself |
| P1 | Crash reports include the raw error text. The privacy page promises they never contain anything logged, and nothing enforces that |
| P1 | "Delete all data" keeps settings: group members' names, rules, categories, the person's name and their UPI ID (read in code) |
| P1 | A CSV export writes text such as `=HYPERLINK(…)` unchanged. A spreadsheet may run it as a formula |
| P1 | Vercel deploys even when tests fail |
| P2 | Imports have no size limit, so a huge file can freeze the tab |
| P2 | Backups are readable by anyone who has the file |

## When something fails

| Situation | What happens today |
|---|---|
| No connection | Works |
| Damaged or newer backup | Refused with a clear message |
| Storage full | [P0-7](#p0-7-a-failed-save) |
| Storage blocked by the browser | Stays on "Loading…" for good |
| Crash | A screen with a backup button, but it also shows the raw error |
| Offline payment link | Opens the app instead of the payment page |
| Waiting for data | The word "Loading…" |
| Nothing logged yet | Every main screen says what to add |

## Smart add

The six sentences from the requirements:

| Typed | Result | |
|---|---|---|
| chai 20 gpay | ₹20, UPI | Pass |
| petrol 2k yesterday | ₹2,000, yesterday | Pass |
| rent 15k paid | ₹15,000 in Bills. There is no Housing category | Partial |
| emi 12.5k on 5th | ₹12,500 in Bills. The date is ignored | Partial |
| dinner 2400 split 3 | Not split. "split 3 ways" works | Fail |
| salary 85k credited | Saved as spending | Fail |

It also uses the first number it finds as the amount:

| Typed | Saved as |
|---|--:|
| laptop 1.2 lakh | ₹1.20 |
| iphone 15 79900 | ₹15 |
| bought 2 coffees 180 | ₹2 |
| dinner 5 oct 900 | ₹5 |
| received 500 from ravi | ₹500 spent |

The result is visible before saving and can be undone, but it's easy to miss. "Debit card" is saved as "Credit card". Code: [smartParser.ts](../src/core/smartParser.ts).

## Tests

Coverage was measured in a temporary copy, because no coverage tool is installed.

| Part | Lines covered | Target |
|---|--:|--:|
| `src/core` (calculations) | 97.3% | 95% |
| `src/data` (files that tests load) | 67.6% | – |
| `db.ts` (browser database) | 34.7% | – |
| `api/` (server functions) | 0% | – |
| Screens, shared components and `cloud.ts` | No tests | – |

**The overall figure can't be compared with the 85% target.** The tool reports 78.7%, but leaves out every file that no test loads, including all the screens and the sync code. The true figure is lower.

None of the 19 critical journeys has an automated browser test in the repository.

The requirements also list 17 money edge cases:

| Result | Cases |
|---|---|
| Correct | Zero budget, over budget, last day of the month, leap years, February, month boundaries, fractional amounts, duplicate statements, card repayments, deletion seen by an offline device (merge rules only), damaged backup |
| Wrong | ₹100 between three people (1 paisa lost), a payment on the 31st (the latest day is 28), partial refunds (not supported), too little storage, changes in two tabs |
| Not tested | Updating the app with changes waiting. Time zone changes while travelling |

## Performance

Measured in the built app on a computer slowed down four times, at phone width. These are lab results, not measurements from real users.

| Expenses | Open Home | Log a repeat | Open Activity | Open Plan | Memory |
|--:|--:|--:|--:|--:|--:|
| 100 | 204 ms | 27 ms | 128 ms | 20 ms | 8 MB |
| 1,000 | 217 ms | 35 ms | 40 ms | 26 ms | 9 MB |
| 10,000 | 492 ms | 181 ms | 90 ms | 139 ms | 14 MB |
| 50,000 | 3,751 ms | **2,632 ms** | 330 ms | **2,498 ms** | 88 MB |

Tally is quick up to 10,000 expenses, which is several years at ten a day. Work on 50,000 can wait.

First visit on a slow connection (1.6 Mbps):

| Page | Main content | Target | Layout shift | Target |
|---|--:|--:|--:|--:|
| Landing page | 0.5–0.6 s | 2.5 s | **0.133** | 0.1 |
| App | 1.8 s | 2.5 s | 0 | 0.1 |

The landing page moves more than it should while loading. The cause wasn't traced.

## Code to remove

Search for each name again before deleting it.

- **Never used:** `homeCurrency`, `accountChoices`, `incomeBeforeBalance`, `loanEmi`, `loanSummary`.
- **Used only by tests:** `unlinkedIncomes`, `unlinkedIncomeRules`.
- **Styles that look unused:** `b3`, `b4`, `b5`, `flow-fill`, `flow-mini`, `flow-row`, `flow-track`, `legend-dot`, `tally-gone`, `tally-left`, `tally-today`, `visually-hidden`. Some class names are built in code, so check these on screen.
- **Not in git:** `macos/` holds an empty Xcode project.

No unused packages were found.

## What was not checked

- Two real accounts trying to read each other's data. The rules were checked by reading them.
- The list of allowed sign-in addresses in Supabase.
- Real iPhones and Android phones, Safari and Firefox.
- Screen readers and browser zoom.
- GitHub's test history, because its command-line tool isn't installed here.
- Lighthouse scores and real visitors' speeds.
