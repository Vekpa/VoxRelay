# Contributing

Include the Node.js version, operating system, reproduction steps, expected behavior, and observed behavior in bug reports. Use synthetic data. Add a regression test when changing a business rule.

## Local checks

Use Node.js 24 and a disposable PostgreSQL 17 database. Set `DATABASE_URL` in the environment.

```sh
npm ci --ignore-scripts
npm ci --prefix calls-backend --ignore-scripts
npm ci --prefix ws-backend --ignore-scripts
npm ci --prefix dashboard --ignore-scripts
npm run db:generate
npm run db:validate
npm test
node --test whatsapp-group-reader/test/*.test.js
npm run build --prefix dashboard
```

HTTP and voice tests listen on temporary loopback ports. Model-response tests use mocks. Appointment integration checks can write to the database. Use [the demo setup](docs/DEMO.md).

| Directory | Responsibility |
| --- | --- |
| calls-backend | Infobip events, messages, and call termination |
| ws-backend | Voice transport, conversation tools, and call records |
| shared | Availability, bookings, reply policy, and database access |
| dashboard | Next.js interface, roles, and server actions |
| prisma | Schema, migrations, and sample data |
| reminders-worker | One pass of reminder processing |
| whatsapp-group-reader | Optional authorized group reader |

Add a new migration for schema changes. Preserve migrations that have already run.
