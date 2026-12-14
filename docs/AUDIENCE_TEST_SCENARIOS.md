# Audience test scenarios

Nine people from the product requirements, each with a goal, steps to follow and what Tally does today.

**These results come from reading the code and automated checks, not from watching people.** Use the steps as scripts for [testing with real people](USABILITY_AUDIT.md#testing-with-real-people). Checked on 14 December 2026 against commit `fd9ec05`.

| Person | Can they do it today? | Biggest obstacle |
|---|---|---|
| [College student](#college-student) | Yes | "split 3" isn't understood |
| [Salaried professional](#salaried-professional) | Partly | Safe to spend ignores rent and EMIs |
| [Freelancer](#freelancer) | Partly | The budget doesn't follow irregular income |
| [Family user](#family-user) | Partly | No setting aside for yearly costs |
| [Non-technical user](#non-technical-user) | Mostly | The main figure isn't explained |
| [Privacy-conscious user](#privacy-conscious-user) | Partly | Backups aren't encrypted |
| [Accessibility-dependent user](#accessibility-dependent-user) | Partly | Keyboard gaps and fixed text size |
| [Power user](#power-user) | Mostly | Slow beyond about 10,000 expenses |
| [Low-connectivity user](#low-connectivity-user) | **Not safely** | Some offline changes never upload |

## College student

**Goal:** manage ₹8,000 a month, track food and transport, and split costs with friends.

1. Start without an account and set a budget of 8,000.
2. Pin "Auto ₹60" and log it with one tap.
3. Type "dinner 900 split with ravi and priya".
4. Set weekly limits for Food and Transport.
5. Open People and send Ravi a payment request.

**Works:** all five steps. A ₹900 dinner split this way counts as ₹300.
**Problems:** "dinner 900 split 3" isn't split. An uneven split, such as ₹100 between three, loses 1 paisa.

## Salaried professional

**Goal:** manage salary, rent, EMIs, card bills and savings.

1. Set the month to start on the 25th, and add a monthly salary.
2. Add rent due on the 5th and a home loan.
3. Add a credit card with statement and due days, paid automatically.
4. Read safe to spend before and after the rent is due.
5. Add a savings goal.

**Works:** everything can be recorded. Card purchases and card payments aren't counted twice.
**Problems:**
- Safe to spend is too high until the rent is added, then drops to ₹0.
- If Tally isn't opened on the card's due date, the automatic payment isn't recorded.
- If Tally isn't opened for a month, that month's salary, rent and EMI are missing.
- The goal doesn't affect safe to spend.

## Freelancer

**Goal:** manage irregular income and know what can be spent.

1. Skip the budget during setup.
2. Type "received 40k from client".
3. Record income with the Income button.
4. Look for what's safe to spend.

**Works:** income can be recorded at any time, and Reports compares it with spending.
**Problems:** step 2 is saved as spending. Without a fixed budget there is no safe-to-spend figure, and nothing plans from the money actually received.

## Family user

**Goal:** manage groceries, insurance, school fees and repeating bills.

1. Add a custom "School" category.
2. Add school fees and insurance as yearly bills.
3. Set a monthly limit for Groceries.
4. Check next month's large costs.

**Works:** custom categories, yearly bills and category limits.
**Problems:** Home looks only 14 days ahead, so a yearly premium is a surprise. Nothing sets money aside for it. Two people can't share a budget.

## Non-technical user

**Goal:** start without reading anything.

1. Open the website and reach the app.
2. Choose how to start, and enter a budget.
3. Log one expense.
4. Say what the main figure means.

**Works:** setup is two short steps, and empty screens say what to add. Tally's main screens are available in four languages, though some parts stay in English.
**Problems:** the main figure isn't explained. The website has no "How it works". Smart add is hidden behind a long press.

## Privacy-conscious user

**Goal:** use Tally without an account, turn off usage data and keep a safe copy.

1. Choose "Use without an account".
2. Turn off "Share anonymous usage and crash reports".
3. Download a backup.
4. Turn on the screen lock.
5. Use "Delete all data".

**Works:** nothing logged leaves the device, the switch works, and the lock says it doesn't encrypt.
**Problems:** the backup is readable by anyone who opens it. "Delete all data" keeps names, rules and the UPI ID. The privacy page wrongly lists jsDelivr. Usage data is sent until the switch is turned off.

## Accessibility-dependent user

**Goal:** set up Tally and manage expenses with a keyboard or screen reader.

1. Finish setup using only Tab, Enter and Space.
2. Press N, then log an expense.
3. Log a one-tap repeat with Enter.
4. Open an expense, change it and close it.
5. Double the browser's text size.

**Works:** focus is visible, contrast passes, charts have text versions, and N, S and / are shortcuts.
**Problems:** step 3 does nothing. Space doesn't open an expense. Tab can leave an open sheet. Step 5 has no effect. Screen readers weren't tested.

## Power user

**Goal:** import thousands of transactions, set budgets and produce detailed reports.

1. Import a year of statements.
2. Import the same file again.
3. Save rules for common places.
4. Set weekly, monthly and yearly limits.
5. Report on six months by place, for one account, and export it.

**Works:** all five steps. Repeated rows are skipped, and layouts and rules are remembered. Tally stays quick with 10,000 expenses.
**Problems:** rows Tally can't read aren't listed. Undo for an import is offered only right afterwards. With 50,000 expenses, logging takes about 2.6 seconds on a slow device. Print isn't supported.

## Low-connectivity user

**Goal:** log offline and have everything upload later.

1. Sign in, then turn off the connection.
2. Log an expense within an hour.
3. Leave Tally for more than an hour, still offline, and log another.
4. Log one from an iPhone Shortcut.
5. Reconnect, and check another device.

**Works:** Tally opens and saves offline. The expense from step 2 uploads.
**Problems:** the expenses from steps 3 and 4 never upload, though Tally says "Synced". Signing out then deletes them. See [P0-1](CODEBASE_AUDIT.md#p0-1-changes-that-never-upload).
