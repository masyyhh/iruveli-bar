# Staff Bar

A mobile-friendly staff bar ordering app using Vite + React and Node.js + Express. Includes an editable menu, employee authentication, persistent SQLite orders, kitchen tracking, employee CSV imports, and cash/salary-deduction payment tracking.

## Run locally

Requires Node.js 22.13+ (Node 24 LTS recommended) and npm.

```sh
npm install
npm run dev
```

Open http://localhost:5173. The Express API runs on 127.0.0.1:3001. The beverage menu is transcribed from the supplied Raalhu Bar Beverage Menu. Employee details are demonstration content.

- Staff: employee **1001**, phone **+9607001001**.
- Administrator: username **admin**, password **staffbar-demo**.
- Counter: username **counter**, password **staffbar-chef** (local demo only).
- Currency defaults to **USD**. Set `CURRENCY` to change it.

The SQLite database is stored in `.data/staffbar.sqlite`; it is excluded from source control. Back up the database using SQLite backup tooling. Sessions last 12 hours and are invalidated by server restarts.

## Menu

Use **Manage menu** to add drinks, update names/descriptions/categories/prices, and mark items unavailable. Staff order from the minimal, modern beverage menu, with search, category filters and quantity controls. Menu edits persist and old orders retain their item/price snapshots. Images currently accept an Unsplash photo ID. Local image uploads and PDF import are not included.

The supplied menu contains 71 individually selectable drinks in 18 categories. Tea choices printed together are separate items at the same listed price. Prices use integer minor units (3.00 is stored as 300); the menu prices are in USD. Wine prices are per bottle as printed. Descriptions are included where provided by the source.

A one-time transactional migration imports the menu into both new and existing databases. It removes only unchanged demo menu records, preserves custom/edited items, employees and historical order snapshots, and does not overwrite later menu edits on restart.

### Add food

Sign in through **Team sign in** as an administrator, open **Manage menu**, then **Add item**. Enter a name, optional description, USD price, and a food category: **Meals**, **Snacks**, or **Desserts**. Leave **Available to order** checked and save. The item appears in the **Food** tab immediately. **Food** appears first and opens by default. Drinks remain under **Drinks**, and both use the same cart and checkout. The Food tab starts empty; no placeholder dishes or prices are seeded.

## Employee accounts

As an administrator, open **Employees → Add employee** to create one staff account. Enter the name, a unique employee number and a required phone number. The employee uses that number together with their employee number to sign in.

For bulk creation or updates, upload a UTF-8 CSV in **Employees**:

```csv
number,name,phone
2001,Ahmed Ali,+9607771234
2002,Mary Smith,+9607775678
```

Each row requires a phone number with 7–15 digits. Staff should enter the same digits, including the country code if registered. Spaces, dashes, parentheses, and a leading plus sign do not change the comparison. **Employees → Edit phone** updates the registered number. Staff who previously had no phone need an administrator to add one. Imports preserve inactive status and end affected sessions. Import a maximum of 2,000 rows at a time.

## Payments and Telegram

Payments are **tracked**, not processed. Staff choose cash at collection or salary deduction; the bar team marks payment paid after collecting cash or confirming the actual deduction. Selecting salary deduction does not connect to payroll or deduct anything automatically.

Orders follow **Awaiting approval → Preparing → Ready to collect → Collected**.
Counter staff approve a pending order or reject it with a required reason. Approval
starts preparation. Ready orders remain active until collected; rejected orders
are terminal and are excluded from employee balances and salary reconciliation.
Awaiting-approval salary orders are also excluded from payroll reports. Collection
and payment settlement remain separate actions. Existing Received orders migrate
to Awaiting approval without inventing historical approval records.

The counter dashboard shows newest orders first (`#017`, `#016`, `#015`), with
All active, Awaiting approval, Preparing, Ready to collect, and History tabs.
An optional sound signals new arrivals while the dashboard is open. New cards
wait while a dashboard control has focus, so incoming orders do not move the
active control; leave the control or choose Show newest orders to reveal them.
Order history records the actor and time of every new state change. Stale
approval/rejection attempts are blocked and require reviewing the latest state.

Telegram covers **all new orders**, including alcohol and employees without
Telegram. The counter alert includes name, ER number, item quantities, notes,
payment method, and a link to the exact order. Order links preserve the selected
order through sign-in and enforce normal account permissions. Existing orders
are not backfilled.

Connected staff receive submission, approval/preparing, rejection with reason,
and ready-to-collect messages. Employees without a Telegram mapping still order
and track status in My orders, and their counter alert still sends.

- **Preview:** Local development records messages without contacting Telegram.
  Submit any order, approve it, and mark it Ready. Administrators can review Telegram notifications in the Counter dashboard or
  Finance reports. Counter and staff order cards show the status and next action.
