# Ledger Book — Personal Finance & Expense Tracker

A personal finance app: salary, expenses, savings, category budgets, recurring expenses
and month-to-month reports, in Bangladeshi taka (৳). Sign-in uses Firebase Authentication;
each user's data is stored in MongoDB Atlas through a server API that only ever touches
that user's records.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 — app + API on one port (needs .env.local, see below)
npm test           # unit tests, plus Atlas integration tests once MONGODB_URI is set
npm run build      # type-checks client, server and functions; builds dist/
```

Local testing without any cloud services (Firebase Auth emulator + in-memory store):

```bash
npm run emulators      # terminal 1 — Auth emulator on 127.0.0.1:9099 (demo project)
npm run dev:emulator   # terminal 2 — http://localhost:5180
```

## Features

| Section | What it does |
|---|---|
| **Dashboard** | Remaining balance, monthly salary, total spent, money moved to savings, monthly savings, total accumulated savings, transaction count, budget usage, upcoming and unpaid recurring expenses, and a comparison with the previous month. |
| **Expenses** | Add, edit and delete expenses; history grouped by day; search and filter by category, type (manual or recurring) and payment status. |
| **Savings** | Monthly savings and savings rate, a monthly goal with progress, deposits and withdrawals, and month-by-month history. |
| **Budgets** | A spending limit per category per month, live progress, a warning at 80%, a clear over-budget alert, unbudgeted spending, and copying budgets forward from an earlier month. |
| **Recurring** | Weekly, monthly or yearly schedules with start date, optional end date and next due date. Pause, resume, edit and delete them. Expenses are generated automatically and are either marked paid or awaiting payment. |
| **Reports** | Compare any two months: salary, expenses, savings, transactions, and each category, with differences and percentage changes. Charts for spending trend, income vs expenses, monthly savings and accumulated savings, plus a monthly summary table. **Download CSV** for any month: a monthly summary report and a transaction history. |
| **Settings** | Salary and savings goal history, custom categories, JSON backup and restore, and resetting all data. |

## Financial rules (as implemented)

- **Monthly savings** = salary − total expenses (the "available savings" for the month).
- **Savings rate** = monthly savings ÷ salary × 100. It shows "—" when there is no salary; nothing is ever divided by zero.
- **Accumulated savings** only changes when you record a deposit or a withdrawal. A withdrawal can never take the balance below zero at any point in time, and deleting a deposit that pays for a later withdrawal is blocked.
- **Remaining balance** = salary − expenses − the net amount moved to savings this month. Money moved to savings leaves the balance, so it is never counted twice, and a savings transfer is **never** an expense.
- **Salary and savings goal** apply from the month you set them until a later month sets a new amount. Changing them never rewrites earlier months.
- **Budgets** belong to one month and are measured against that month's actual expenses in that category, both manual and recurring.
- **Percentage change** is measured against the earlier month. When the earlier month is zero, the app shows "New" instead of a percentage.
- Every figure is derived from the stored transactions every time it is shown. Reports are never cached, so they can't go stale.

## Recurring expense automation

There is no background server. The engine (`src/domain/recurring.ts`) runs when the app opens, when the window regains focus, when the date changes while the app is open, and after every change. It is idempotent:

- Each schedule keeps a `nextDueDate` that only moves forward. Every occurrence due on or before today is generated with its **original due date**, so missed months are filled in and land in the right month.
- Each generated expense records `recurringId` + `occurrenceDate` and gets a deterministic id derived from them. The same occurrence can never be created twice: not by re-running the engine, not by two open tabs, and not by moving the due date backwards.
- Deleting a generated expense records the occurrence as skipped, so it is never generated again.
- Monthly schedules keep their day of the month (a schedule on the 31st falls on 28 or 29 February, then 31 March again).
- Pausing stops generation. Resuming continues from the next date on or after today; dates that passed while paused are skipped.
- When you add a schedule, the form shows how many past-due expenses saving will create, with a one-click option to skip them.

## Architecture

```
src/
  lib/        date & money helpers, CSV writer, Firebase client init
  domain/     pure business logic shared by browser and server
    operations.ts   every state change (validated, immutable)
    monthly.ts · savings.ts · budgets.ts · recurring.ts · reports.ts · exports.ts
    merge.ts        duplicate-free merging (import, multi-device conflicts)
  data/       repositories: apiRepository.ts (server API), localStorageRepository.ts (legacy)
              schema.ts validates every payload, in the browser and on the server
  state/      AuthProvider (Firebase Auth), FinanceProvider, CloudContext, router
  features/   one folder per section, plus auth/ (sign-in) and migration/ (local import)
server/       API: auth.ts (token verification), store.ts, mongoPersistence.ts, api.ts
              deps.ts (shared setup) · node.ts (Node adapter) · web.ts (Request/Response adapter)
