# Setup and deploy

How to run Tally on your computer, release it, and look after the services it uses.

- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Check a change](#check-a-change)
- [Deploy](#deploy)
- [Roll back](#roll-back)
- [Set up a new copy](#set-up-a-new-copy)
- [Change the database](#change-the-database)
- [Read feedback, usage and crashes](#read-feedback-usage-and-crashes)
- [When something goes wrong](#when-something-goes-wrong)

## Run it locally

You need Node.js 22.12 or newer.

```bash
npm install
npm run dev        # http://localhost:5173/app
```

Without environment variables, Tally runs with sign-in hidden and data kept in the browser. That's enough for most changes.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Every unit test and the security rules |
| `npm run test:browser` | Opens the built app in Chrome and tries sign-in, sync, saving, backups and more. Supabase is imitated, so nothing reaches the real project |
| `npm run coverage` | Unit tests, plus how much of the code they run. Fails if `src/core` falls below 95% |
| `npm run build` | Type-check, run the unit tests, build into `dist/`, then scan the build for secrets and outside scripts |
| `npm run preview` | Serves `dist/` at <http://localhost:4173> with production's security headers |
| `npm run audit:deps` | Looks for known problems in the packages that ship |

`npm run dev` doesn't run the service worker or the API functions. Use `npm run build && npm run preview` to test offline use, updates and the security headers.

## Environment variables

They're set on Vercel. `vercel env pull .env.local` copies them to your computer. `.env*` files are ignored by git: never commit one.

| Variable | Used by | Secret |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | The app | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The app | No |
| `SUPABASE_URL` | `api/` functions | No |
| `SUPABASE_SECRET_KEY` | `api/` functions | **Yes** |

Only names starting with `VITE_` or `NEXT_PUBLIC_` are built into the app, where anyone can read them. Never give a secret one of those prefixes.

The Supabase integration also adds `POSTGRES_*`, `SUPABASE_JWT_SECRET` and others. The app doesn't use them. The migration command below needs `POSTGRES_URL_NON_POOLING`.

## Check a change

```bash
npx tsc --noEmit -p .
npm test
npm run build
npm run test:browser
npm run preview
```

Then try the change in the browser, at phone width and desktop width. GitHub runs the same checks on every push and pull request to `main`, along with a type-check of `api/` and the package audit (`.github/workflows/ci.yml`).

## Deploy

Vercel builds and releases every push to `main`:

```bash
git add <files>
git commit -m "Say what changed"
git push origin main
```

1. `vercel ls` shows the new deployment. Wait for **Ready**.
2. Open <https://tally-web-kappa.vercel.app/app> and try the change.

`npm run build` fails, and nothing is released, if a type is wrong, a unit test fails or the security scan finds a secret. Vercel doesn't run the browser tests or wait for GitHub's checks, so run `npm run test:browser` before you push.

People with Tally open see "A new version of Tally is ready" and a **Reload** button. Their data isn't touched.

To release without GitHub, run `npx vercel --prod` from the project folder.

## Roll back

```bash
vercel ls                        # find the last good deployment
vercel rollback <deployment-url>
```

Then fix or revert the commit on `main`. After a rollback, Vercel stops sending new pushes live until you promote one: use **Promote** in the dashboard, or `vercel promote <deployment-url>`.

> **Check first whether the release raised `DB_VERSION`** in `src/data/db.ts`. A browser that has already upgraded can't open its database with older code. In that case, release a fix instead of rolling back.

## Set up a new copy

1. **Vercel:** import the GitHub repository at <https://vercel.com/new>. The settings come from `vercel.json`.
2. **Supabase:** add it from the project's **Storage** tab. It provides the variables above.
3. **Database:** apply the migrations, as described in the next section.
4. **Google sign-in:** create an OAuth client in Google Cloud with the redirect address `https://<project>.supabase.co/auth/v1/callback`. Add its ID and secret to Supabase under **Authentication → Providers → Google**.
5. **Allowed addresses:** in Supabase, under **Authentication → URL Configuration**, add the site's exact address.
6. **Security header:** in `vercel.json`, change the Supabase address in `connect-src` to the new project. Without this, the browser blocks sync.
7. Go through "Settings outside the code" in [SECURITY.md](../SECURITY.md).

For your own domain, use **Settings → Domains** on Vercel, then add the new address in step 5 as well.

## Change the database

Migrations are the files in `supabase/migrations/`, applied in order. Add a new one; never edit one that has been applied.

```bash
supabase migration new <name>
set -a; source .env.local; set +a
supabase db push --db-url "$POSTGRES_URL_NON_POOLING"
```

This changes the live database, so read the SQL again before you run it. Apply the migration **before** you release code that needs it. Afterwards, run **Advisors → Security** in the Supabase dashboard. The rules every table must follow are in [SECURITY.md](../SECURITY.md).

## Read feedback, usage and crashes

Run these in the Supabase dashboard's SQL editor. Browsers can't read these tables.

```sql
-- Newest feedback
select created_at, mood, message, email from feedback order by created_at desc limit 50;

-- Daily active devices and what they did
select * from usage_daily where day > current_date - 14 order by day desc, devices desc;

-- Crashes by kind and place, last 7 days
select message, split_part(stack, E'\n', 1) as place, count(*), max(created_at) from client_errors
where created_at > now() - interval '7 days' group by 1, 2 order by 3 desc;
```

Usage and crash rows are deleted after about a year. Crash reports hold the kind of error and places in the code, never the error's own words. Each row's `release` is the first 7 characters of the commit that sent it.

## When something goes wrong

| Problem | What to check |
|---|---|
| The build says a secret was found | A secret value reached `dist/`. Find what reads it. Never turn the scan off |
| The build says the service worker would precache a missing file | A page or icon listed in `vite.config.ts` was moved or renamed |
| Sign-in is missing | The two `NEXT_PUBLIC_SUPABASE_*` variables weren't set when it was built |
| Google sign-in returns to the wrong place | The site's address isn't in Supabase's URL Configuration |
| "Sync failed" | The message after it is Supabase's. A new kind of record also needs a migration |
| Works in `npm run dev` but not live | Try `npm run preview`. The security headers usually explain it, and the browser console names what was blocked |
| `/api/collect` returns 503 | `SUPABASE_URL` or `SUPABASE_SECRET_KEY` isn't set on Vercel |
