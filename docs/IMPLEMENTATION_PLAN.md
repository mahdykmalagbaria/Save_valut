# SaveVault implementation plan

The starting directory has no application code or usable Git metadata. Preserve existing files. Work locally with synthetic records only. No bank integration, paid API call or deployment.

## Design and order

1. Architecture and setup — in progress. Django REST API and background workers share one PostgreSQL database. A Vite single-page application uses same-origin API routes. 
2. Authentication and database — custom user, preferences, rotating sessions, identity checks and migrations.
3. Financial ledger — immutable postings, locked accounts, replay keys, currency balancing, reversals. Test against PostgreSQL before depending on these balances.
4. Wallets and transactions — ownership, cash flows, FX history and transfers.
5. Savings goals — separate ledger accounts, contribution history and calculator.
6. Income and expenses — categories, filtering, receipts, duplicate-safe import and export.
7. Budgets and recurring rules — calendar periods, alerts and retry-safe background execution.
8. Analytics and reports — currency-aware metrics and downloadable reports.
9. Shared goals and challenges — invitations, privacy, participation and streaks.
10. Admin dashboard — permissions, aggregate operations and audit trails.
11. AI assistant — consent and minimized aggregates, no ledger writes.
12. Testing and security — integration, concurrency, accessibility, Hebrew RTL, builds and smoke tests.
13. Documentation and deployment configuration — local demo, CI, production settings and future roadmap.

## Financial boundaries

Each wallet or personal goal owns one ledger account per fixed currency. External flows use offset accounts. FX exchanges use two independently balanced currency pairs and store the quoted rate. All posting goes through one atomic service. Savings are a subset of assets. Shared contributions remain attributable to each participant and never grant access to someone else's money. No cross-currency sum without an explicit rate. Monetary values use decimal strings at API boundaries.

## Progress log
- Phase 1. Created app boundaries, PostgreSQL settings, pinned Python dependencies, worker schedule and API bootstrap. Started a private PostgreSQL 18 cluster for integration tests.
- Phase 2. Added the email-based user and profile schema, revocable session records, scoped authentication, currencies and financial relationships. Account endpoints and UI are verified in the integration phase.
- Phase 3. Implemented the locked posting service, deferred PostgreSQL balance checks and immutable updates, reversals and historical FX. Five PostgreSQL tests passed including competing withdrawals and duplicate requests.
- Phase 4. Added scoped wallet and rate resources, transaction search, date and wallet filtering and reversal APIs. Six PostgreSQL tests passed including ownership and strict money input.
- Phase 5. Added goal lifecycle, signed history, milestones, funding and withdrawal, and a calendar-based calculator. Eight core tests passed, including conservation of assets and a 16-month motorcycle projection.
- Phase 6. Income and expense categories, tags, filtering, private re-encoded receipts and duplicate-aware CSV preview/import/export added. Ten core tests passed.
- Phase 7. Budget alerts, periodic and event-based savings, reminders and retry handling integrated. PostgreSQL worker contention and duplicate trigger checks passed.
- Phase 8. Integrated single-currency dashboard, date-filtered analysis and ReportLab/CSV reports. The analytics and scheduling suite passed 19 tests covering currency isolation and seven report kinds.
- Phase 9. Added invitations between verified accounts, per-member savings subaccounts and role controls, plus voluntary period check-ins, history, badges and streaks. Twelve core PostgreSQL tests passed.

## Resumption audit (2027-01-01)
- No usable Git history or root README was present. The earlier log covers backend milestones. Phase 10 was partially implemented and the Vite application lacked an entry point, navigation, goals, challenges, reports and analytics pages. Phase 11 was an empty package. Browser tests, CI and deployment files were missing.
- Baseline on isolated PostgreSQL 18: 39 tests passed, Django check and TypeScript passed. Drift check reported a missing WorkerRun migration. Ruff found 25 import errors and ESLint found 23 unused imports. Vite could not build and Playwright found no tests. The demo seed rolled back for insufficient balance on the second transfer.

### Repairs and phase 10
- Restored Vite startup, authentication, responsive navigation and the existing screens. Integrated analytics and report controls, English/Hebrew PDF presentation, stable CSV keys and filtering. Corrected demo funding through the ledger, import lint and schema warnings. Seeding, repeat seeding and the production guard passed. Four Playwright cases passed for sessions, reports, analytics and administration. The goals and challenges screens are wired and still need browser verification.
- Applied the missing WorkerRun migration. Staff see operational totals and masked accounts. Exact email lookup uses a POST body. Superusers can change roles, account status and global options. Changes revoke affected sessions and leave an audit trail. Protected accounts and private financial data are excluded from edits and audit details respectively.
- Verification included 14 PostgreSQL administration and account tests, 22 report and analytics tests, migration drift checks, Ruff and an admin Playwright test in English and Hebrew at 360px. Celery signal handling was exercised in-process. Live Redis and a continuously running scheduler remain unverified.

### Phase 11
- Added a read-only assistant with a local month-to-date calculation per currency. The optional OpenAI explanation requires a configured server, a verified non-demo account, a signed matching preview valid for five minutes, and explicit consent in each request. Only three decimal totals, currency and language reach the provider. There are no tools, free-text prompts or financial writes.
- PostgreSQL passed 5 targeted tests covering user isolation, consent, stale previews, payload minimization and provider errors. Schema validation, ESLint, TypeScript and the local assistant Playwright case passed. The provider was mocked and the live API remains unverified.
- Browser follow-up passed for all three goal and challenge cases, including two users, and both reporting cases including 360px Hebrew layout. A multi-tab refresh issue was identified for phase 12.

### Phase 12
- Bound refresh and retries to each tab's session. An old sign-in cannot take over a different session in another tab. Older tabs using only the original signed-in flag must sign in again. Changing a password, including via Django admin, invalidates app sessions. Google sign-in loads after a deliberate click.
- Applied private, no-store response headers and removed request details from server logs. Kept transaction search text out of browser history. Reversals reject archived wallets, former members lose live goal names, accepted memberships count on dashboards and budget/rule writes lock the user first.
- Ran 80 passing PostgreSQL tests, with a separate successful worker test using a disposable Redis 7 broker, a Celery worker and two Beat ticks for a single due date. The first harness run cached the next scheduled time. Rebuilding the scheduler heap after advancing the test clock made both ticks run.
- Schema validation, Django checks, migration drift checks, Ruff, TypeScript, lint and production build passed. All 14 Playwright Chromium tests passed, including registration, deposits, receipts, reversals, budgets, rules, multi-tab isolation, AI opt-in, keyboard navigation and mobile RTL. Inspected desktop English light and 360px Hebrew dark screenshots. The local browser cache has Chromium revision 1248 rather than Playwright's requested 1260, so the executable path was supplied explicitly. Vite warns about third-party Zod annotations and an entry chunk larger than 500 kB.
- Remaining work at this checkpoint was setup documentation, production configuration, CI and its local validation. Live external providers, cross-browser coverage and deployment are outside this local run.
