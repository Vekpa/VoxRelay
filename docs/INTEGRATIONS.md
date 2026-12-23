# Integrations

## Infobip and OpenAI Realtime

1. Use a separate test environment. Set `SEED_DEMO_CLIENT=false` before first startup and configure a client with an authorized phone number, services, and operating hours. Changing the setting later leaves existing records in place.
2. Set `INFOBIP_BASE_URL` to the provider's HTTPS base URL without a trailing slash. Supply `INFOBIP_API_KEY` and `OPENAI_API_KEY` in the local environment. The default `OPENAI_REALTIME_MODEL` is `gpt-realtime`.
3. Configure TLS at a reverse proxy and allow WebSocket upgrades for the voice endpoint. Set `INFOBIP_WS_BASE_URL` to the public websocket endpoint such as `wss://voice.example.com/ws/infobip`. Apply updates with `docker compose up -d --wait`.
4. Copy the dashboard's client WebSocket URL with its `clientId` query parameter. In private Infobip settings append `token` with the value of `INFOBIP_WS_TOKEN`. Configure the endpoint ID for the client or set `INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID` as a default. Disable logging of query strings at the proxy.
5. Configure the provider to send `x-voxrelay-webhook-secret` with the value of `INFOBIP_WEBHOOK_SECRET`. If it cannot set a header, use an intermediary that authenticates the provider before forwarding the event with the secret.
6. Test with an authorized number. Verify client routing, a single appointment record, and proper connection closure after hangup. Monitor provider costs.

| Method | Path | Destination |
| --- | --- | --- |
| POST | /webhooks/infobip | calls:3000 |
| POST | /webhooks/infobip/sms | calls:3000 |
| POST | /webhooks/infobip/whatsapp | calls:3000 |
| WebSocket | /ws/infobip | voice:3001 |

HTTP 200 acknowledges receipt. Check the dashboard for the result of asynchronous processing. Keep the hangup endpoint internal. It uses `INTERNAL_API_TOKEN`.

## Messages and reminders

Run `docker compose run --rm reminders` with `SMS_REMINDER_DRY_RUN=true` to inspect one pass. Configure scheduling separately. `LEAD_SMS_DRY_RUN` controls lead messages separately. For a fully local demo leave all provider credentials blank.

Start with manual review for WhatsApp. Validate escalation rules before enabling automatic replies. The optional group reader is outside the Compose stack and requires its own access, consent, and provider review. Keep sessions and QR codes private.

The public lead form starts disabled. `LEAD_FORM_ORIGINS` accepts comma-separated origins. Add rate limiting and spam protection before exposing a form. Origin checks alone cannot authenticate callers.

## Troubleshooting

- **HTTP 401** — check the corresponding webhook secret or WebSocket token and recreate the service after any environment change.
- **Login loop** — use localhost for the demo and HTTPS for network access. Match the cookie secret across instances.
- **Database fails to start** — check logs and the original PostgreSQL password. Backup before migrations.
- **No available appointments** — check timezone, hours, service duration, and existing bookings. Run `docker compose exec -T calls npm run booking:test` to inspect availability without creating an appointment.
