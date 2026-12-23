# Verification

The local development run used Node.js 24.13.0 and PostgreSQL 17.12 on Windows with synthetic data. It applied 35 migrations to a fresh database, seeded an owner and demo client, signed in to the dashboard, and created a confirmed 30-minute appointment. The Next.js production build, TypeScript checks, and CSS check passed. The main test suite had 33 passing tests and the group message suite had 4.

[GitHub Actions](https://github.com/Vekpa/VoxRelay/actions) runs the Compose build, service health checks, and a synthetic appointment check.

Live calls, real message delivery, external model quality, WhatsApp sign-in, and billing remain unverified. For production, also validate restaurant reservations, contract rendering, concurrent calls, backup restoration, and tenant boundaries. MIT applies to the project's own code. Dependencies retain their original licenses.
