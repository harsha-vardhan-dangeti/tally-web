# Tally: expense tracker website

Log a spend in 3 seconds and always know **what's safe to spend today**. Tally is a mobile-first web app, so you can add it to your phone's Home Screen, and it works on a computer too.

**Live:** <https://tally-web-kappa.vercel.app> · **Demo:** <https://tally-web-kappa.vercel.app/demo>

## What it does

- **Expenses and income:** a quick keypad, plain sentences (`lunch 350 at chutneys, split with arjun`), receipt photos, bank statements and iPhone Shortcuts.
- **Budgets:** safe to spend today, with budgets for each category.
- **Accounts and cards:** live balances, transfers, net worth, card bills with their due dates, and Pay bill or Pay early.
- **Plan:** bills, subscriptions and what cancelling them saves, regular income, loans, EMIs and goals.
- **People and groups:** who owes whom, and Splitwise-style groups.
- **Activity and Reports:** everything by month, and spending for any period.

## Why it's different

- **An account is optional.** Without one, your data stays in the browser. Sign in with Google to sync your phone and laptop.
- **It works offline** after the first load, and updates without touching your data.
- **It's private.** There are no ads or third-party trackers. Anonymous usage counts can be turned off in Settings.

## Documentation

| Page | Read it to |
|---|---|
| [User guide](docs/user-guide.md) | Learn what Tally does and how to use each screen |
| [Setup and deploy](docs/setup-and-deploy.md) | Run it, release it, and set up sign-in and the database |
| [Architecture](docs/architecture.md) | Understand the code and data, and change them safely |
| [Security](SECURITY.md) | See the rules every change must keep, and report a problem |

## Quick start

You need Node.js 22.12 or newer.

```bash
npm install
npm run dev       # http://localhost:5173/app
npm test          # unit tests and security rules
npm run build     # type-check, build and security scan
npm run preview   # serve the build at http://localhost:4173
```

Every push to `main` is released by Vercel. See [Setup and deploy](docs/setup-and-deploy.md) first.

**Stack:** React 19, TypeScript, Vite, Supabase and Vercel.