- **Live:** Create a dedicated bot with [@BotFather](https://t.me/BotFather).
  Have each consenting recipient open it and send `/start`. A private counter
  group can also be used; add the bot and send a command addressed to it.
- Put the token in a private local environment file, for example
  `.env.telegram.local`, and run
  `node --env-file=.env.telegram.local server/telegram-chats.js` to find chat IDs.
  Use a dedicated bot without a webhook for this discovery step. Verify IDs with
  their owners. Configure `TELEGRAM_STAFF_CHATS` as a JSON object such as
  `{"1001":"123456789"}` (or `{}` for counter-only messaging), and
  `TELEGRAM_CHEF_CHAT` as a distinct counter chat ID. Staff IDs must be strings
  representing separate private chats.
- Set `TELEGRAM_MODE=live`, `TELEGRAM_BOT_TOKEN`, and `APP_URL` to the app's public
  HTTPS origin (for local testing HTTP localhost is allowed). On Render,
  `RENDER_EXTERNAL_URL` supplies the origin automatically unless `APP_URL` is set.
  Build, then start with `node --env-file=.env.telegram.local server/index.js`.
  Keep tokens and recipient settings out of source control. Use a single process.
- Only administrators see the Telegram notifications panel and can retry failed messages.
  Order cards omit the technical delivery details and state-change timeline. Transient failures retry up to five attempts per run. A failed
  live message can be retried without changing the order or recording a payment.
  Retry resets its attempt count. Changed/inactive recipients block retry.
  Telegram acceptance means Sent, without a read receipt. An uncertain network
  failure may result in duplicate delivery on retry. Preview sends no messages.
- Status changes and their notification jobs commit together in SQLite. The queue
  survives a normal restart when the database is preserved; it is lost with other
  data on a Render free-tier filesystem reset. SQLite is retained for now;
  [Neon migration preparation](deploy/NEON.md) documents the later database move.

## QR code

Generate the QR using your existing QR website and point it to the final HTTPS base URL of this app, e.g. `https://bar.your-domain.com/`. Staff open the menu without signing in; sign-in is required to place orders or see order history. A dynamic QR/redirect from your QR service can preserve the printed QR when the app URL changes. QR design, marketing and generation remain in your QR product.

## Production

For a disposable free Render demo, follow the [Render setup guide](deploy/RENDER.md)
or deploy the root `render.yaml` as a Blueprint. SQLite data is temporary on Render's free tier.

For a DigitalOcean Droplet, follow the [deployment guide](deploy/README.md).
It includes a systemd service, Nginx configuration, HTTPS setup, and SQLite backup instructions.

```sh
npm run build
NODE_ENV=production ADMIN_PASSWORD='replace-with-a-strong-unique-password' HOST=0.0.0.0 npm start
```

Express serves both the built frontend and API on port 3001 (override `PORT`). Set a unique `ADMIN_PASSWORD` of at least 12 characters, `ADMIN_USERNAME`, `ADMIN_NAME`, a valid currency, and `DB_PATH` on a persistent volume. These admin variables bootstrap the first named administrator only; once created, change its password through My account. Changing the environment password does not reset existing credentials. Use an HTTPS reverse proxy on a Node-capable host. `.env.example` documents the variables; environment files are not auto-loaded, so supply them through your hosting provider or use Node's `--env-file` option.

Production never seeds the demo employee into a new database. If deploying an existing local database, deactivate demo employee 1001 and the demo counter account, and change the demo administrator password first. Existing demo accounts are retained by migrations. Import real employee details before inviting staff. This version uses named administrator and counter accounts and local SQLite: deploy as a single instance, and add persistent shared sessions and a managed database before scaling beyond that. Administrators can update registered employee phones and reset team passwords; resetting credentials ends all sessions for that account. Admin should review salary deduction rules before offering it to employees. Menu availability is informational, not inventory control. Orders are fetched every five seconds; the counter/admin dashboard returns all active orders plus the most recent 200 past orders, and the staff live list the most recent 50. Monthly staff history covers all matching orders.

This Express application needs Node hosting; static Sites hosting alone cannot run its backend. No live production deployment has been made.

## Validation

```sh
npm test
npm run build
```

## Account permissions

- **Staff:** view menu, place orders, see only their own orders, and contact an administrator to change their registered phone.
- **Counter:** view orders, approve/reject pending orders with a reason, move preparation status forward, record cash receipts, view payment history, and change their own password. Counter users cannot manage employees, menus or team accounts; view/export finance reports; settle salary deductions; or reverse payments.
- **Administrator:** manage menu, import and activate/deactivate employees, update employee phone numbers, create named counter/admin accounts, reset passwords, activate/deactivate team accounts, and access finance. Administrators also have counter access. Self-deactivation and deactivating the last active administrator are blocked.

Staff sign in with employee number and registered phone. Those fields do not verify possession of the phone. Team passwords require 12–128 characters and are salted and hashed with scrypt. Deactivation and credential changes immediately end existing sessions. Reactivation does not restore those sessions. No one can assign themselves an elevated role through sign-in.

Use **My account** for team password changes, **Employees** for staff access, and **Team accounts** for counter/admin management. Keep demo credentials limited to local development. Existing employees and orders are preserved by additive database migrations.

## Payment reconciliation

Open **Finance reports** as an administrator:

- **Daily cash:** cash received, reversals, and net receipts by the actual payment/reversal timestamp, using Maldives business days (UTC+05:00), not the order date. Export CSV includes the actor, username, timestamps, order, employee and reason.
- **Monthly salary deductions:** approved, non-rejected salary orders placed in the selected Maldives calendar month, grouped by employee number. Shows gross amount, already settled amount and outstanding amount. CSV exports include currency and month. Reports cover all matching records, independent of the dashboard's history display limit. These reports reflect current settlement status and are not immutable payroll closing snapshots.
- **Payment history:** every actual Paid/Unpaid transition records an append-only event with the actor's name/username, timestamp, amount, method and reversal reason. Repeated attempts to mark an already-paid order paid do not duplicate receipts. Cash reversals affect the reversal day; original receipts remain in their original day. Marking salary orders Paid means finance has confirmed settlement, not that this app has performed a payroll deduction.
- **Corrections:** only an administrator can reverse a payment, and a reason is required. Payment changes and their audit events are saved together in a database transaction.

Allowance handling remains unchanged at the user's request. No automatic allowance credits, carryovers or reductions are applied. Finance must review allowance entitlements before using outstanding amounts in payroll.

Older paid orders with no recorded payment time/collector are not assigned invented audit details. The cash report flags these legacy records for manual reconciliation and excludes them from dated receipts. CSV export escapes formula-like text before it is opened in spreadsheet software.
# iruveli-bar
