# Neon PostgreSQL preparation for a later migration

## Current status

React, Express, and SQLite are retained for this implementation. No PostgreSQL
client or adapter has been added. The app reads `DB_PATH`, not `DATABASE_URL`.
Setting a Neon URL now does **not** connect this version to Neon or preserve its
SQLite data on Render free. Do not remove `DB_PATH` until a database migration
release is implemented and tested.

## Prepare Neon

1. Create a project in the [Neon console](https://console.neon.tech/) on the plan
   appropriate for your usage. Use a region near your Render service or future VPS.
2. Create/select the application database and role, then open **Connect**.
3. Copy the **pooled** PostgreSQL connection string for application runtime (the
   hostname includes `-pooler`). Keep the exact SSL/channel-binding parameters
   Neon provides. Store the connection string privately.
4. Keep the direct (unpooled) connection string separately for schema migrations
   and database tooling if required by the future migration process.

## Future Render environment settings

After PostgreSQL support and the schema/data migration are implemented, open
Render → your Web Service → Environment and add the connection string as a secret:

```dotenv
DATABASE_URL=postgresql://APP_USER:APP_PASSWORD@YOUR-ENDPOINT-pooler.REGION.aws.neon.tech/APP_DATABASE?sslmode=require&channel_binding=require
```

This is an example shape; copy your real connection string from Neon. Do not put
it in `render.yaml`, frontend variables, commits, logs, or chat. Keep existing
`NODE_ENV`, `HOST`, administrator, `APP_URL`, and Telegram environment settings.
Use **Save and deploy** to apply variables after the migration-capable build is
ready. Setting a URL is not a substitute for creating and migrating the schema.

## Work required before switching

- Replace synchronous `node:sqlite` queries with an asynchronous PostgreSQL driver,
  retaining React and Express. Port SQLite-specific SQL, migrations, identity
  columns, parameter placeholders, and date/report queries.
- Use a transaction-bound connection for order creation, decisions, payment audit,
  and notification jobs, preserving version checks and duplicate-order protection.
- Back up SQLite consistently, pause writes, import employees, team password
  hashes, menu, orders, payment/state history, and notification state; preserve IDs
  and advance sequences. Prevent historical notifications from being resent.
- Run migration and workflow tests against PostgreSQL; reconcile order totals,
  finance reports, and recipient mappings before routing traffic to the new build.
- If running multiple app/worker instances, implement durable shared sessions and
  transaction-safe notification job claiming. PostgreSQL alone does not replace
  the app's in-memory sessions or make the current worker safe to scale.
- Verify backup/restore and a rollback plan before cutover. Keep a separate test
  database for migration rehearsals.

For the VPS, PostgreSQL may stay on Neon while the same React/Express app runs
behind Nginx; the database connection remains an environment secret. SQLite on a
persistent VPS disk also remains an option for a single-instance deployment.

Neon storage persists separately from Render, but moving the database does not
make Render's free web service always-on. Notification processing still pauses
when the web service sleeps. Review current plan quotas before real staff use.

Sources: [Neon connection pooling](https://neon.com/docs/connect/connection-pooling),
[Neon connection methods](https://neon.com/docs/connect/connect-from-any-app),
[Neon plans](https://neon.com/pricing),
[Render environment settings](https://render.com/docs/configure-environment-variables),
and [Render free limits](https://render.com/docs/free).
