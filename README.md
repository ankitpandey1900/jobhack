# JobHack

An existing personal job discovery and application tracker built with Next.js, Fastify, Prisma, and PostgreSQL. Public job feeds are opt-in. A target-company registry is not a claim that a company is hiring; only official, verified boards can be activated for ingestion.

## Local setup

Requirements: Node.js 20+, npm, and either Docker Desktop or PostgreSQL 15+ installed locally.

1. Copy `.env.example` to `.env` for local Compose, or retain the configured Supabase pooler URLs. Set `APP_BASE_URL`, `INITIAL_ADMIN_EMAIL`, `RESEND_API_KEY`, and `AUTH_EMAIL_FROM`. Generate a 32+ character `BETTER_AUTH_SECRET` and `API_BEARER_TOKEN`; keep both only in `.env` or your secret manager.
2. Start PostgreSQL with `docker compose up -d db` and wait for `docker compose ps` to show healthy.
3. Run `npm install`, `npm run db:generate`, `npm run db:deploy`, and `npm run db:seed`.
4. Set `ALLOW_USER_REGISTRATION=true` while accounts may sign up. Run `npm run api` and `npm run dev` in separate terminals, then visit http://localhost:3000. Each person signs up with their email and password, verifies the email link, then signs in. The registration screen validates required fields and lets users request another verification email.

For Supabase, this workspace uses `DATABASE_URL` with the transaction-mode pooler on port 6543 (include `pgbouncer=true`) and `DIRECT_URL` with the session-mode pooler on port 5432 for Prisma migrations. Credentials belong only in the ignored local `.env` or deployment secret store. The connection password must be URL-encoded if it contains reserved URL characters. The tracked `.env.example` intentionally uses local placeholders.

