# Security and privacy

Use this development release in an isolated test environment. Review identity, tenant isolation, session handling, and webhook authentication before production deployment.

- Keep secrets out of Git. Use a production secret manager and avoid sharing `docker compose config` output, which may contain secrets.
- Use HTTPS and restrict dashboard access. Configure the proxy to overwrite forwarding headers. Keep database traffic, private routes, and logs internal.
- PostgreSQL stores customer, conversation, and booking data. The voice service also writes JSON records under `/app/call-records`. Set retention and deletion policies for data, backups, and logs. Disable query-string logging.
- Review what information external providers receive. Use sample phone numbers, records, and messages during tests. Verify behavior during connection loss and repeated events.
- If a secret is exposed, revoke it, rotate credentials, and review access logs. Earlier copies may retain it.

Use GitHub private vulnerability reporting if enabled. Otherwise ask the maintainer for a private channel. Avoid placing secrets and customer records in public issues.
