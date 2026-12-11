# Operations

How to deploy JobHack, what every setting means, and what to do when something breaks.

## Where things run

| Part | Host | Deploys when |
| --- | --- | --- |
| Web app | Vercel | Every push to `main` |
| API | Railway (from `Dockerfile.api`) | Every push to `main` |
| Database | Supabase PostgreSQL | Migrations run by hand |
| Backup scheduler | GitHub Actions (`.github/workflows/daily-sync.yml`) | Every hour at minute 17 |
| CI | GitHub Actions (`.github/workflows/ci.yml`) | Every push |

## First deploy

1. **Telegram bot.** In Telegram, message @BotFather, send `/newbot`, copy the token.
2. **Three secrets.** Run this three times and keep the values safe:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   They become `BETTER_AUTH_SECRET`, `API_BEARER_TOKEN` and `JOB_HUNTER_API_TOKEN`.
3. **Database.** Create a Supabase project. Copy the pooler URL (port 6543) and the session URL (port 5432). Run `npm run db:deploy` and `npm run db:seed` with them in `.env`.
4. **API on Railway.** Deploy from `Dockerfile.api`. Add a volume at `/data/resumes`, otherwise uploaded resumes vanish on every deploy. Set the API variables below.
5. **Web app on Vercel.** Import the repo. Set the web variables below.
6. **Backup scheduler.** In GitHub, add the repository variable `JOB_HUNTER_API_URL` (the API address) and the secret `JOB_HUNTER_API_TOKEN`.
7. **Check.** Run `npm run preflight` with production values, then register a test account on the live site.

## Environment variables

Secrets go in the host's settings or in the local `.env`. Never in code, never in a `NEXT_PUBLIC_` variable.

### Both web app and API

| Variable | Example | Meaning |
| --- | --- | --- |
| DATABASE_URL | `postgresql://...:6543/postgres?pgbouncer=true` | Pooled database connection |
| DIRECT_URL | `postgresql://...:5432/postgres` | Direct connection, used by migrations |
| API_BEARER_TOKEN | 64 hex characters | Shared secret between web app and API |
| BETTER_AUTH_SECRET | 64 hex characters | Signs sessions |
| APP_BASE_URL | `https://jobhack-alpha.vercel.app` | Public address of the web app |
| WEB_ORIGIN | same as above | Allowed origin for the API |
| REQUIRE_EMAIL_VERIFICATION | `false` | Must users verify email before signing in |

### API only

| Variable | Example | Meaning |
| --- | --- | --- |
| API_HOST | `0.0.0.0` | Listen address |
| API_PORT | `4000` | Listen port |
| JOB_HUNTER_API_TOKEN | 64 hex characters | Secret for `/api/scheduler/run` |
| RESUME_STORAGE_DIR | `/data/resumes` | Where uploaded files go |
| TELEGRAM_BOT_TOKEN | from BotFather | Alerts. Leave empty to turn alerts off |
| JOOBLE_API_KEY | from Jooble | IT services firms. Optional |
| GROQ_API_KEY | from Groq | AI resume suggestions. Optional |
| GROQ_MODEL | `openai/gpt-oss-120b` | Model for suggestions |
| DIGEST_UTC_HOUR | `3` | Hour (UTC) for daily and weekly digests. 3 = 08:30 IST |
| NODE_ENV | `production` | |

### Web app only

| Variable | Example | Meaning |
| --- | --- | --- |
| API_INTERNAL_URL | `https://api-production-xxxx.up.railway.app` | Where the proxy sends calls |
| ALLOW_USER_REGISTRATION | `true` | Let new people sign up |
| INITIAL_ADMIN_EMAIL | your email | This account becomes admin |
| RESEND_API_KEY, AUTH_EMAIL_FROM | | Only if email verification is turned on |
| INVITE_CODE | empty | If set, sign-up needs this code. Kept empty: anyone can join |

## Day to day

**Is the sync running?** Admin → Companies → Sync health card. "Last sync N min ago" should be under 70 minutes. `GET /api/scheduler/runs` shows the last 30 runs.

**Run a sync now.** In GitHub, run the "Job board sync and digest" workflow by hand. Or wait: the API starts one by itself within 5 minutes once an hour has passed.

**Sync one company.** Admin → Companies → the company → Sync.

**Add a company.** Add it, find its job board link on the company's own careers page, use Verify source, then switch it on. See [features.md](features.md#company-registry-and-verification-admin).

**Change match settings.** `PUT /api/settings/matching` as admin.

## When something breaks

| What you see | Likely cause | What to do |
| --- | --- | --- |
| Sync health says Stalled | API restarted mid-sync, or it is down | Check Railway logs. The stuck run clears itself after 15 minutes |
| A company shows "HTTP 429" | That board is rate-limiting us | Wait. Jooble waits 12 hours by itself. Do not retry in a loop |
| A company shows "HTTP 404" | The board moved or the id changed | Find the new link on the company's careers page and update the source |
| Jobs page is empty | API down or database unreachable | Check Railway and Supabase status |
| "The service is unavailable" (502) | Web app cannot reach the API | Check `API_INTERNAL_URL` and that the API is up |
| Logos show initials | The logo services have none | Nothing to do; it retries every few minutes |
| No Telegram alerts | Bot token missing, not connected, or score bar too high | Settings → Send test. Lower the minimum score |
| Database connection drops | Supabase pooler limits | Use a paid Supabase plan; queries are already paged |

## Backups and recovery

- Supabase takes daily backups on paid plans. Restore from the Supabase dashboard.
- Resumes live on the Railway volume. Keep the volume when redeploying.
- For a local database:
  ```bash
  docker exec <container> pg_dump -U jobhunter jobhunter > backup.sql
  docker exec -i <container> psql -U jobhunter jobhunter < backup.sql
  ```
- Never run `docker compose down -v` unless you mean to delete the local database.

## Rotating secrets

1. Make a new value.
2. Put it in the local `.env`.
3. Update it on Railway, Vercel and (for `JOB_HUNTER_API_TOKEN`) the GitHub secret.
4. Both apps redeploy. For `BETTER_AUTH_SECRET`, everyone is signed out once.

For the database password: reset it in Supabase first, then update `DATABASE_URL` and `DIRECT_URL` everywhere.

## Releasing a change

1. `npx tsc --noEmit` and `npm test` pass.
2. If the schema changed, add a migration (`npm run db:migrate`) and apply it to production with `npm run db:deploy` before or with the push.
3. Push to `main`. Vercel and Railway deploy by themselves.
4. Check the live site and the sync health card.