To switch back to local PostgreSQL, install PostgreSQL 15 or newer using the [official Windows installer](https://www.postgresql.org/download/windows/), create a database/user matching `DATABASE_URL`, and run the same Prisma commands. This workspace currently uses Supabase; no local PostgreSQL service is required.

### Multi-user authentication setup

Authentication is implemented with Better Auth using its Prisma adapter and PostgreSQL-backed sessions/accounts/verification records. Email/password accounts require verified email, passwords must be at least 12 characters, sessions last 30 days, and password resets revoke active sessions. Better Auth sends verification and reset links through the Resend API; users can request a fresh verification link from registration. Auth API requests bypass page-only middleware redirects and retain their JSON responses. Set `BETTER_AUTH_SECRET` (32+ random bytes), `RESEND_API_KEY`, and `AUTH_EMAIL_FROM` to a sender verified by Resend. Set `APP_BASE_URL` to the URL recipients can open (HTTPS in deployment). Never put a provider key in source or a `NEXT_PUBLIC_*` variable. The app uses the documented [Next.js handler integration](https://better-auth.com/docs/integrations/next) and [Prisma adapter](https://better-auth.com/docs/adapters/prisma).

Set `INITIAL_ADMIN_EMAIL` before creating the first admin account. The account receives admin access only after its email is verified. That account can manage the shared company registry and connector settings. Other verified accounts are members. All signed-in users share the public job feed, while profiles, resumes, matches, saved jobs, applications, attachments, and notification preferences are scoped to the user. Disable registration with `ALLOW_USER_REGISTRATION=false` when you want to pause new sign-ups.

Signup and password recovery return a configuration error until the email sender is configured. Local in-memory rate limits are suitable for a single private instance; use deployment-level rate limiting or a shared limiter for multiple instances. MFA, SSO, organization workspaces, admin user management, and account deletion are not implemented.

### Database recovery

The Compose volume is `jobhunter-data` and survives container restarts. Check `docker compose ps`, inspect `docker compose logs db`, and restart with `docker compose restart db`. Back up before recovery using `docker exec <container> pg_dump -U jobhunter jobhunter > jobhunter-backup.sql`; restore using `docker exec -i <container> psql -U jobhunter jobhunter < jobhunter-backup.sql`. Re-apply pending migrations with `npm run db:deploy`. Do not use `docker compose down -v` unless permanently deleting the local database is intended.

## Target company registry

The supplied 155-name list contains one repeated ServiceNow entry; the normalized registry has **154 unique companies**. It stores category, origin, business-model classification, priority, and verification state. Website, careers URL, ATS, board ID, and India locations are left blank when not established. New directory entries are inactive and unverified. The dashboard supports text/category/status/priority filtering, row edits, selection, and bulk status/priority actions. Seed execution matches exact company names and is safe to rerun without adding duplicate rows.

### Initial official ATS checks (2026-12-10)

| Company      | Officially evidenced source                                                        | Board                            | Public postings in check | State                     |
| ------------ | ---------------------------------------------------------------------------------- | -------------------------------- | -----------------------: | ------------------------- |
| Freshworks   | SmartRecruiters, linked from official careers page                                 | `Freshworks`                     |                      109 | Verified; enabled by seed |
| Razorpay     | Greenhouse, linked from official careers page                                      | `razorpaysoftwareprivatelimited` |                       17 | Verified; enabled by seed |
| Groww        | Greenhouse EU, linked from official careers page                                   | `groww`                          |                       11 | Verified; enabled by seed |
| Zoho         | Official careers page; ATS not identified                                          | —                                |                        — | Pending                   |
| PhonePe      | Official careers page; candidate public endpoint not confirmed from official link  | —                                |                        — | Pending                   |
| Postman      | Workday                                                                            | —                                |                        — | Disabled (unsupported)    |
| BrowserStack | Workday                                                                            | —                                |                        — | Disabled (unsupported)    |
| Atlassian    | iCIMS                                                                              | —                                |                        — | Disabled (unsupported)    |
| Zerodha      | Official careers page; ATS not identified                                          | —                                |                        — | Pending                   |
| Chargebee    | Official hiring page directs candidates to LinkedIn; supported board not confirmed | —                                |                        — | Pending                   |

The three public checks retrieved actual board records and a sample posting URL. `npm run connectors:verify` repeats these read-only live checks and reports the posting page separately from the application URL; some ATS application URLs can reject automated HEAD requests even when the public board feed works. The database currently has 137 live jobs stored (109 Freshworks, 17 Razorpay, 11 Groww), all open at the last DB report. `npm run db:seed` enables only these three exact verified provider/board pairs. The other 144 unresearched registry entries stay unverified/inactive and have no invented ATS identifiers.

Greenhouse, Lever, Ashby, and SmartRecruiters connectors normalize public responses, skip invalid records with counts, deduplicate by `(source, sourceId)`, retry errors, and log ingestion outcomes. SmartRecruiters fills missing job-ad text from its public posting detail endpoint with bounded concurrency. Experience ranges are extracted only when a posting states them. Closed-job detection runs only after a complete response with no invalid records. Matching compares reviewed resume/profile skills against a built-in job skill vocabulary, so skill-gap coverage is limited to terms in that vocabulary. `/api/connectors/health` reports verification/configuration, errors, last successful sync, and latest run. Synthetic fixtures are used only in tests and are labeled as synthetic.

The existing GitHub Actions workflow runs daily and supports manual dispatch. It serializes workflow runs; the API records scheduler executions and enforces a database-backed single-running lock. Per-company manual sync is available in the registry. Each run records counts, failures, and details. Telegram alerts are limited to newly inserted jobs that meet the configured match threshold and use unique notification keys to prevent repeats. A real Telegram delivery has not been tested: the database has no user/profile/resume, qualifying matches, or verified bot credentials. Scheduler executions have not yet been run end to end with a user.

To verify another company, first establish its exact ATS link and identifier from its official careers page, set the evidence URL and board in the registry, then run the source verification action. The UI's official-page confirmation is a user attestation; the verification endpoint confirms the careers-host match, fetches live postings, and checks a sample link, but does not parse the official page to prove it contains the ATS link. Do not enable a company without that human review.

## Resume preparation

Upload PDF/DOCX (8 MiB maximum), review extracted profile fields, then select the reviewed resume from a saved job/application. Local deterministic tailoring highlights relevant lines and skills, lists requested skills missing from the reviewed resume, and preserves the original. Optionally configure `GROQ_API_KEY` and `GROQ_MODEL` in `.env` for evidence-backed rewrite suggestions; the configured default is `openai/gpt-oss-120b`. Groq is called only after the user checks the sharing consent and clicks Generate; the server sends the selected resume text and job description. Suggestions are not saved automatically and must be reviewed. The original resume is preserved. Edit and preview the draft, export DOCX, or use the browser print dialog to save PDF. AI may make mistakes; do not accept suggestions that add unsupported claims. The feature is optional; local tailoring works without an AI API key.

## Application tracking

Save a discovered job and use its application detail page to edit notes/status, record applied/interview/follow-up dates, attach documents, and view status history. Follow-up reminders due within seven days appear on the dashboard. Applications are not submitted automatically.

## Security and limitations

- Better Auth manages password hashing, verified-email sign-in, database-backed sessions, and reset revocation. The Next.js middleware only performs an optimistic cookie-based redirect; protected server routes validate the database session. The Fastify API requires a private bearer token and rechecks user status/role in PostgreSQL after receiving the authenticated user ID from the Next.js proxy.
- Account data is scoped by authenticated user ID in the API. The company registry is shared and admin-only for writes. Review the rate-limiting and reverse-proxy configuration before public use; require HTTPS and keep `API_BEARER_TOKEN` private.
- Resume and application files are stored outside public assets with restrictive file permissions and owner-scoped download routes. Configure a private persistent encrypted volume, backups, retention/deletion policy, and secret manager before deployment. Never commit `.env` or private resumes.
- Groq receives the selected resume text and job description only after a user explicitly opts in and requests suggestions. `GROQ_API_KEY` is server-only; the UI never receives it. Check Groq's current data handling and enable Zero Data Retention if available for your account. The free-tier model/rate limits can change.
- API responses do not include configured tokens/passwords. Server errors redact configured credentials and database URLs before they are returned or recorded; avoid logging resume contents or uploaded bytes. Put API keys, tokens, passwords, and database credentials in the ignored `.env` locally or a deployment secret store, never in source.
- The latest `npm audit` reports 9 advisories (2 moderate, 5 high, 2 critical). Direct affected packages are Prisma, Next, and Vitest; vulnerable transitive packages include `@prisma/config` → `deepmerge-ts`/`effect`, Next → PostCSS, and Vitest → `@vitest/mocker`/`tinypool`. Zod's direct advisory was fixed and compatible fixes were attempted. npm currently recommends major upgrades for Next and Vitest; test those upgrades in a planned change before deployment.

## Verification commands

- `npx prisma validate` and `npm run db:generate`: schema and client checks.
- `npm test`: offline unit tests; connector fixtures are synthetic.
- `RUN_DB_INTEGRATION=1 npm run test:integration`: PostgreSQL CRUD integration suite, only meaningful after migrations are applied to a reachable database.
- `npm run connectors:verify`: live, read-only connector checks; requires network access.
- `npm run build`: production frontend build.
- `npm run db:status` and `npm run db:deploy`: migration status/application against configured PostgreSQL.

## Readiness

Five Prisma migrations were reported current in the last successful database check. The latest attempt could not reach the configured pooler, so database readiness was not re-confirmed in this run. The offline suite passes (24 tests; 5 database-dependent tests skipped), and the production build passes. PostgreSQL integration tests passed in the previous successful run, but were not rerun here. The database previously contained no user accounts, profiles, matches, reviewed resumes, or saved applications; current counts could not be checked. Email delivery still needs a real verification-email test. The Groq API key currently fails authentication (HTTP 401), so AI suggestions are not ready until you replace it. Public deployment is **not ready**: rotate the database password previously shared in chat, resolve the remaining npm audit advisories, and add MFA/SSO, shared rate limiting, operational safeguards, and account lifecycle management before broad rollout. See [TASKS.md](TASKS.md) for exact status.


## Deploying for friends

1. Host the API from `Dockerfile.api` (Railway, Render or Fly). Mount a persistent volume at `/data/resumes`, set the same environment variables as `.env`, and set `API_BEARER_TOKEN`, `JOB_HUNTER_API_TOKEN` and `DATABASE_URL`. Run `npm run db:deploy` once.
2. Host the Next.js app (for example on Vercel) with `API_INTERNAL_URL` pointing at the hosted API, `API_BEARER_TOKEN`, `BETTER_AUTH_SECRET`, `APP_BASE_URL` (HTTPS), Resend settings and `ALLOW_USER_REGISTRATION=true`. Leave `INVITE_CODE` empty so anyone can register.
3. In GitHub, set the repository variable `JOB_HUNTER_API_URL` and secret `JOB_HUNTER_API_TOKEN`. The workflow syncs every hour at minute 17. Daily and weekly Telegram digests send once, at `DIGEST_UTC_HOUR` (default 03 UTC, 08:30 IST); instant alerts go out per new job on each sync.
4. Create the Telegram bot with BotFather and set `TELEGRAM_BOT_TOKEN`. Friends press "Connect Telegram" in Settings, which opens the bot with a one-time link; nobody has to find a chat ID.
5. Run `npm run connectors:discover` to list candidate ATS boards for unverified companies, then confirm each against the official careers page and use the verify-source action before activating it.

Applications are assisted, not automatic: alerts carry the apply link, and the tailored draft is prepared in the tracker.