api/          Vercel serverless functions → server/node.ts
netlify/      Netlify Function (functions/api.ts) → server/web.ts, serving /api/*
```

## Accounts and cloud backend

### What is set up

| Service | Configuration |
|---|---|
| MongoDB Atlas | Project **Ledger Book**, free **M0** cluster `ledger-book` (AWS Mumbai). Database `ledger_book`. Database user `ledger_book_app` with **readWrite on `ledger_book` (and `ledger_book_test` for integration tests) only**. Network access: one IP address (/32), not 0.0.0.0/0. |
| Firebase | Project **Ledger Book** (`ledger-book-e6786`, Spark plan, no Analytics, no Gemini). Web app *Ledger Book Web*. Email/password and Google sign-in enabled. Authorized domains: `localhost`, the two Firebase domains and `my-ledger-book.netlify.app`. |
| Storage | Not enabled: new Storage buckets need the paid Blaze plan. `storage.rules` and `src/services/storage.ts` are ready (see below). |

### Environment variables

`.env.local` (gitignored) holds the real values; `.env.example` lists the names.

| Variable | Where it's used | Secret? |
|---|---|---|
| `MONGODB_URI` | Server only | **Yes**: contains the database password |
| `MONGODB_DB_NAME` | Server only (`ledger_book`) | No |
| `FIREBASE_PROJECT_ID` | Server only: verifies sign-in tokens | No |
| `VITE_FIREBASE_*` | Browser: Firebase web config | No: public by design, protected by Auth settings and authorized domains |

Only `VITE_`-prefixed variables reach the browser bundle. The build was checked to contain no server variables.

**Setting the database password.** Run `npm run set-mongodb-password`. It asks for the `ledger_book_app` password at a hidden prompt, percent-encodes special characters (`@ : / ? # %` …) as MongoDB requires, and tests the login against Atlas. It saves to `MONGODB_URI` in `.env.local` only if Atlas accepts the password. Restart `npm run dev` afterwards, because server variables are read at startup.

**No Firebase Admin private key and no `NEXTAUTH_SECRET`.** The server verifies Firebase ID tokens against Google's published public keys, which needs only the project ID. There is no service-account key to store, rotate or leak. Sessions are Firebase's own: they persist across refreshes and the client refreshes tokens automatically. A service-account key is only needed later for admin-only tasks (such as deleting users from the server); keep it in a server-side variable if so.

### Security model

- **Every API request needs a valid Firebase ID token.** The server checks its RS256 signature against Google's keys, plus the issuer, audience (project ID) and expiry. Unsigned tokens are accepted only by the local Auth emulator in development, and the server refuses to start that way in production.
- **The user ID comes only from the verified token.** No route accepts a user ID; any `userId` in a request body is ignored. Every MongoDB query filters on the owner, and every document's `_id` is `<uid>:<recordId>`.
- **Validation:** payloads pass through the same schema as the app (`normalizeData`). Bodies are capped at 5 MB and 100,000 records per account.
- **Integrity:** saves run in MongoDB transactions with a revision number, so a stale write from another device gets `409` instead of silently overwriting. The client then merges both copies (the newer edit of a record wins) and saves again. A unique index on (user, recurring schedule, due date) prevents duplicate recurring expenses at the database level.
- **Least privilege:** the database user can read and write only the Ledger Book databases. Atlas accepts connections only from listed IP addresses.

### Moving existing browser data into an account

After signing in, if this browser still holds data from before accounts, a banner offers to import it:

1. The local copy is backed up in browser storage first; a JSON download is also offered.
2. The import merges by record ID and by natural key: recurring occurrence, the salary or goal of a month, a budget for a month and category. Re-running it never duplicates anything.
3. The account is then re-read and every local record is confirmed present before the import is marked verified.
4. The local copy is never deleted automatically. **Settings → Data saved in this browser** offers to remove it, but only after a verified import. Only the account that imported the data is ever offered it.

### Testing

- `npm test`: the financial rules; token verification (tampered, expired, wrong project, wrong key); and API tests for authentication, validation, conflicts, duplicate-free import and **user isolation** (another user can't read, overwrite or delete your data).
- `server/mongo.integration.test.ts`: runs against the real Atlas cluster (database `ledger_book_test`, random user IDs, cleaned up afterwards) once `MONGODB_URI` is set. It checks transactions, owner-scoped documents, conflicts, the unique recurring index and imports.
- Emulator mode: the full sign-up, sign-in (email and Google), sign-out and password reset flows plus every feature, with no cloud services involved. The emulator shows its own fake Google account picker. The emulator-only test accounts are listed in `.env.emulator`.

### Deploying (Vercel)

1. Import the repository in Vercel. `vercel.json` builds the app into `dist/` and serves `api/*.ts` as Node functions.
2. In Vercel → Settings → Environment Variables, add `MONGODB_URI`, `MONGODB_DB_NAME`, `FIREBASE_PROJECT_ID` and all `VITE_FIREBASE_*` values. Never set `LEDGER_STORE` or any emulator variable there.
3. **Firebase:** add your Vercel domain under Authentication → Settings → Authorized domains.
4. **Atlas network access:** Vercel functions don't have fixed outbound IPs. The options, most to least secure:
   - Vercel Secure Compute (paid, static IPs): allow only those IPs.
   - Allow `0.0.0.0/0` while relying on the strong, least-privilege database password. Common for serverless apps, but a deliberate trade-off.
   - Host the API somewhere with a static IP.

### Deploying (Netlify)

The live site is **https://my-ledger-book.netlify.app**. `netlify.toml` builds `dist/` and serves every `/api/*` route from `netlify/functions/api.ts`, with the same security headers as Vercel.

1. **Environment variables** (Netlify → Project configuration → Environment variables):
   - `MONGODB_DB_NAME`, `FIREBASE_PROJECT_ID` and all `VITE_FIREBASE_*` values are already set.
   - `MONGODB_URI` is set for the **production** context only. Run `npm run netlify:set-mongodb-uri` to copy it from `.env.local` without printing it; it updates the existing variable rather than creating a duplicate.
   - The Free plan can't store secret variables: they need explicit scopes, which is a paid feature. So it's a normal server-side variable, which still never reaches the browser. On a paid plan, run the helper without `--not-secret` to store it as a secret.
   - Never set `LEDGER_STORE` or any emulator variable there.
2. **Deploy from this folder:** run `npx netlify-cli deploy --build --prod`. The build runs locally, so the `VITE_FIREBASE_*` values come from Netlify's variables, or else from `.env.local`.
   - To deploy on every push instead, connect the GitHub repository under Project configuration → Build & deploy.
3. **Visitor access:** production is public; preview and draft deploys still require a Netlify team login.
4. **Atlas network access:** Netlify Functions have no fixed outbound IPs (static IPs are Enterprise-only). Allowing `0.0.0.0/0` is the same deliberate trade-off as described for Vercel above.
5. **Firebase:** Google sign-in only works on authorized domains. `my-ledger-book.netlify.app` is already authorized; add any new domain (a custom domain, a Vercel URL) under Authentication → Settings → Authorized domains.

### Firebase Storage (later)

Upgrade the Firebase project to Blaze in the console, then create the default bucket. Then deploy the rules with `npm run deploy:storage-rules` (after `npx firebase login`). The rules allow each user to read and write only `users/<uid>/…`: images or PDFs up to 5 MB, everything else denied.

## CSV exports

The Reports page exports any month, current or historical, from the saved data (`src/domain/exports.ts`):

- **Monthly summary** — `LedgerBook_Monthly_Report_<Month>_<Year>.csv`: salary, total expenses, remaining balance, monthly savings and savings rate, savings transferred (deposits and withdrawals), accumulated savings, goal progress, transaction count, manual and recurring totals; a category breakdown with share of expenses, share of salary and budget usage; and the month's recurring expenses.
- **Transaction history** — `LedgerBook_Transactions_<Month>_<Year>.csv`: date, amount, category, description, payment method, type (manual or recurring), payment status and note.

Files are RFC 4180 CSV with CRLF line endings and a UTF-8 byte-order mark, so Excel and Google Sheets show Bangla text and the taka sign correctly. Amounts are plain numbers in BDT, so spreadsheets can total them. Text that starts with `=`, `+`, `-` or `@` gets a leading `'`, so a description can't run as a formula when the file is opened.

## Design

Forest green and deep teal with dark glass. Behind everything is a real misty-forest photograph, tinted toward teal and darkened so it blends in. Cards are translucent dark green glass (18px backdrop blur, hairline borders). Deep teal is the accent. Muted mint marks good financial news, soft rose overspending and apricot near-limit budgets. There is no gold or neon.

- **Background photo:** "Misty evergreen forest on a moody day" by **Joey Zhou** on [Unsplash](https://unsplash.com/photos/N4QPVeTgEJk), used under the [Unsplash License](https://unsplash.com/license). It is stored locally as `src/assets/forest-bg.webp` (2400 × 1600, 195 KB) and graded in CSS (`body::before` / `body::after` in `src/index.css`).
- **Type:** Manrope for headings and figures (bold, tabular numerals), Inter for body text, Noto Sans Bengali for the taka sign. All fonts are bundled, so the app works offline.
- **Contrast:** text stays at least 4.7:1 on the glass cards, even over the brightest part of the photo.
- **Charts:** colours were checked for colour-vision deficiency against the dark forest surface. Teal-cyan spending and moss-green income pass as a pair; mint savings is always the only series in its chart.
- Status is always shown with an icon and a label, never colour alone. The layout is responsive down to 360px, and every destructive action asks for confirmation.
