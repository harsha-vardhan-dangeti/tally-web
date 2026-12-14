# Threat model

What could go wrong with the data Tally holds, what stops it, and what doesn't. Written on 14 December 2026. The rules every change must keep are in [SECURITY.md](../SECURITY.md).

## What needs protecting

| What | Where it is |
|---|---|
| Expenses, income, balances, loans, and who owes whom | This browser. The account too, when signed in |
| Names of people, the person's own name and UPI ID | Settings, in the same places |
| The sign-in | This browser's local storage |
| Backups and exports | Wherever the person saves them |
| The server's secret key | Vercel only |

Tally never holds bank passwords, card numbers or payment PINs, and can't move money.

## Threats

| Who or what | What they could try | What stops it | What's left |
|---|---|---|---|
| Another Tally user | Read or change someone's records | Row-level security on every table. `scripts/database.test.ts` runs the real migrations and tries it with two accounts | The live project's own settings aren't covered by that test |
| A website the person visits | Run code on Tally's pages, or call its API | Only Tally's own scripts can run. The API checks where a request came from | |
| Someone who sends a link | Add an expense through a Shortcut link (`/app?log=…`) | A message shows what was logged, and the app lock holds links until it's opened. Amounts are limited | A link can still add a false expense. It can't read or change anything |
| Someone who sends a payment link | Pretend to be a friend and collect the money | The page shows the UPI ID and says to check the name in the UPI app | Tally can't prove who made a link |
| A file the person opens | Freeze the app, or put a formula in an export | Size and row limits. Every field in a backup is checked. CSV text that looks like a formula is made plain | |
| Someone holding the unlocked device | Open Tally and read everything | Face ID / Touch ID lock | The lock hides the screen. Developer tools can still read the stored data |
| Someone who finds a backup | Read it | **Back up with a password** encrypts it | Ordinary backups, CSV and Excel files can be read by anyone |
| A browser extension with access to the page | Read everything on screen and in storage | Nothing a website can do | Install only extensions you trust |
| The person who runs Tally | Read synced records in the database | Nothing technical. The privacy page says so | Stays until records are encrypted before upload |
| A mistake in Tally | Send private details in a crash report | Reports carry the kind of error and the place in the code. The server drops anything else | |
| A full or failing disk | Lose an entry without saying so | It's taken off the totals, kept on screen, and included in a backup | It's lost if the page closes before it's saved. The browser asks first |

## Decisions

**The data in the browser isn't encrypted.** Someone with the unlocked device could reach a key stored next to the data, so encryption would protect nothing. A key made from a password would protect it, but the password would be needed every time Tally opens, Shortcuts couldn't log without it, and forgetting it would lose everything for someone with no account. Device encryption, which iPhones have on once a passcode is set, already covers a lost device.

**Backups can have a password.** A file leaves the device and may sit in email or a shared folder, so it's worth protecting on its own. It uses the browser's own encryption: PBKDF2-SHA-256 with 600,000 rounds for the key, and AES-256-GCM for the contents. A forgotten password can't be recovered, and the screen says so.

**Synced records aren't end-to-end encrypted.** It would keep the person who runs Tally from reading them, at the cost of account recovery. Look at this again before Tally is offered to many people.

## When to update this page

When Tally starts storing something new, talks to a new service, accepts a new kind of file or link, or adds a way to share data.
