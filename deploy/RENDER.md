# Render free demo

This configuration runs both the frontend and API in one free Node web service.
SQLite data (orders, accounts, employee imports, and menu changes) disappears
when the service restarts, redeploys, or spins down. Free services sleep after
15 minutes without incoming traffic and take about a minute to wake up.
Use disposable test data. This setup does not migrate your local database.

## Dashboard setup

1. Push the version of the app you want to deploy to GitHub. The local deployment
   files must also be committed and pushed if using the Blueprint below.
2. At Render, select **New → Web Service**, connect GitHub, and choose
   `masyyhh/iruveli-bar` and the branch containing your app.
3. Set **Language/Runtime** to Node, leave **Root Directory** blank, and choose
   the **Free** instance type.
4. Set **Build Command** to `npm ci --include=dev && npm run build`.
   Explicitly including development dependencies makes Vite available even
   when `NODE_ENV=production` is set.
5. Set **Start Command** to `npm start` and **Health Check Path** to `/api/config`.
6. Add the variables below, replace the password and Telegram placeholders, and deploy.

```dotenv
NODE_VERSION=24
NODE_ENV=production
HOST=0.0.0.0
TRUST_LOOPBACK_PROXY=false
DB_PATH=/tmp/staffbar.sqlite
SEED_DEMO=false
CURRENCY=USD
ADMIN_USERNAME=admin
ADMIN_NAME=Administrator
ADMIN_PASSWORD=REPLACE_WITH_A_UNIQUE_PASSWORD
APP_URL=https://YOUR-SERVICE.onrender.com
TELEGRAM_MODE=live
TELEGRAM_BOT_TOKEN=REPLACE_WITH_YOUR_BOT_TOKEN
TELEGRAM_STAFF_CHATS={"2001":"123456789"}
TELEGRAM_CHEF_CHAT=987654321
```

Use a unique password of 12–128 characters, stored privately in Render's
environment settings. You can generate one locally with `openssl rand -hex 24`.
Do not commit it. Render supplies `PORT`; leave it unset. No `DATABASE_URL`
or frontend API URL is needed for this configuration.
Do not use the DigitalOcean environment file: Render requires `HOST=0.0.0.0`,
and this app's loopback proxy setting requires a different bind address.

Alternatively, after pushing `render.yaml`, select **New → Blueprint**,
connect the repository, and let Render read the file. It selects the free plan
and prompts for `ADMIN_PASSWORD` and the three Telegram settings during creation. Choose either this route or
the manual Web Service route to avoid creating two services.

## Verify the deployment

Open `https://YOUR-SERVICE.onrender.com/api/config`: expect `demo: false`
and `telegramMode: "live"`. Open the main URL, choose **Team sign in**, select
Administrator, and use `admin` with your configured password. Create counter
accounts and test employees through the administrator screens; production mode
does not seed the local demo accounts.

## Telegram live demo

Use a bot created through @BotFather. Each consenting tester must open the bot
and send `/start`. The counter recipient must also start the bot, or add it to
a private counter group and send a command addressed to it.

Set `TELEGRAM_BOT_TOKEN` privately in Render. Replace the example chat IDs above
with verified IDs. `TELEGRAM_STAFF_CHATS` is a JSON object mapping actual employee
numbers to private chat IDs written as strings, for example
`{"2001":"123456789","2002":"234567890"}`. In Render's individual value field,
paste the JSON directly without enclosing single quotes. Each employee needs a
different private chat. `TELEGRAM_CHEF_CHAT` is a separate counter recipient,
either a private chat ID or a negative group ID; it must not match a staff chat.
Live mode requires a valid bot token and the counter chat ID. Use `{}` for
`TELEGRAM_STAFF_CHATS` if testing counter-only alerts. All orders alert the counter,
including orders from employees without a chat mapping. Set `APP_URL` to your real
HTTPS app origin (no placeholder). If omitted, Render supplies its public
`RENDER_EXTERNAL_URL` automatically, including when using the Blueprint.

To discover IDs, follow the private environment-file workflow in the main
README and run `node --env-file=.env.telegram.local server/telegram-chats.js`
locally. Verify chat ownership before entering IDs in Render; do not commit the
token or recipient file.

Create the mapped employee in the app, then place any new order as that employee.
Expect “Order submitted—waiting for counter approval”, a staff confirmation, and
an alert to the counter with name, ER number, items, and an exact-order link.
Alcohol orders are included. Open the link, sign in as counter/admin, and select
**Approve & start preparing**: the employee receives a preparation message.
Select **Mark ready to collect** to send pickup instructions, then **Mark collected**
to complete it. Alternatively reject a new pending order with a reason and verify
that the employee gets the rejection and reason. Rejected orders do not add debt.

The counter dashboard shows newest orders first and separates active orders from
collected/rejected History. It includes optional new-order sound. Only administrators see the Telegram
notifications panel, in the dashboard and Finance reports.
Expand the admin Telegram table to inspect Queued,
Sent, Failed, Preview, or Skipped. Failed live messages have **Retry message**;
this requeues only that message and resets its attempt count, without redoing the
order action. Delivery may duplicate after an uncertain network failure. Sent
means accepted by Telegram, without a read receipt.

If `APP_URL` is missing outside Render in production live mode, startup fails.
Wrong chat IDs, blocked bots, and invalid tokens show a concise failure hint in
the notifications table. Verify chat ownership and that each recipient started
the same bot before retrying.

The worker sends queued notifications while the web service is awake. It does
not run while Render sleeps, and pending notifications disappear with a database
reset. Telegram settings in Render survive that reset, but employee accounts
must be recreated. This free setup does not provide always-on notifications.

The environment password bootstraps a fresh database only. Change an existing
administrator's password through **My account**. A free-tier database reset
recreates the administrator using the environment value. Sessions are also
cleared on restart. The current login limiter uses the proxy connection IP on
this setup, so unsuccessful sign-ins can share a limit across users.

References: [Render free limits](https://render.com/docs/free),
[web service settings](https://render.com/docs/web-services), and
[Blueprint configuration](https://render.com/docs/blueprint-spec).

## Database choice

The app still uses SQLite at your request. `DATABASE_URL` alone has no effect in
this version. See [Neon setup for the later migration](NEON.md) for provider setup,
the future environment variable, and the application work required before using it.
