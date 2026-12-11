# Architecture and system design

This page explains how JobHack is put together and why. If you only read one section, read "The big picture".

## The big picture

JobHack has three running parts and one database.

```mermaid
flowchart LR
    U[Person in a browser] --> W[Web app<br/>Next.js on Vercel]
    W --> A[API<br/>Fastify on Railway]
    W --> D[(PostgreSQL<br/>Supabase)]
    A --> D
    A --> B[Company job boards]
    A --> T[Telegram]
    A --> G[Groq AI<br/>optional]
    GH[GitHub Actions<br/>hourly backup] --> A
```

1. **Web app.** The pages people see, plus sign-in. It never talks to job boards. For everything else it forwards the request to the API.
2. **API.** All the real work: search, matching, applications, resumes, the hourly sync, Telegram messages.
3. **Database.** One PostgreSQL database holds everything: users, jobs, matches, applications.
4. **Scheduler.** The API checks every 5 minutes whether an hour has passed since the last sync and starts one if so. GitHub Actions also calls the sync every hour as a backup. Only one sync can run at a time.

## Why it is split this way

- The web app runs on Vercel, which is great for pages but stops long requests after a short time. A full sync takes a few minutes, so it lives on a normal server (Railway) that runs all the time.
- Sign-in lives in the web app because the session cookie belongs to the website.
- The API is never open to the internet without a secret. Only the web app (and the scheduler) hold that secret.

See [ADR 0001](adr/0001-split-web-and-api.md).

## How a normal request flows

Example: a person opens the Jobs page.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Web app
    participant A as API
    participant D as Database
    B->>W: GET /api/backend/api/jobs (with session cookie)
    W->>D: Is this session valid? Who is it?
    D-->>W: user id, role, not banned
    W->>A: GET /api/jobs + secret token + user id
    A->>D: Find jobs, apply filters, load scores
    D-->>A: rows
    A-->>W: JSON
    W-->>B: JSON
```

The important rules in this flow:

- The browser only ever talks to the web app.
- The web app checks the session against the database on every call, not only the cookie.
- The web app forwards only `content-type`, `accept`, the secret token and the user id. Browser cookies never reach the API.
- Calls that change data must come from the same website (an origin check), so another site cannot trigger them.
- The API trusts the user id only because the secret token came with it.

## How the hourly sync flows

```mermaid
flowchart TD
    S[Timer or GitHub calls<br/>POST /api/scheduler/run] --> L{Is a sync<br/>already running?}
    L -- yes --> X[Stop, return 409]
    L -- no --> C[Load all verified, active companies]
    C --> P[Sync 8 companies at a time]
    P --> F[Connector fetches the board]
    F --> N[Normalize, drop non-tech titles,<br/>drop duplicates]
    N --> DB[Insert new jobs, update changed ones,<br/>close jobs that disappeared]
    DB --> M[Recalculate matches for every user]
    M --> T[Telegram alerts, saved-search alerts,<br/>follow-up reminders]
    T --> R[Record the run and its numbers]
```

Some details that matter:

- **One at a time.** A row in `SchedulerExecution` with status `running` acts as a lock. If a run dies (for example during a deploy), the lock is released after 15 minutes.
- **A failed board closes nothing.** Jobs are only marked closed after a successful, complete fetch. An empty answer is treated as an outage, not as "every job closed".
- **Partial boards.** Jooble and Amazon only return the newest postings, so a job missing from them is closed only once it is a month old.
- **Rate limits.** Jooble allows about 100 calls a day, so each employer is fetched at most once every 12 hours. That timer is stored in the database so deploys cannot reset it.

Full detail of each step is in [features.md](features.md#job-sync).

## The parts inside the code

```
src/app/          Web app pages (Jobs, Applications, Profile, Settings, Admin)
src/app/api/      Three small server routes in the web app:
                    auth/       sign-in, sign-up (Better Auth)
                    backend/    the proxy to the API
                    logo/       company logos with caching
src/api/          The API
  server.ts         starts Fastify, registers routes, starts the timer
  setup.ts          CORS, rate limit, upload limit, token check
  routes/           one file per area (jobs, applications, companies, ...)
  services/         matching, Telegram, saved-search alerts, reminders
src/connectors/   One adapter per job board, all with the same shape
src/domain/       Pure logic, no database: scoring, dedupe, tech filter, statuses
prisma/           Database schema and migrations
```

### Connectors

Every job board speaks a different format. Each connector turns its board into the same shape, called `NormalizedJob`:

```
sourceId, title, description, url, locations, workMode,
employmentType, postedAt, minExperience, maxExperience, source
```

| Connector | Board id looks like | Notes |
| --- | --- | --- |
| Greenhouse | `razorpaysoftwareprivatelimited` | Full list in one call |
| Lever | `cred` | Full list in one call |
| Ashby | `company-name` | Full list in one call |
| SmartRecruiters | `Freshworks` | Paged; fetches missing descriptions |
| Workday | `tenant\|wd5\|site` | India filter, descriptions for the first 80 |
| Amazon | `IND` | Tech categories only, newest 500 |
| Jooble | employer name | Search API, 12-hour gap per employer |

Adding a new board means writing one file that returns `NormalizedJob[]` and adding it to the list in `src/api/context.ts`. See [ADR 0004](adr/0004-connector-per-job-board.md).

### Matching

Matching is plain arithmetic, not AI. Each job gets five sub-scores (skills, title, experience, location, work mode), they are weighted and added up to a number from 0 to 100. Jobs that break a hard rule (wrong role, wrong city) get 0. Only jobs with a score above 0 are stored. Detail in [features.md](features.md#matching).

## Security in short

| Risk | What stops it |
| --- | --- |
| Someone calls the API directly | Every call needs the secret bearer token |
| One user reads another's data | Every query filters by the user id from the verified session |
| A non-admin edits companies | Admin routes check the role in the database |
| Another website triggers actions | Origin check on non-GET calls in the proxy |
| Path tricks in the proxy | `.` and `..` segments are refused; only `/api/...` is reachable |
| Too many calls | 100 calls per minute per user |
| Bad uploads | 8 MB limit, PDF and DOCX only, file content checked, not only the name |
| Secrets leaking in errors | Error messages strip tokens and database URLs |

## Scale

This is built for tens of users, not thousands.

- One API instance. Rate limits and some locks live in memory.
- The sync handles about 110 companies in about 3 minutes.
- Matching recalculates every user after each sync. Fine for a few dozen people; it would need to be smarter for hundreds.

What to change first if it grows: move rate limits to the database or Redis, recalculate matches only for jobs that changed, and run the sync as a separate worker.

## Hosting

| Part | Where | Why |
| --- | --- | --- |
| Web app | Vercel | Free, fast, deploys on every push |
| API | Railway | Runs all the time, has a disk for resumes, deploys on every push |
| Database | Supabase | Managed PostgreSQL |
| Backup scheduler | GitHub Actions | Free hourly trigger |

Resumes and attachments are stored on a Railway volume at `/data/resumes`, not in the database.
