# Architecture decision records

Each file here explains one decision: what the situation was, what I chose, and what that costs. They are short on purpose.

When a decision changes, I add a new record and mark the old one as replaced. I do not edit old ones.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-split-web-and-api.md) | Separate web app and API | Accepted |
| [0002](0002-postgres-with-prisma.md) | One PostgreSQL database through Prisma | Accepted |
| [0003](0003-auth-in-web-app-behind-a-proxy.md) | Sign-in in the web app, API behind a proxy | Accepted |
| [0004](0004-connector-per-job-board.md) | One connector per job board | Accepted |
| [0005](0005-official-boards-only.md) | Official job boards only, no scraping | Accepted |
| [0006](0006-assisted-apply-not-auto-apply.md) | Assisted apply, not auto-apply | Accepted |
| [0007](0007-rule-based-matching.md) | Rule-based matching, not AI | Accepted |
| [0008](0008-telegram-for-alerts.md) | Telegram for alerts | Accepted |
| [0009](0009-api-runs-its-own-scheduler.md) | The API runs its own hourly sync | Accepted |
| [0010](0010-tech-roles-by-title.md) | Decide tech roles from the job title | Accepted |
| [0011](0011-rate-limit-state-in-database.md) | Keep rate-limit timers in the database | Accepted |
| [0012](0012-open-registration.md) | Open registration, no invite codes | Accepted |

## Template

```
# NNNN. Title

Status: Proposed | Accepted | Replaced by NNNN
Date: YYYY-MM-DD

## Context
What is going on and why a decision is needed.

## Decision
What I chose.

## Consequences
What gets easier, what gets harder, what to watch.
```
