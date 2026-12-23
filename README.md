# VoxRelay

Self-hosted platform for phone calls, messages, and appointments. Operators manage customers, inquiries, and bookings in a single dashboard. The voice service connects calls to OpenAI Realtime via Infobip. Messages that require human judgment can be routed for review.

Node.js 24 · PostgreSQL 17 · Next.js · [MIT license](LICENSE)

## Quick start

Install Node.js 24 and Docker with Compose v2 and Linux containers. Run these commands from the repository root.

```sh
node scripts/setup.mjs
docker compose build migrate
docker compose up -d --wait --wait-timeout 180
```

Open [the dashboard](http://localhost:3002/login). Sign in as `admin` with the generated `DASHBOARD_ADMIN_PASSWORD` in the local `.env` file. The setup script generates a separate random value for each secret and refuses to overwrite an existing file.

Under **Klijenti** (Clients), find **VoxRelay Demo**. To create one confirmed appointment with synthetic data, run this command against the demo database.

```sh
docker compose exec -T -e TEST_CREATE_BOOKING=true calls npm run booking:test
```

Open **Termini** (Appointments) and select the date printed by the command. Demo working hours are 09:00–17:00 on weekdays, Europe/Zagreb time.

## Interactive demo

[Follow the demo walkthrough](docs/DEMO.md) to explore the restaurant dashboard and create an appointment. The dashboard interface currently uses Croatian labels.

## Service checks

| Service | Local address |
| --- | --- |
| Calls API | http://127.0.0.1:3000/health |
| Voice service | http://127.0.0.1:3001/health |
| Dashboard | http://localhost:3002/login |

Use `docker compose ps -a` and `docker compose logs --tail 50 migrate` to investigate startup failures. The migration service exits with code 0 on success. Use `docker compose down` to stop the stack while retaining volumes. To change an existing dashboard password, rotate it through account management. Editing the bootstrap variable only affects initial setup.

## Architecture

```mermaid
flowchart LR
  I[Infobip] -->|HTTP events| C[Calls and messages]
  I <-->|WebSocket| V[Voice service]
  V <-->|Audio| A[OpenAI Realtime]
  V -->|End call| C
  C --> B[(PostgreSQL)]
  V --> B
  D[Dashboard] <--> B
  R[Reminders] --> B
```

- [Provider integrations and troubleshooting](docs/INTEGRATIONS.md)
- [Development and testing](CONTRIBUTING.md)
- [Security and privacy](SECURITY.md)
- [Verification and known limitations](docs/VERIFICATION.md)
- [Croatian quick start](README.hr.md)
