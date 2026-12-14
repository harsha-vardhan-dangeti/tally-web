# Feature inventory

What Tally does today, and how it compares with each requirement in the product requirements. Checked on 14 December 2026 against commit `fd9ec05`.

> This is how Tally was before Phase 1. For what has changed since, see the results in the [implementation plan](IMPLEMENTATION_PLAN.md).

- [Features](#features)
- [Requirements by module](#requirements-by-module)
- [Future ideas (TALLY-027)](#future-ideas-tally-027)
- [Every requirement](#every-requirement)

For the problems behind the gaps, see the [codebase audit](CODEBASE_AUDIT.md). For the order of work, see the [implementation plan](IMPLEMENTATION_PLAN.md).

## Features

| Area | What exists | Main code |
|---|---|---|
| Logging | Quick add, one-tap repeats, Smart add (typed sentences), receipt photos, iPhone Shortcut links, an Inbox for confirming | `screens/AddSheets.tsx`, `core/smartParser.ts`, `core/receiptParser.ts` |
| Home | Safe to spend today, this month, where it went, coming up, credit cards, net worth, recent | `screens/Dashboard.tsx`, `core/budget.ts` |
| Activity | List and calendar, filters, search, edit, undo | `screens/Activity.tsx`, `screens/Calendar.tsx`, `screens/Detail.tsx` |
| Reports | Cash flow, spending by category, place, account or tag, month in detail, monthly recap picture | `screens/Reports.tsx`, `screens/MonthDetail.tsx`, `core/reports.ts`, `core/analytics.ts` |
| Budgets | One monthly budget, weekly, monthly or yearly category limits, month start day | `screens/Plan.tsx`, `core/budget.ts` |
| Bills | Weekly, monthly and yearly bills, subscriptions, automatic logging, price rises, cancelling, suggestions found in spending | `screens/Plan.tsx`, `core/schedule.ts`, `core/recurring.ts` |
| Loans and goals | EMIs with interest, savings goals | `screens/Plan.tsx`, `core/loans.ts` |
| Accounts | Bank, cash, cards, investments, SIPs, transfers, net worth, card bills and paying them | `screens/Accounts.tsx`, `core/cards.ts`, `ui/PayCardSheet.tsx` |
| People | Splitting, groups, bills someone else paid, lending, settling up, UPI payment links, Splitwise import | `screens/People.tsx`, `screens/Groups.tsx`, `core/people.ts`, `core/groups.ts`, `core/splitwise.ts` |
| Income | One-off and regular monthly income | `screens/Plan.tsx`, `data/store.ts` |
| Importing | PDF, Excel and CSV statements, duplicate checks, remembered layouts, undo | `screens/Import.tsx`, `core/statement.ts`, `core/pdfTable.ts` |
| Your data | JSON backup, restore with swap back, CSV and Excel export, delete all data, delete account | `data/backup.ts`, `screens/More.tsx`, `screens/Account.tsx` |
| Sync | Optional Google sign-in, offline queue, newest edit wins | `data/cloud.ts`, `data/syncCore.ts`, `supabase/migrations/` |
| Privacy | Use without an account, usage switch, Face ID or Touch ID screen lock | `data/telemetry.ts`, `screens/lock.ts` |
| App | Works offline, installs, update prompt, four languages, custom categories, rules | `sw/service-worker.js`, `data/updates.ts`, `i18n/`, `core/rules.ts` |
| Website | Landing page with a working demo, privacy page, payment page | `index.html`, `privacy.html`, `pay.html` |

## Requirements by module

**Implemented** means it works today. **Partial** means some of it works, or it hasn't been proven. **Missing** means there is nothing yet. A missing item is not always a defect: many are new features.

| Module | Priority | Implemented | Partial | Missing | Not applicable |
|---|---|--:|--:|--:|--:|
| [TALLY-001: Existing Codebase Audit](#tally-001-existing-codebase-audit) | P0 | 10 | 0 | 0 | 0 |
| [TALLY-002: Safe-to-Spend Financial Engine](#tally-002-safe-to-spend-financial-engine) | P0 | 4 | 8 | 9 | 0 |
| [TALLY-003: Financial Data Integrity](#tally-003-financial-data-integrity) | P0 | 5 | 6 | 1 | 0 |
| [TALLY-004: Offline-First Architecture and Synchronization](#tally-004-offline-first-architecture-and-synchronization) | P0 | 9 | 7 | 2 | 0 |
| [TALLY-005: Security and Privacy](#tally-005-security-and-privacy) | P0 | 10 | 9 | 2 | 0 |
| [TALLY-006: Design System and Visual Identity](#tally-006-design-system-and-visual-identity) | P1 | 7 | 4 | 0 | 0 |
| [TALLY-007: Dashboard Redesign](#tally-007-dashboard-redesign) | P1 | 3 | 4 | 1 | 0 |
| [TALLY-008: Landing Page and Product Communication](#tally-008-landing-page-and-product-communication) | P1 | 5 | 6 | 5 | 1 |
| [TALLY-009: Onboarding and First-Time User Experience](#tally-009-onboarding-and-first-time-user-experience) | P1 | 5 | 3 | 3 | 0 |
| [TALLY-010: Smart Expense Entry](#tally-010-smart-expense-entry) | P1 | 6 | 7 | 3 | 0 |
| [TALLY-011: Receipt Scanning and Bank Statement Import](#tally-011-receipt-scanning-and-bank-statement-import) | P1 | 9 | 7 | 0 | 0 |
| [TALLY-012: Budget Management](#tally-012-budget-management) | P1 | 4 | 8 | 1 | 0 |
| [TALLY-013: Indian Financial Workflows](#tally-013-indian-financial-workflows) | P1 | 11 | 2 | 1 | 0 |
| [TALLY-014: Responsive Design and Mobile Experience](#tally-014-responsive-design-and-mobile-experience) | P1 | 11 | 4 | 0 | 0 |
| [TALLY-015: Accessibility and Inclusive Design](#tally-015-accessibility-and-inclusive-design) | P1 | 8 | 7 | 1 | 0 |
| [TALLY-016: Application Performance and PWA](#tally-016-application-performance-and-pwa) | P1 | 6 | 7 | 3 | 0 |
| [TALLY-017: Financial Intelligence and Insights](#tally-017-financial-intelligence-and-insights) | P2 | 6 | 8 | 1 | 0 |
| [TALLY-018: Savings Goals and Financial Planning](#tally-018-savings-goals-and-financial-planning) | P2 | 3 | 3 | 4 | 0 |
| [TALLY-019: Notifications and User Retention](#tally-019-notifications-and-user-retention) | P2 | 2 | 1 | 5 | 4 |
| [TALLY-020: Reports and Data Visualization](#tally-020-reports-and-data-visualization) | P2 | 11 | 1 | 1 | 0 |
| [TALLY-021: User Settings and Data Portability](#tally-021-user-settings-and-data-portability) | P1 | 12 | 1 | 2 | 1 |
| [TALLY-022: Error Handling and Application Reliability](#tally-022-error-handling-and-application-reliability) | P1 | 2 | 8 | 2 | 0 |
| [TALLY-023: Privacy-Conscious Product Analytics](#tally-023-privacy-conscious-product-analytics) | P2 | 11 | 3 | 11 | 0 |
| [TALLY-024: Automated Testing and Quality Assurance](#tally-024-automated-testing-and-quality-assurance) | P0 | 4 | 6 | 4 | 0 |
| [TALLY-025: Developer Experience and Architecture Documentation](#tally-025-developer-experience-and-architecture-documentation) | P1 | 8 | 6 | 2 | 0 |
| [TALLY-026: Audience-Based Usability Evaluation](#tally-026-audience-based-usability-evaluation) | P1 | 6 | 1 | 0 | 0 |
| **Total: 375** | | **178** | **127** | **64** | **6** |

## Future ideas (TALLY-027)

The requirements ask for these to be assessed, not built.

| Idea | Feasible on today's design? | What has to come first |
|---|---|---|
| Shared household budgets | Hard. Every record belongs to one person | A sharing model with permissions, new security policies, and settings split into separate records |
| Conversational assistant | Possible, read-only | Tested calculations it can call, so a model never does the maths; consent before any record leaves the device |
| Multi-currency | Hard. One currency symbol applies to every amount | A currency on each record, currencies without paise, and stored past exchange rates |
| Regional-language Smart add | Possible | A fixed English parser first, then test sentences from native speakers of Hindi, Telugu and Tamil |
| Banking connections | Not yet | A licensed provider, consent screens, and legal advice on India's Account Aggregator rules |
| Premium subscription | Possible | Evidence that people would pay. Exporting your own data must stay free |

## Every requirement

Wording is from the product requirements.

### TALLY-001: Existing Codebase Audit

| Requirement | Status | Evidence or gap |
|---|---|---|
| Generate a complete application feature inventory | Implemented | [Features](#features) below |
| Identify duplicate components and business logic | Implemented | [Audit: architecture](CODEBASE_AUDIT.md#architecture) |
| Review application architecture and separation of concerns | Implemented | [Audit: architecture](CODEBASE_AUDIT.md#architecture) |
| Identify dead code, unused dependencies and obsolete utilities | Implemented | [Audit: code to remove](CODEBASE_AUDIT.md#code-to-remove) |
| Review database schema, indexes and relationships | Implemented | [Audit: database](CODEBASE_AUDIT.md#database) |
| Identify security vulnerabilities and dependency risks | Implemented | [Audit: security and privacy](CODEBASE_AUDIT.md#security-and-privacy) |
| Identify missing loading, error and empty states | Implemented | [Audit: failures](CODEBASE_AUDIT.md#when-something-fails) |
| Review current automated test coverage | Implemented | [Audit: tests](CODEBASE_AUDIT.md#tests) |
| Identify existing performance bottlenecks | Implemented | [Audit: performance](CODEBASE_AUDIT.md#performance) |
| Create an implementation plan based on actual findings | Implemented | [Implementation plan](IMPLEMENTATION_PLAN.md) |

### TALLY-002: Safe-to-Spend Financial Engine

| Requirement | Status | Evidence or gap |
|---|---|---|
| Centralize safe-to-spend calculations in a dedicated financial calculation module | Partial | `snapshot()` in `core/budget.ts` is a pure function, but it knows only the budget and spending |
| Account for remaining discretionary budget | Implemented | Budget minus this month's spending, divided by the days left |
| Account for unpaid recurring bills and upcoming financial commitments | Missing | Bills that are due are not held back. The figure is the same with and without ₹15,000 rent due |
| Support EMI and credit card repayment obligations | Missing | EMIs and card dues are tracked elsewhere but not used here |
| Support reserved savings contributions | Missing | Goals are not used here |
| Support configurable emergency reserves | Missing | There is no reserve setting |
| Support monthly, weekly and custom salary-date budget cycles | Partial | Monthly, with a start day from 1 to 28. No weekly overall budget |
| Prevent double-counting expenses, savings, transfers and commitments | Partial | Transfers, card payments and excluded items are left out of spending. Once bills are held back, a bill must also stop counting as ordinary spending |
| Distinguish available cash balance from remaining budget | Partial | Accounts shows balances and Home shows the budget, but nothing explains the difference |
| Do not treat expected but unreceived income as available cash | Implemented | The figure never uses income, received or expected |
| Handle overspending and projected budget shortfalls | Partial | It stops at ₹0 and shows "Over budget". The month-end projection is a straight line |
| Recalculate spending allowance when relevant financial data changes | Implemented | Recalculated from saved records on every change |
| Provide a detailed explanation of how the amount was calculated | Missing | Nothing explains the figure |
| Display incomplete-data warnings when the estimate is unreliable | Missing | No warning when bills, balances or the budget are missing |
| Make financial assumptions configurable | Partial | The budget and month start day can be set; nothing else |

| On screen | Status | Evidence or gap |
|---|---|---|
| Display safe-to-spend as the primary dashboard metric | Implemented | The largest figure on Home |
| Add a How is this calculated interaction | Missing | Not available |
| Show budget remaining and upcoming commitments | Partial | What's left shows in the same card; bills are in a separate "Coming up" card |
| Display contextual warnings for projected overspending | Partial | Reports warns "On pace to go over budget", using the straight-line projection |
| Explain changes in daily allowance | Missing | Not shown |
| Clearly distinguish estimated values from confirmed balances | Missing | Not labelled |

### TALLY-003: Financial Data Integrity

| Requirement | Status | Evidence or gap |
|---|---|---|
| Use integer minor currency units or exact decimal arithmetic for monetary values | Implemented | Every amount is a whole number of paise |
| Eliminate floating-point rounding errors from financial calculations | Implemented | Amounts such as 1.005 and 19.99 were tested. Splitting is listed separately below |
| Validate transaction amounts, dates, currencies and categories | Partial | Forms check for a positive amount. There is no upper limit, so a 17-digit amount is accepted |
| Correctly differentiate income, expenses, refunds, transfers and repayments | Partial | Expenses, income, transfers, lending and loans are separate records. Smart add records income as spending |
| Prevent account transfers from being incorrectly classified as expenses | Implemented | Transfers are their own record and never count as spending |
| Prevent credit card purchases and repayments from being counted twice | Implemented | Card purchases count once and bill payments are transfers (`cards.ts` and its tests) |
| Handle partial refunds and reversed transactions | Missing | "Refund" is only a source of income; it can't be linked to a purchase |
| Implement deterministic rounding for expense splitting | Partial | ₹100 split three ways gives three shares of ₹33.33, so 1 paisa is lost |
| Validate recurring transaction generation | Partial | Nothing is added twice, but missed periods are skipped |
| Ensure transaction creation and updates are atomic where supported | Partial | Restoring is all-or-nothing. A record and its place in the upload queue are saved separately |
| Introduce safe database constraints for financial records | Partial | The database checks record type, ID length and size, but not amounts or dates |
| Ensure migrations preserve existing user data | Implemented | Migrations so far only add tables, views or allowed record types |

### TALLY-004: Offline-First Architecture and Synchronization

| Requirement | Status | Evidence or gap |
|---|---|---|
| Audit the existing IndexedDB and cloud synchronization implementation | Implemented | [Audit: sync](CODEBASE_AUDIT.md#p0-1-changes-that-never-upload) |
| Ensure offline transaction creation, editing and deletion work reliably | Partial | Saving on the device works. Some changes are never queued for upload |
| Implement or verify idempotent synchronization operations | Implemented | `sync_push` keeps the newest edit, so sending a batch twice is harmless |
| Prevent duplicate records during retries | Implemented | Each record has one ID per account |
| Use a persistent synchronization queue for pending changes | Partial | The queue survives restarts, but some changes never reach it |
| Implement a documented conflict-resolution strategy | Implemented | The newest edit wins; see [Architecture](architecture.md) |
| Handle concurrent modifications from multiple devices | Partial | Works record by record. All settings are one record, so two devices can undo each other's settings |
| Handle network interruptions during synchronization | Implemented | A batch leaves the queue only after the server accepts it (by reading the code) |
| Implement bounded retries with exponential backoff | Missing | Retries every 60 seconds and on reconnect, with no backoff or limit |
| Prevent deleted records from being restored by stale offline devices | Implemented | Deletions are kept as records and sync like edits |
| Handle expired authentication sessions without losing local changes | Missing | Changes made offline after the sign-in expires are never uploaded |
| Ensure application updates do not destroy unsynchronized data | Implemented | Updates replace app files, not records. Not tested with changes waiting |
| Provide a mechanism for recovering failed synchronization operations | Partial | "Sync now" retries, but one rejected record blocks the rest and missed changes can't be found |

| On screen | Status | Evidence or gap |
|---|---|---|
| Display online and offline status | Partial | Shown only when signed in |
| Display pending synchronization count | Partial | Shown only when offline |
| Display last successful synchronization time | Implemented | "Synced 5 min ago" in Account and the profile menu |
| Provide understandable synchronization failure messages | Partial | Some messages repeat the server's own error text |
| Allow users to retry failed synchronization | Implemented | "Sync now" |

### TALLY-005: Security and Privacy

| Requirement | Status | Evidence or gap |
|---|---|---|
| Audit Supabase Row Level Security policies for every user-owned table | Partial | Every table has row-level security, tested by reading the migrations |
| Verify that one user cannot access another user's financial records | Partial | The policies are correct on reading; no live test with two users has been run |
| Ensure privileged database credentials are never included in client bundles | Implemented | The build fails if a server key appears in it |
| Audit authentication, session expiration and token handling | Partial | Reviewed. Expired and revoked sign-ins lose changes |
| Review OAuth redirect configurations | Partial | The code returns only to Tally's own address. The allowed list in Supabase was not checked |
| Prevent cross-site scripting through user-generated financial descriptions | Implemented | React escapes text, no raw HTML is used, and the content security policy blocks outside scripts |
| Validate and sanitize all imported data | Partial | Backups are checked thoroughly. There are no file size limits, and CSV exports can contain spreadsheet formulas |
| Review Content Security Policy and other security headers | Implemented | All headers are present on the live site |
| Audit dependencies for known vulnerabilities | Implemented | `npm audit` finds nothing, in production or development packages |
| Prevent financial information from appearing in application logs | Implemented | No records are logged. The crash screen writes the error to the browser's own console |
| Ensure crash reports do not expose transaction data | Partial | Reports include the raw error text, which could contain user data |
| Review analytics collection and consent mechanisms | Implemented | Anonymous counts only, with fixed events. On by default |
| Provide clear analytics opt-out controls | Implemented | A switch in Settings, and the browser's Global Privacy Control signal is respected |
| Review local application lock limitations | Implemented | Described in Settings, the privacy page and SECURITY.md |
| Do not represent application locking as encryption unless encryption exists | Implemented | All three say the lock doesn't encrypt |
| Evaluate encrypted local storage using an explicit threat model | Missing | Planned for Phase 1 |
| Provide optional password-encrypted financial backups using established cryptographic libraries | Missing | Backups are plain JSON |
| Implement secure account deletion and data removal | Partial | Deleting an account works. "Delete all data" leaves settings behind |
| Document third-party services and their data access | Partial | The privacy page names the services, but wrongly says the receipt reader comes from jsDelivr |
| Review cross-border data storage disclosures | Implemented | The privacy page says data is stored in the United States |
| Ensure privacy policy accurately reflects actual application behavior | Partial | Accurate apart from jsDelivr and what "Delete all data" removes |

### TALLY-006: Design System and Visual Identity

| Requirement | Status | Evidence or gap |
|---|---|---|
| Audit and consolidate existing design tokens | Partial | `tokens.css` is the single source, but screens also contain 310 inline styles |
| Preserve the existing brand identity where it is already stronger than the suggested palette | Implemented | No change proposed |
| Centralize typography, colors, spacing, shadows and component states | Partial | Colours, type and spacing are central; inline styles bypass them in places |
| Standardize cards, buttons, inputs, dialogs and dropdowns | Implemented | Shared components and classes in `ui/components.tsx` and `styles.css` |
| Standardize icon sizes and stroke weights | Partial | Eight icon sizes are in use, mostly 14, 16, 18 and 20 |
| Use consistent currency formatting throughout the application | Implemented | `formatMoney` everywhere |
| Support visually consistent light and dark themes | Implemented | Both follow the device setting |
| Design loading, empty, success, warning and error states | Partial | Empty, success and error states exist. Loading is plain text |
| Use motion only when it provides meaningful interaction feedback | Implemented | Short transitions on sheets and toasts |
| Respect reduced-motion preferences | Implemented | Turned off when the device asks for it |
| Verify color contrast before adopting the suggested palette | Implemented | [Checked](USABILITY_AUDIT.md#suggested-palette): keep the current colours. The suggested amber and red fail in places |

### TALLY-007: Dashboard Redesign

| Requirement | Status | Evidence or gap |
|---|---|---|
| Avoid displaying too many equally prominent cards | Partial | One main figure, then six cards of similar weight |
| Prioritize useful financial information over decorative charts | Implemented | Charts are paired with figures and links |
| Make primary actions accessible with minimal interaction | Implemented | One-tap repeats and an Add button. Receipt scanning and import are deeper |
| Provide meaningful dashboard empty states | Implemented | Each card says what to add |
| Allow users to customize secondary dashboard sections | Missing | The order and choice of cards are fixed |
| Provide clear navigation from summaries to underlying transactions | Partial | Cards open the right tab, but not always the exact entries |
| Avoid misleading percentages and unexplained financial scores | Partial | No scores. "At this pace" misleads early in the month after a large bill |
| Ensure all charts have appropriate labels and accessible alternatives | Partial | Labels and tables exist. Progress bars have no accessible name |

### TALLY-008: Landing Page and Product Communication

| Requirement | Status | Evidence or gap |
|---|---|---|
| Clearly communicate the product value within the first screen | Implemented | "Know what's safe to spend today." |
| Make safe-to-spend the primary product message | Implemented | The headline and the demo |
| Use realistic and internally consistent demonstration data | Implemented | Fictional sample data with a ₹30,000 budget |
| Verify that demo values are populated correctly after hydration | Partial | Filled in correctly, but shows ₹0 until the script runs |
| Provide a primary call to action for starting without an account | Partial | "Open Tally" leads to the choice; the button doesn't mention starting without an account |
| Provide a secondary call to action for exploring the product demo | Missing | The demo is on the page but has no button |
| Explain the three primary product benefits before listing advanced features | Partial | Three ways to log come first, rather than three benefits |
| Include a simple How It Works section | Missing | No such section |
| Clearly explain offline functionality | Implemented | In the first screen and "Your data, your choice" |
| Clearly explain local storage and optional cloud synchronization | Partial | Clear, except for the jsDelivr mistake |
| Include a product FAQ section | Missing | No FAQ |
| Provide accessible links to privacy, terms, support and feedback | Partial | Privacy only. Feedback is inside the app; there are no terms |
| Include genuine testimonials only when available | Not applicable | There are none, and none should be invented |
| Add optimized social sharing metadata | Partial | The picture address is relative, so some apps won't show it |
| Add a valid sitemap and robots configuration | Missing | Both addresses return 404 |
| Ensure private application routes are not unnecessarily indexed | Implemented | `/app` is marked `noindex` |
| Review product name, domain and brand identity without automatically renaming the application | Missing | A product decision; listed in the plan |

### TALLY-009: Onboarding and First-Time User Experience

| Requirement | Status | Evidence or gap |
|---|---|---|
| Allow users to skip optional configuration | Implemented | "Skip for now" skips the budget |
| Do not require an account for supported guest workflows | Implemented | "Use without an account" |
| Provide an optional sample-data demo mode | Missing | No demo mode in the app |
| Clearly distinguish sample data from real user data | Missing | Depends on demo mode |
| Allow users to leave demo mode without losing real records | Missing | Depends on demo mode |
| Use progressive disclosure for advanced functionality | Implemented | Two short steps; everything else comes later |
| Avoid overwhelming users with feature walkthroughs | Implemented | There are no tours |
| Provide contextual help where users need it | Partial | Hints under fields. Safe to spend isn't explained |
| Remember onboarding progress when the application is closed | Partial | The language is remembered; the step and typed amounts are not |
| Explain backup risks for guest users | Partial | Shown in Settings and a later Home reminder, not during setup |
| Support a simple path from guest usage to authenticated synchronization | Implemented | Signing in later uploads what's on the device |

### TALLY-010: Smart Expense Entry

| Requirement | Status | Evidence or gap |
|---|---|---|
| Audit existing natural-language parsing capabilities | Implemented | [Audit: Smart add](CODEBASE_AUDIT.md#smart-add) |
| Support Indian numeric abbreviations such as k, lakh and lac | Partial | "k" works. "lakh", "lac" and "L" are misread: "1.2 lakh" becomes ₹1.20 |
| Support relative dates such as yesterday and last Friday | Partial | "Yesterday" works; "last Friday" is ignored |
| Support income and expense identification | Missing | Everything becomes an expense |
| Support merchant and category extraction | Implemented | Both are found |
| Support payment method identification | Implemented | Found from words such as gpay and card |
| Support cash, UPI, debit card and credit card | Partial | "Debit card" is recorded as "Credit card" |
| Support decimal amounts | Implemented | 12.5k and 19.99 work |
| Provide parsing confidence indicators where meaningful | Missing | None shown |
| Allow users to review and correct extracted fields | Partial | The preview shows the result; only the original text can be changed |
| Ask for confirmation when amount or transaction type is ambiguous | Missing | Ambiguous text is saved without asking |
| Learn merchant categorization preferences from user corrections | Partial | "Always put … in …" creates a rule. Nothing is learned without it |
| Provide recent transaction suggestions | Partial | Pinned repeats; no suggestions while typing |
| Support fast repeat transactions | Implemented | One-tap repeats |
| Keep deterministic parsing available offline | Implemented | The parser runs on the device |
| Avoid silently creating incorrect financial records | Partial | The wrong amount can be saved, though it is visible first and can be undone |

### TALLY-011: Receipt Scanning and Bank Statement Import

| Requirement | Status | Evidence or gap |
|---|---|---|
| Review existing OCR and bank statement parsers | Implemented | [Features](#features) below |
| Provide a preview before saving imported transactions | Implemented | Statements show every row first; receipts fill in Smart add |
| Highlight fields with low extraction confidence | Partial | Likely duplicates and transfers are marked. Receipts show no confidence |
| Allow editing of merchant, amount, date and category | Partial | Only the category can be changed before importing. Receipt text can be edited |
| Support appropriate CSV and PDF statement formats based on existing capabilities | Implemented | PDF, Excel, CSV and OpenDocument, with column matching |
| Validate uploaded file type, size and structure | Partial | Type and structure are checked; size is not |
| Handle password-protected statements safely where supported | Implemented | Asked for in Tally for PDFs. Excel files need the password removed first |
| Do not retain statement passwords | Implemented | Kept in memory while the sheet is open, never saved |
| Detect duplicate transactions across imports, receipts and manual entries | Partial | Covers earlier imports and entries logged by hand. Receipts are not compared |
| Use transaction fingerprints and source identifiers where available | Implemented | Each statement row gets a stable ID |
| Support user-reviewed fuzzy duplicate matching | Implemented | Marked "Looks like one you already logged" and left unticked |
| Allow users to select transactions before importing | Implemented | Tick boxes, with "Tick all" |
| Provide import progress and error reporting | Partial | Shows "Reading…" and errors, without progress |
| Provide an import summary with accepted, skipped and rejected records | Partial | Shows what was added and what was skipped before, but not rows it couldn't read |
| Support safe undo or rollback of an import batch | Partial | Undo appears right after importing, not later |
| Keep receipt and statement processing local where technically feasible | Implemented | Both run on the device |

### TALLY-012: Budget Management

| Requirement | Status | Evidence or gap |
|---|---|---|
| Support monthly budgets | Implemented | One overall budget |
| Support weekly budgets | Partial | For categories only |
| Support custom salary-date budget cycles | Implemented | Month start day, 1 to 28 |
| Support category-specific spending limits | Implemented | Weekly, monthly or yearly |
| Support optional budget rollover | Missing | Not available |
| Support flexible category allocations | Partial | Limits are free-form. Nothing compares their total with the overall budget |
| Allow category budget adjustments without altering historical records | Partial | Expenses never change, but past months are compared with today's budget, so old results shift |
| Provide budget-versus-actual comparison | Implemented | In Plan and Reports |
| Provide configurable spending thresholds | Partial | Alerts are fixed at 80% and 100% |
| Display projected end-of-cycle spending | Partial | Shown as a straight line |
| Support irregular income budgeting | Partial | Income can be logged at any time, but the budget doesn't follow it |
| Explain all forecasting assumptions | Partial | Labelled "At this pace" with no explanation |
| Provide a clear distinction between planned and actual spending | Partial | Expected income is labelled; upcoming bills are not set against actual spending |

### TALLY-013: Indian Financial Workflows

| Requirement | Status | Evidence or gap |
|---|---|---|
| Use Indian currency formatting such as ₹1,25,000 | Implemented | ₹1,25,000 |
| Support UPI transaction categorization | Implemented | UPI words and app names are recognised |
| Support cash wallets and multiple bank accounts | Implemented | Any number of accounts |
| Support salary-date budgeting | Implemented | Month start day |
| Support credit card statement and payment cycles | Implemented | Statement and due days, with dues and payments |
| Support EMI tracking | Implemented | In Plan |
| Support recurring SIP contribution tracking without counting transfers as ordinary spending | Implemented | Recorded as money moved, not spent |
| Support annual insurance premium planning | Partial | A yearly bill, with no monthly amount set aside |
| Support sinking funds for irregular expenses | Missing | Not available |
| Support family-related financial categories | Partial | Custom categories, none built in |
| Support group expense settlement workflows | Implemented | Groups, settling up and UPI links |
| Support common Indian merchant categorization | Implemented | Common merchants are built in |
| Design localization architecture for future regional-language support | Implemented | English plus three languages; only part of the app is translated |
| Do not assume that access to banking or UPI transaction APIs is available | Implemented | Nothing assumes bank access |

### TALLY-014: Responsive Design and Mobile Experience

| Requirement | Status | Evidence or gap |
|---|---|---|
| Adopt a mobile-first responsive layout | Implemented | Mobile first |
| Test the application across common viewport widths | Implemented | Eight widths, all tabs |
| Prevent horizontal overflow | Implemented | None found |
| Support iOS and Android mobile browsers | Partial | Built for both; tested only in desktop Chromium |
| Support PWA standalone display mode | Implemented | Installable and runs standalone |
| Respect safe-area insets | Implemented | Used in the layout |
| Handle virtual keyboard interactions correctly | Partial | Nothing found on reading; not tested on a phone |
| Keep primary actions accessible with one-handed usage | Implemented | Add is in the bottom bar |
| Use touch targets of at least 44 by 44 CSS pixels where practical | Partial | A few controls per screen are under 44 px; none under 24 px |
| Use a mobile bottom navigation if appropriate for the existing information architecture | Implemented | Bottom bar with Add in the middle |
| Use a consistent sidebar or navigation rail on desktop | Implemented | Sidebar |
| Ensure charts resize without losing important information | Implemented | Charts measure their space |
| Ensure transaction tables adapt into readable mobile layouts | Implemented | Lists instead of tables |
| Support tablet layouts without excessive empty space | Implemented | Checked at 768 and 1024 px |
| Verify landscape orientation behavior | Partial | The layout fits, but the installed app is locked to portrait |

### TALLY-015: Accessibility and Inclusive Design

| Requirement | Status | Evidence or gap |
|---|---|---|
| Use semantic HTML elements | Implemented | One main heading per screen, real buttons and lists |
| Provide accessible names for icon-only buttons | Implemented | Automated check passed |
| Provide associated labels for all form inputs | Implemented | Automated check passed |
| Support keyboard-only navigation | Partial | Enter does nothing on one-tap repeats. Space doesn't open an expense |
| Provide visible keyboard focus indicators | Implemented | An outline shows on whatever has keyboard focus |
| Implement appropriate dialog focus management | Partial | Focus moves into a sheet, but Tab can leave it |
| Ensure screen reader compatibility | Partial | Not tested with a screen reader. Nine names fail the automated check |
| Ensure financial charts have accessible text or table alternatives | Implemented | Every chart has a table or a text label |
| Do not communicate financial status using color alone | Implemented | Always paired with words |
| Validate text and component contrast | Implemented | No failures on any tab, light or dark |
| Support browser text resizing | Missing | Text is in fixed pixels and ignores the browser's text size |
| Respect reduced-motion settings | Implemented | Animations turn off |
| Provide understandable validation messages | Partial | Errors are in plain words; some fields only disable the button |
| Use clear financial terminology with optional explanations | Partial | Few terms are explained |
| Support users with limited financial and technical literacy | Partial | Plain language, but safe to spend, net worth and "left over" need explanations |
| Run automated accessibility checks and document manual verification | Partial | The automated check is recorded; the manual one is planned |

### TALLY-016: Application Performance and PWA

| Requirement | Status | Evidence or gap |
|---|---|---|
| Measure existing performance before optimization | Implemented | [Audit: performance](CODEBASE_AUDIT.md#performance) |
| Implement appropriate route-level code splitting | Partial | The landing page is separate. All six tabs load together |
| Lazy-load advanced charts and heavy OCR dependencies | Partial | Receipt, PDF and Excel readers load when used. Charts are in the main file |
| Optimize initial JavaScript bundle size | Partial | 217 KB compressed; splitting the tabs would reduce it |
| Avoid unnecessary component re-renders | Partial | Fine up to 10,000 expenses; slow at 50,000 |
| Optimize IndexedDB queries and indexes | Missing | Everything is read into memory at the start |
| Avoid loading entire transaction histories unnecessarily | Missing | As above |
| Implement pagination or virtualization for large transaction lists | Missing | Activity draws every entry of the month |
| Optimize fonts and images | Partial | Tally serves its own fonts. `/` shifts while loading; the cause hasn't been traced |
| Review service worker caching strategies | Implemented | Reviewed; one gap, below |
| Handle service worker version updates safely | Implemented | Waits for "Reload" |
| Provide clear offline fallback behavior | Partial | An offline payment link opens the app instead |
| Verify application manifest and installability | Implemented | Present, with an old colour and a portrait lock |
| Avoid caching sensitive authenticated responses inappropriately | Implemented | Only Tally's own files are stored |
| Test performance with large financial datasets | Implemented | Up to 50,000 expenses |
| Document measured performance before and after optimization | Partial | The "before" is recorded |

### TALLY-017: Financial Intelligence and Insights

| Requirement | Status | Evidence or gap |
|---|---|---|
| Detect meaningful spending increases | Implemented | Category rises and falls |
| Compare spending across equivalent time periods | Implemented | The same days of last month |
| Identify unusually large transactions | Missing | Not available |
| Identify likely recurring subscriptions | Implemented | Found in spending, with a suggestion |
| Detect subscription price increases | Implemented | Shown on bills |
| Forecast potential budget overruns | Partial | Overall only, as a straight line |
| Identify categories consuming disproportionate budget | Partial | Reports show shares; nothing points them out |
| Provide weekly and monthly financial summaries | Partial | Monthly recap only |
| Provide contextual savings opportunities | Partial | Shows savings from cancelled subscriptions |
| Explain the evidence behind each insight | Partial | Some insights show their comparison |
| Allow users to dismiss irrelevant insights | Partial | Suggested bills and the recap can be dismissed; insights can't |
| Avoid repetitive or excessive notifications | Implemented | There are no notifications |
| Avoid judgmental language | Implemented | The wording is neutral |
| Avoid presenting financial forecasts as guarantees | Partial | "On pace to" reads as certain |
| Suppress insights when there is insufficient historical data | Partial | Some need earlier months. The projection appears from the first days |

### TALLY-018: Savings Goals and Financial Planning

| Requirement | Status | Evidence or gap |
|---|---|---|
| Support target amount and target date | Implemented | With an optional date |
| Display savings progress | Implemented | In Plan |
| Calculate required periodic contribution | Missing | Not available |
| Support manual and recurring contributions | Partial | By hand only |
| Allow users to pause and modify goals | Partial | Can be edited, not paused |
| Support emergency funds | Partial | As an ordinary goal |
| Support sinking funds | Missing | Not available |
| Provide goal feasibility estimates | Missing | Not available |
| Account for reserved savings in spending guidance without double-counting | Missing | Goals aren't linked to spending |
| Avoid treating transfers into savings as ordinary consumption expenses | Implemented | Adding to a goal isn't spending. It isn't linked to an account either |

### TALLY-019: Notifications and User Retention

| Requirement | Status | Evidence or gap |
|---|---|---|
| Provide optional spending reminders | Missing | No notifications |
| Provide upcoming bill reminders | Missing | Home lists what's due in 14 days |
| Provide budget threshold notifications | Partial | A message in the app at 80% and 100% |
| Provide optional weekly financial summaries | Missing | Not available |
| Support notification preferences by category | Missing | Nothing to set yet |
| Support quiet hours | Missing | Nothing to set yet |
| Avoid requesting notification permissions immediately on first visit | Implemented | Never asked for |
| Request permissions at relevant moments | Not applicable | Until notifications exist |
| Prevent duplicate notifications | Not applicable | Until notifications exist |
| Avoid exposing sensitive financial details on lock screens by default | Not applicable | Until notifications exist |
| Respect browser and operating system notification limitations | Not applicable | Until notifications exist |
| Avoid manipulative engagement patterns | Implemented | None used |

### TALLY-020: Reports and Data Visualization

| Requirement | Status | Evidence or gap |
|---|---|---|
| Provide daily, weekly, monthly and custom-date reports | Implemented | This week or month, longer periods, and any dates. For one day, pick custom dates |
| Provide income-versus-expense analysis | Implemented | Cash flow |
| Provide category spending breakdown | Implemented | With the bills behind each category |
| Provide historical budget comparisons | Partial | This month only |
| Provide cash-flow visualization | Implemented | Cash flow chart |
| Provide merchant spending analysis | Implemented | Grouped by place |
| Allow filtering by account, category, payment method and date | Implemented | Category, account, tag and dates |
| Ensure chart totals match underlying transaction totals | Implemented | The same filtered records feed both; covered by tests |
| Provide drill-down interactions where useful | Implemented | Open a group to see its entries |
| Provide accessible alternatives for visual charts | Implemented | Tables and labels |
| Support appropriate CSV and JSON exports | Implemented | CSV, Excel and JSON. Formulas in CSV need neutralising |
| Provide printable reports where valuable | Missing | No print layout |
| Avoid charts that do not communicate actionable information | Implemented | Each chart has a figure to act on |

### TALLY-021: User Settings and Data Portability

| Requirement | Status | Evidence or gap |
|---|---|---|
| Organize settings into meaningful categories | Partial | Grouped, but on one long sheet |
| Provide currency and locale preferences | Implemented | Language and currency symbol |
| Provide configurable budget cycle preferences | Implemented | Month start day |
| Provide category management | Implemented | Add, rename, recolour, hide and delete |
| Provide notification preferences | Missing | No notifications to set |
| Provide privacy and analytics controls | Implemented | In Settings |
| Provide theme preferences | Missing | Follows the device only |
| Provide synchronization status and configuration | Implemented | In Settings and the profile menu |
| Provide financial data export | Implemented | JSON, CSV and Excel |
| Provide backup and restore | Implemented | Can be swapped back |
| Validate backup schema versions | Implemented | Newer versions are refused |
| Preview restored data before applying destructive changes | Implemented | Asks first, showing what the file holds |
| Explain local data loss risks | Implemented | In Settings |
| Provide account deletion with explicit confirmation | Implemented | Asks first |
| Provide a safe mechanism to clear demonstration data | Not applicable | Until demo mode exists |
| Provide clear success and failure feedback for settings operations | Implemented | Messages after each action |

### TALLY-022: Error Handling and Application Reliability

| Requirement | Status | Evidence or gap |
|---|---|---|
| Implement appropriate application-level error boundaries | Partial | One for the whole app, with a backup button |
| Handle network failures gracefully | Implemented | Tally keeps working offline |
| Handle database operation failures | Partial | A message appears, but the unsaved entry stays until reload |
| Handle storage quota exhaustion | Partial | The same message, with no advice |
| Handle unsupported browser capabilities | Missing | With storage blocked, Tally stays on "Loading…" |
| Handle invalid imports and corrupted backups | Implemented | Checked before anything changes |
| Avoid blank screens on recoverable errors | Partial | Crashes show a screen; blocked storage doesn't |
| Provide actionable error messages | Partial | Most say what to do; "Couldn't save" doesn't |
| Preserve unsaved user input when possible | Missing | Closing a form loses what was typed |
| Provide retry mechanisms for recoverable operations | Partial | For sync; not for failed saves |
| Implement privacy-conscious error reporting | Partial | Anonymous, but includes the raw error text |
| Ensure errors never reveal sensitive implementation details or financial records | Partial | The crash screen shows the raw error |

### TALLY-023: Privacy-Conscious Product Analytics

| Event | Status | Evidence or gap |
|---|---|---|
| `landing_page_viewed` | Missing | The landing page sends nothing |
| `application_opened` | Implemented | `app_open` |
| `onboarding_started` | Missing | Not recorded |
| `onboarding_completed` | Missing | Not recorded |
| `first_expense_created` | Partial | `expense_added` doesn't mark the first one |
| `budget_configured` | Missing | Not recorded |
| `smart_add_used` | Partial | `expense_added` records that Smart add was used |
| `smart_add_corrected` | Missing | Not recorded |
| `import_started` | Missing | Not recorded |
| `import_completed` | Implemented | `import_done`, with a rounded count |
| `import_failed` | Missing | Not recorded |
| `sync_completed` | Missing | Not recorded |
| `sync_failed` | Missing | Not recorded |
| `insight_viewed` | Missing | Not recorded |
| `backup_completed` | Missing | Not recorded |
| `pwa_installed` | Partial | `app_open` says whether Tally is installed |
| `feedback_submitted` | Implemented | `feedback_sent`, with no text in the event |

| Rule | Status | Evidence or gap |
|---|---|---|
| Do not collect transaction amounts | Implemented | Never sent |
| Do not collect merchant names | Implemented | Never sent |
| Do not collect bank statement contents | Implemented | Never sent |
| Do not collect receipt images | Implemented | Never sent |
| Do not collect natural-language expense input | Implemented | Never sent |
| Do not use intrusive device fingerprinting | Implemented | A random ID, not a fingerprint |
| Respect user consent and opt-out preferences | Implemented | Off switch and Global Privacy Control |
| Document collected events and properties | Implemented | Listed on the privacy page |

### TALLY-024: Automated Testing and Quality Assurance

| Requirement | Status | Evidence or gap |
|---|---|---|
| Use the existing testing framework where practical | Implemented | Vitest |
| Add unit tests for all core financial calculations | Partial | 97.3% of lines in `src/core`, against a target of 95%. Branches are at 81.7% |
| Add parser regression tests | Partial | Some exist; the failing cases here aren't covered |
| Add database integration tests | Partial | The database file is 35% covered |
| Add synchronization integration tests | Partial | Merge rules are tested; uploading and signing out aren't |
| Add authentication and authorization tests | Partial | Policies are checked by reading the SQL |
| Add end-to-end tests for primary user journeys | Missing | None in the repository |
| Add accessibility regression tests | Missing | None in the repository |
| Add responsive-layout tests | Missing | None in the repository |
| Add backup and restoration tests | Implemented | Both directions and bad files |
| Add recurring transaction generation tests | Partial | Adding once is tested; missed periods aren't |
| Add import validation and duplicate detection tests | Implemented | In `statement.test.ts` |
| Run tests in CI | Implemented | On every push |
| Prevent production deployments when critical tests fail | Missing | Vercel deploys even when tests fail |

### TALLY-025: Developer Experience and Architecture Documentation

| Requirement | Status | Evidence or gap |
|---|---|---|
| Create or improve the project README | Implemented | Rewritten in this work |
| Document local development setup | Implemented | [Setup and deploy](setup-and-deploy.md) |
| Provide a sanitized environment variable example | Missing | No `.env.example` |
| Document technology choices and architectural trade-offs | Partial | Spread across pages, with no decision records |
| Document application architecture using Mermaid diagrams | Implemented | [Architecture](architecture.md) |
| Document database entities and relationships | Implemented | [Architecture](architecture.md) |
| Document offline synchronization flows | Implemented | [Architecture](architecture.md) |
| Document financial calculation formulas | Implemented | [Architecture](architecture.md). Needs updating with Phase 1 |
| Document authentication and authorization design | Partial | Covered briefly |
| Document security threat model | Partial | SECURITY.md lists rules and gaps, not a full threat model |
| Document testing strategy | Partial | Commands only |
| Document build and deployment processes | Implemented | [Setup and deploy](setup-and-deploy.md) |
| Document migration and rollback procedures | Partial | Written but not rehearsed |
| Document known limitations | Partial | In SECURITY.md and this audit |
| Create architecture decision records for significant decisions | Missing | None |
| Ensure another developer can set up the project without private credentials | Implemented | Works without accounts or keys |

### TALLY-026: Audience-Based Usability Evaluation

| Requirement | Status | Evidence or gap |
|---|---|---|
| Evaluate the application using realistic audience-specific scenarios | Implemented | [Nine scenarios](AUDIENCE_TEST_SCENARIOS.md), checked without real people |
| Identify friction points for every audience | Implemented | [Usability audit](USABILITY_AUDIT.md) |
| Document feature discoverability issues | Implemented | [Usability audit](USABILITY_AUDIT.md#hard-to-find) |
| Document confusing financial terminology | Implemented | [Usability audit](USABILITY_AUDIT.md#confusing-terms) |
| Measure or estimate interaction counts for common tasks | Implemented | [Usability audit](USABILITY_AUDIT.md#steps-for-common-tasks) |
| Verify that basic and advanced functionality can coexist without overwhelming users | Partial | Checked on paper; needs real users |
| Distinguish automated scenario evaluation from real human usability testing | Implemented | Labelled in both documents |
