# SaveVault contributor notes

Read docs/IMPLEMENTATION_PLAN.md before making structural changes. The product is a record keeper. Never initiate real payments or send private data to a service without consent.

- Route all balance changes through ledger.services. Use Decimal strings and lock the user before financial records. Keep the per-user idempotency namespace separate for each producer.
- Enforce ownership on the server including in related fields and attachments. Test with a second user. Preserve privacy in logs, reports and admin screens.
- Keep English and Hebrew text paired and test RTL and responsive layouts. Avoid caching private API responses.
- Run PostgreSQL pytest, migration drift checks, Ruff, frontend lint, type checks, builds and Playwright before reporting completion. Use isolated demo data. Do not commit secrets or local environments.
