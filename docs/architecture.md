# Architecture

How Tally's code and data fit together. For the rules about secrets, headers and database access, see [SECURITY.md](../SECURITY.md).

- [The big picture](#the-big-picture)
- [Pages](#pages)
- [Code layout](#code-layout)
- [How a change flows through the app](#how-a-change-flows-through-the-app)
- [Data](#data)
- [How the numbers are worked out](#how-the-numbers-are-worked-out)
- [Sync](#sync)
- [Releases and offline use](#releases-and-offline-use)
- [Backup and restore](#backup-and-restore)
- [API functions](#api-functions)
- [Where each feature lives](#where-each-feature-lives)
- [Common changes](#common-changes)

## The big picture

Tally is a local-first web app. Each browser has its own full copy of the data in IndexedDB, and the app reads and writes only that copy. Signing in adds sync through Supabase on top. Everything else works the same without it.

```mermaid
flowchart LR
  subgraph Browser
    UI[React screens] --> Store[store.ts<br/>state in memory]
    Store -- each change, in one step --> IDB[(IndexedDB<br/>records and outbox)]
    IDB --> Cloud[cloud.ts]
    SW[Service worker<br/>cached app files]
  end
  Cloud <-- sync_push and reads --> DB[(Supabase<br/>sync_records)]
  UI -- usage, crashes, feedback --> Collect[/api/collect/]
  UI -- delete account --> Delete[/api/delete-account/]
  Collect --> Tables[(usage, errors,<br/>feedback)]
  Delete --> DB
```

**Why it's built this way**

- **It's fast and works offline.** No screen waits for the network.
- **An account is optional.** Someone who never signs in sends none of their money data anywhere.
- **The server is small:** one synced table, one database function for uploads, and two API functions.

The cost is that calculations run in the browser, and a person who isn't signed in has only the copy on their device. That's why backups and reminders matter.

**Stack:** React 19, TypeScript, Vite 8, plain CSS, Supabase (sign-in and Postgres) and Vercel. Receipts are read by Tesseract, PDFs by pdf.js and spreadsheets by SheetJS. All three load only when they're needed, from Tally's own build.

## Pages

| Address | Files | What it is |
|---|---|---|
| `/` | `index.html`, `src/landing/` | Public page. Its demo runs the app's own parser and budget sums on a sample month |
| `/app` | `app.html`, `src/main.tsx` | The app |
| `/demo` | `demo.html`, `src/data/demo.ts` | The same app on [sample data](#the-demo) |
| `/privacy`, `/terms` | `privacy.html`, `terms.html` | Privacy and terms |
| `/pay#…` | `pay.html`, `src/pay/` | A payment request opened from a shared link. The details are after the `#`, so they never reach a server |
| Not found | `404.html` | |

`public/forward.js` sends old app links that point at `/` on to `/app`.

Search engines may list `/`, `/privacy` and `/terms`, which `public/sitemap.xml` names. The others carry a `noindex` tag. `robots.txt` doesn't block them, because a crawler has to open a page to see the tag.

A new page goes in three places: `PAGES` and `rollupOptions.input` in `vite.config.ts`, and `PAGES` in `sw/service-worker.js`. Without the last one, it opens as the app when there's no connection.

### The demo

`DEMO` is true when the address is `/demo`. Then:

- `db.ts` opens the database `tally-demo` instead of `tally`, so nothing can reach a person's own records.
- `cloud.ts` turns sign-in and sync off, even for someone signed in.
- Other tabs are told on a separate channel, usage isn't counted, and links such as `?log=` are ignored.
- `openDemo` restores `sampleData(now)` the first time, through the same checks as a backup. The dates follow today, so the month always looks lived in.

### Text and layout sizes

Text sizes are in `rem`, so they follow the browser's text size setting. Keep new ones that way. Chart labels and the dense calendar stay between 11 and 14 px, because they can't grow without overlapping. Prefer grids that fit as many columns as there's room for over fixed counts.

`tokens.css` defines stand-in typefaces, matched in size to the real ones, so the page doesn't move when those load.

## Code layout

| Folder | What's in it | Rule |
|---|---|---|
| `src/core/` | Calculations and parsers: money, budgets, cards, loans, groups, people, reports, statements | No storage, network or React |
| `src/data/` | State, IndexedDB, sync, backup, telemetry and updates | The only code that reads or writes data |
| `src/screens/` | One file per screen or large form | Changes data only through `store.ts` |
| `src/ui/` | Shared pieces: sheets, charts, icons, selects | |
| `src/i18n/` | Hindi, Telugu and Tamil. The English text is the key | |
| `api/` | Vercel functions | The only code that uses the secret key |
| `supabase/migrations/` | Database tables, access rules and functions | Add files, never edit applied ones |
| `sw/` | Service worker template, filled in by the build | |
| `scripts/` | Security tests and the scan of the finished build | |

Unit tests sit beside the code they check, as `*.test.ts`. They save to an IndexedDB in memory. Browser tests are in `e2e/`, with `e2e/cloud.ts` standing in for Supabase. `scripts/database.test.ts` runs the real migrations in an in-memory Postgres.

## How a change flows through the app

1. A screen calls a function in `src/data/store.ts`, such as `addExpense`.
2. The function updates the state in memory. Screens use `useTally()`, so they redraw straight away.
3. `write` saves the record to IndexedDB. If this device belongs to an account, the same transaction puts the change in `outbox`, so a saved change is never left out of sync.
4. `cloud.ts` hears about it and uploads the queue about 1.5 seconds later.
5. Other open tabs are told, and read the data again.

**If a save fails,** `write` puts the record back as it was last saved and keeps the change in `state.unsaved`. The totals then never count something that isn't stored. `UnsavedBar` offers **Try again** (`retryUnsaved`) and a backup, which includes those changes. Settings are tried again field by field, so an old attempt can't undo a newer setting. If storage can't be opened at all, `state.problem` says why and `StorageHelp` explains what to do.

`load()` runs at startup, after sync brings in changes, and when another tab saves. It waits for saves in progress, so it never reads an older copy over a newer one.

**Repeats** are added by `runDue`, after the first sync and when the app comes back into view: bills, income, EMIs, transfers and card payments. `duesSince` in `core/schedule.ts` lists every due date since the last one handled. The current one is added. Earlier ones go in the record's `missed` list until the person confirms them (`missedDues`, `addMissed`). Each entry's ID is made from the repeat and its period, so it can't be added twice, even from two devices. These changes are dated to when they were due (`asOf`), so a person's own edit always wins over them.

`load()` also repairs data saved by older versions:

- `clearPaidByAccounts` removes the account from bills that someone else paid.
- `placeOldSettlements` puts older People settle-ups into the person's groups.

Both can run any number of times with the same result.

## Data

Records are typed in `src/data/store.ts` and stored in the IndexedDB database `tally`. The stores and version number are in `src/data/db.ts`.

| Store | Type | Notes |
|---|---|---|
| `expenses` | `Expense` | Includes split expenses and group bills |
| `incomes` | `Income` | |
| `recurringIncomes` | `RecurringIncome` | Salary and other monthly income |
| `bills` | `Bill` | Bills and subscriptions |
| `accounts` | `Account` | Bank, card, cash and investment |
| `transfers` | `Transfer` | Between your own accounts. A card payment is a transfer to the card |
| `ledger` | `LedgerEntry` | Money lent, borrowed or paid back |
| `loans` | `Loan` | Includes card purchases converted to EMI |
| `budgets` | `CategoryBudget` | The key is the category |
| `goals`, `chips` | `Goal`, `Chip` | `chips` are the one-tap repeats |
| `kv` | | `settings`, the restore point and the sync position |
| `outbox` | `Change` | Changes waiting to upload |

Settings hold more than preferences: categories, rules, groups, repeating transfers and statement layouts are lists inside `settings`.

**Conventions**

- **Amounts are whole numbers of paise.** ₹350 is `35000`. Format them with `formatMoney` and read typed ones with `parsePaise`.
- **Times are milliseconds since 1970.** `occurredAt` is when it happened and `createdAt` is when it was recorded.
- **Expenses name their account.** `expense.account` is text matched to an account's name, ignoring capitals. Transfers use account IDs.
- **A missing optional field means the older behaviour.** A bill without `every` is monthly, for example. Keep that true for new fields, because old records and backups won't have them.

## How the numbers are worked out

### Your spending

Only your share counts: `myShareOf(expense)`. That's `myShare` for an unequal split, otherwise `amount ÷ splitWays`. When it doesn't divide evenly, whoever paid takes the odd paise, so the shares always add up to the bill. Pending and excluded expenses don't count toward the budget (`counts`).

### Safe to spend

`safeToSpend` in `core/safeToSpend.ts` does the whole calculation:

```
held back = unpaid bills and EMIs due before the month ends + what's kept aside
today     = max(0, budget − spending before today − held back) ÷ days left
```

- `commitments` lists what's still due. A bill is held back until it's logged, then counts as spending.
- `freeMoney` is what's in bank and cash accounts, minus what's owed on cards and due from them. It's known only when every one of those accounts is `tracked`. The figure is never more than this.
- Card purchases count as spending when they're made, so a card bill isn't held back from the budget.
- `settings.budgetHistory` remembers each month's budget. Use `budgetFor(settings, month)`, not `monthlyBudget`, for past months.

### Account balances

`liveBalance` starts from the balance you last entered and adds what has been recorded since:

- Transfers move every account.
- Expenses, income and money with people move it only if the account is `tracked`.
- An entry made before you entered the balance is taken to be in it, unless `inBalance` says otherwise (`applies`). Statement imports go by their date instead.
- A bill someone else paid, a pending expense and a purchase converted to EMI never move a balance.

A card's balance is what's **owed**, so paying it lowers the number.

### Credit card bills

`cardCycle` finds the last statement date and its due date. `cardBill` then splits what's owed:

- **Billed** is what's owed minus what's been charged since the statement.
- It's **due** until the due date, then **overdue**. Overdue is known only for tracked cards, because payments are visible only there.
- **Spent since the statement** is never more than what's owed, so paying early brings it down.

### People and groups

`people()` adds up split expenses and the ledger for each name. Names are matched without regard to capitals or spacing (`personKey`). A positive balance means they owe you.

`LedgerEntry.amount` is the change in what the person owes you:

| Entry | Amount |
|---|---|
| You lent | + |
| You borrowed | − |
| They paid you back | − |
| You paid them back | + |

Groups have no records of their own. A group bill is an ordinary expense or ledger entry with `group` set. `planGroupBill` decides which:

| Who paid | Who it's for | Stored as |
|---|---|---|
| You | You and others | A split expense |
| Someone else | You and others | A split expense with `paidBy`, and no account |
| Someone else | Only you | An expense with `paidBy` and `splitWays: 1` |
| You | Only others | One `lent` entry for each person |
| Someone else | Only others | Nothing |

`groupStanding` works out the balances inside one group. `allocateSettlement` shares a settle-up made in People across the person's groups, in order, and leaves any rest outside groups.

## Sync

The rules are in `src/data/syncCore.ts`, with no network code, so they can be tested. `src/data/cloud.ts` does the sending and receiving.

```mermaid
sequenceDiagram
  participant A as Phone
  participant S as Supabase
  participant B as Laptop
  A->>A: Save to IndexedDB and outbox
  A->>S: sync_push(changes)
  Note over S: Keeps the newest edit,<br/>stamps synced_at
  B->>S: Rows changed since my last sync
  S-->>B: Changed rows
  B->>B: Apply, unless a newer edit is waiting here
```

- **Which account a device belongs to** is in `kv` under `syncAccount`. While it's there, every change is queued, even when the sign-in has expired. Another person signing in is asked whether to add or remove the data first.
- **A refused record doesn't hold up the others.** A refused batch is split until the bad record is found. It stays in the queue, marked `refused`, and Settings names it. Retries wait longer each time.
- **Signing out** first checks that everything here is in the account, and refuses if it isn't.
- Every record is one row in `sync_records`: its kind, its ID and its JSON.
- **The newest edit wins,** by `changed_at` from the device. The whole record is replaced, not single fields. The server limits how far ahead a fast clock can be.
- **Reads go by `synced_at`,** which the server sets, so a device with a wrong clock can't hide changes.
- **Deletions are rows too** (`deleted = true`), so other devices learn about them.
- Devices sync after each change, when the app comes into view, when the connection returns, and every minute while it's visible.
- **On a device's first sign-in,** the account's data comes first. Then whatever only that device has is uploaded.
- The lock setting and last backup date stay on each device (`DEVICE_ONLY`).

## Releases and offline use

The build writes `dist/sw.js` from `sw/service-worker.js`, with a version made from every file and the list of files to cache. The build fails if one is missing.

A new release downloads in the background and waits. `src/data/updates.ts` tells the app, which shows "A new version of Tally is ready". **Reload** switches to it and clears the old cache, so an open tab never mixes old and new code. The PDF and spreadsheet readers are cached the first time they're used, and the receipt reader isn't cached by the service worker.

If a release raises the IndexedDB version, tabs on the old release close their connection and reload.

## Backup and restore

`src/data/backup.ts` checks the whole file before anything changes. It rejects files that aren't Tally's, newer versions, and expenses with a broken amount or date. It fills in defaults for older backups.

The restore is one IndexedDB transaction, so it happens completely or not at all. The data it replaces is kept as a restore point that can be swapped back.

**With a password,** `src/data/protectedBackup.ts` seals the same file with Web Crypto: PBKDF2-SHA-256 (600,000 rounds) and AES-256-GCM. The file says how it was made, so the rounds can go up later. [The threat model](threat-model.md#decisions) explains why stored data isn't encrypted.

Home reminds people to back up when they have 20 or more expenses and no backup in 30 days.

## API functions

| Function | Who can call it | What it does |
|---|---|---|
| `POST /api/collect` | Tally's own pages | Stores usage counts, crash reports and feedback. Accepts known fields only, with size and rate limits |
| `POST /api/delete-account` | The signed-in person, with their access token | Signs out every device, then deletes the account. Synced rows go with it |

`/api/collect` answers with a status and no body:

| Status | Meaning |
|---|---|
| 204 | Accepted |
| 400 | Not valid |
| 403 | Sent from another site |
| 413 | Too large |
| 429 | Too many requests |
| 500 | The database refused it |
| 503 | The server's variables aren't set |

`/api/delete-account` answers with a `message`: 200 when it's deleted, 401 when the sign-in is missing or expired, and 500 when it couldn't be done.

## Where each feature lives

| Feature | Screen | Logic |
|---|---|---|
| Quick add, Type or scan, receipts | `screens/AddSheets.tsx` | `core/smartParser.ts`, `data/smartAdd.ts`, `core/receiptParser.ts` |
| Expense details | `screens/Detail.tsx` | `updateExpense`, `keepShares`, `convertToEmi` |
| Setup | `screens/Welcome.tsx` | Progress is in `localStorage` under `tally:setup` until it's finished |
| Demo | `ui/DemoBar.tsx` | `data/demo.ts`, `data/demoStore.ts`, `data/sample.ts` |
| Cards on Home | `ui/HomeCardsSheet.tsx` | `core/homeCards.ts`, `settings.homeCards` |
| Home | `screens/Dashboard.tsx`, `ui/SafeToSpendSheet.tsx` | `core/safeToSpend.ts`, `core/budget.ts`, `commitments`, `freeMoney` |
| Payments missed while closed | `ui/MissedSheet.tsx` | `core/schedule.ts`, `missedDues`, `addMissed` |
| Failed saves and blocked storage | `ui/Storage.tsx` | `write`, `retryUnsaved`, `load` |
| Backups | `screens/More.tsx`, `ui/BackupPassword.tsx` | `data/backup.ts`, `data/protectedBackup.ts` |
| Activity and calendar | `screens/Activity.tsx`, `ActivityRows.tsx`, `Calendar.tsx` | `data/activity.ts` |
| Reports | `screens/Reports.tsx`, `MonthDetail.tsx` | `core/reports.ts`, `core/analytics.ts`, `billPayments` |
| Accounts | `screens/Accounts.tsx`, `AccountSheet.tsx` | `liveBalance`, `accountItems` |
| Linking entries to accounts | `ui/LinkAccountsSheet.tsx`, `LedgerLinkSheet.tsx` | `unlinkedGroups`, `previewLink`, `linkGroups`, `linkLedger` |
| Credit cards | `ui/CardSheet.tsx`, `ui/PayCardSheet.tsx` | `core/cards.ts`, `cardStatus`, `cardActivity`, `runDueCardPayments` |
| Bills and subscriptions | `screens/Plan.tsx` | `core/schedule.ts`, `cancelBill`, `restartBill`, `cancelledSavings`, `chargedAfterCancel` |
| Repeating charges found | `screens/Plan.tsx` | `core/recurring.ts` |
| Next 30 days by account | `screens/Plan.tsx` | `scheduledFlows` |
| Loans and EMIs | `screens/Plan.tsx` | `core/loans.ts` |
| People and payment links | `screens/People.tsx`, `src/pay/` | `core/people.ts` |
| Splitwise groups | `screens/Groups.tsx` | `core/groups.ts` |
| Splitwise import | `screens/People.tsx` | `core/splitwise.ts`, `importSplitwise` |
| Statement import | `screens/Import.tsx` | `core/statement.ts`, `core/pdfTable.ts` |
| Categories and rules | `screens/Categories.tsx`, `Rules.tsx` | `core/categories.ts`, `core/rules.ts` |
| Recap and picture | `screens/More.tsx`, `RecapShare.tsx` | `core/recap.ts`, `ui/recapImage.ts` |
| Account and sync | `screens/Account.tsx` | `data/cloud.ts`, `data/syncCore.ts` |
| Settings, search, inbox | `screens/More.tsx` | |
| App lock | `screens/lock.ts` | WebAuthn on the device |
| Shortcut links | | `handleUrlActions` |

Functions without a file are in `src/data/store.ts`.

## Common changes

**Add a field to a record**

1. Add it as optional to the type in `src/data/store.ts`, and say what a missing value means.
2. Read and check it in `src/data/backup.ts`. Otherwise a restore drops it.
3. Add a test. Sync carries it already, because records sync as JSON.

**Add a new kind of record**

1. Add the store in `src/data/db.ts` and raise `DB_VERSION`.
2. Add the kind to `SyncKind`, `KIND_OF` and `STORE_OF` in `src/data/syncCore.ts`.
3. Write a migration that adds it to `sync_records_kind_check`. Apply it before the release, or uploads fail.
4. Add it to `State`, `load`, `allRecords`, `exportJSON`, `restoreBackup`, `undoRestore` and `DATA_STORES` in `store.ts`, and to `backup.ts`.

**Add text to a translated screen:** wrap it in `t("…")` and add it to `hi.ts`, `te.ts` and `ta.ts`. `i18n.test.ts` fails if one is missing. Some detailed screens are in English only.

**Add a usage event:** add its name in both `src/data/telemetry.ts` and `api/collect.ts`. The server ignores names it doesn't know. Never send amounts, names, notes or merchants.

**Change a security rule:** change [SECURITY.md](../SECURITY.md) and `scripts/security.test.ts` in the same commit.
