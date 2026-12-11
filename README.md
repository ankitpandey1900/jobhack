# JobHack

JobHack finds tech jobs in India and helps you apply to them.

I built it for a small group of friends who were tired of opening twenty career sites every morning. It collects open roles straight from company job boards every hour, ranks them against your profile, sends the good ones to Telegram, and gives you a simple board to track what you applied for.

Live: https://jobhack-alpha.vercel.app

## What it does

- **Finds jobs.** Reads public job boards of about 110 companies (Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Amazon, and Jooble for IT services firms). Only tech and product roles are kept.
- **Ranks them for you.** Scores every job against your roles, skills, city, work mode and experience. Shows the best matches first.
- **Tells you.** Instant Telegram alerts for strong matches, a daily or weekly digest, and alerts for searches you saved.
- **Helps you apply.** An "apply pack" with your details ready to copy, a tailored resume draft, and a link to the real application page. You still press submit yourself.
- **Tracks it.** A board from Saved to Offer, with notes, dates, files and a reminder to follow up after a week.

What it does not do: it does not apply on your behalf and it does not scrape LinkedIn or Naukri. There are buttons that open the same search on those sites instead.

## How it is built

```
Browser ──> Next.js web app (Vercel) ──> Fastify API (Railway) ──> PostgreSQL (Supabase)
                                              │
                                              ├──> company job boards (every hour)
                                              └──> Telegram, Groq (optional)
```

- **Web:** Next.js 15, React 19, Astryx design system. Also handles sign-in (Better Auth).
- **API:** Fastify on Node 20, TypeScript, Zod for input checks.
- **Database:** PostgreSQL through Prisma.
- **Scheduler:** the API starts its own hourly sync. A GitHub Actions job also calls it as a backup.

More detail in [docs/architecture.md](docs/architecture.md).

## Documentation

| Document | What is in it |
| --- | --- |
| [Product spec](docs/spec.md) | Who it is for, what it must do, what it will not do |
| [Features](docs/features.md) | How each feature works, step by step, with diagrams |
| [Architecture](docs/architecture.md) | System design, the parts, how a request and a sync flow |
| [Database](docs/database.md) | Every table, what it holds, how they connect |
| [API reference](docs/api.md) | Every endpoint, inputs, outputs, errors |
| [Operations](docs/operations.md) | Deploying, environment variables, running, recovery |
| [Decisions (ADRs)](docs/adr/README.md) | Why things are built the way they are |

## Run it locally

You need Node.js 20 or newer and a PostgreSQL database (local Docker or a Supabase project).

```bash
npm install
cp .env.example .env          # then fill in the values, see docs/operations.md
docker compose up -d db       # skip if you use Supabase
npm run db:deploy             # create the tables
npm run db:seed               # load the company list
npm run api                   # API on http://127.0.0.1:4000
npm run dev                   # web app on http://localhost:3000
```

Open http://localhost:3000, register, fill in your profile and upload a resume.

## Useful commands

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (no database needed) |
| `RUN_DB_INTEGRATION=1 npm run test:integration` | Tests against a real database |
| `npx tsc --noEmit` | Type check |
| `npm run build` | Production build of the web app |
| `npm run db:status` | Which migrations are applied |
| `npm run connectors:verify` | Live, read-only check of the job board connectors |
| `npm run preflight` | Checks production settings before a deploy |

## Project layout

```
src/
  app/          Next.js pages and the small server routes (auth, API proxy, logos)
  api/          Fastify API: server, routes, services
  connectors/   One file per job board (Greenhouse, Lever, Workday, ...)
  domain/       Pure logic with tests: matching, dedupe, tech-title filter, statuses
  components/   Shared React components
  lib/          Auth, Prisma client, email, Groq helper
prisma/         Schema, migrations, seed
scripts/        One-off and maintenance scripts
docs/           This documentation
```

## Status and limits

- Built for a small, trusted group. One API instance, rate limits kept in memory.
- Email verification is off, so password reset by email does not work yet.
- Some big companies (Google, Microsoft, Flipkart...) have no public job feed, so they are not in the feed. Workday sometimes rate-limits us.
- Applying is always done by the person, on the company's own site.

## License

Private project. Not licensed for reuse.
