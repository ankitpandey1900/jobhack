# Database

JobHack uses one PostgreSQL database. The schema lives in [prisma/schema.prisma](../prisma/schema.prisma) and every change is a migration in `prisma/migrations`.

All ids are UUIDs. Most tables have `createdAt` and `updatedAt`.

## The tables at a glance

The tables fall into five groups.

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o{ Resume : uploads
    User ||--o{ UserSkill : has
    User ||--o{ JobMatch : gets
    User ||--o{ Application : tracks
    User ||--o{ SavedSearch : saves
    User ||--o| NotificationPreference : sets
    Company ||--o| JobSource : "is read from"
    Company ||--o{ Job : posts
    Job ||--o{ JobSkill : needs
    Job ||--o{ JobMatch : "scored in"
    Job ||--o{ Application : "applied to"
    Application ||--o{ ApplicationHistory : logs
    Application ||--o{ ApplicationDocument : attaches
    Application ||--o| TailoredResumeDraft : has
```

| Group | Tables |
| --- | --- |
| Accounts | User, Session, Account, Verification, RateLimit |
| The person | UserProfile, Resume, UserSkill, NotificationPreference, SavedSearch |
| Companies and jobs | Company, JobSource, Job, JobSkill |
| Personal job data | JobMatch, SavedJob, Application, ApplicationHistory, ApplicationDocument, TailoredResumeDraft |
| Running the system | IngestionRun, SchedulerExecution, NotificationLog, SystemSetting |

The rule that keeps people's data apart: **every table in "The person" and "Personal job data" has a `userId`, and every API query filters by it.** Companies and jobs are shared by everyone.

## Accounts

These four tables belong to Better Auth, the sign-in library. I do not write to them directly except to set `role` and `banned`.

**User** is one person.

| Column | Meaning |
| --- | --- |
| email | Unique sign-in address |
| emailVerified | True once they clicked the email link (verification is off at the moment) |
| role | `user` or `admin` |
| banned | A banned user cannot sign in or call the API |

**Session** is one signed-in browser. **Account** holds the hashed password. **Verification** holds short-lived tokens, for example the one-time Telegram link. **RateLimit** is used by Better Auth to slow down repeated sign-in attempts.

Deleting a user deletes everything that belongs to them (all personal tables cascade).

## The person

**UserProfile** is what the person wants, one row per user.

| Column | Meaning |
| --- | --- |
| preferredRoles | e.g. `Data Engineer`, `Backend Engineer` |
| preferredLocations | e.g. `Bengaluru`, `Pune` |
| workModes | `Remote`, `Hybrid`, `On-site` |
| minExperience, maxExperience | Years |
| phone, headline, noticePeriod, currentCtc, expectedCtc | Used in the apply pack |

**Resume** is an uploaded file. The file itself is on disk at `storagePath`. `extractedText` is the plain text, `parsedData` is what was read from it (name, email, skills...). `reviewedAt` is set once the person checks and confirms what was read. Only reviewed resumes are used for matching.

**UserSkill** is one skill the person typed in. Unique per user and skill name.

**NotificationPreference** holds Telegram settings: `telegramChatId`, `enabled`, `minimumScore` (default 85), `frequency` (`instant`, `daily`, `weekly`).

**SavedSearch** is a search the person wants alerts for. `filters` is JSON with the same fields as the Jobs page filters (`q`, `location`, `workMode`, `india`, `kind`, `maxExp`). Up to 10 per user.

## Companies and jobs

**Company** is one employer in the registry. There are about 250. A company only shows up in the feed when **all** of these are true:

```
active = true
isProductCompany = true          (really means "eligible")
classificationVerified = true
verificationStatus = "Verified"
its JobSource is active
```

Other useful columns: `category`, `companyOrigin` (`India-origin`, `Global`), `priorityLevel`, `lastSyncedAt`, `lastSyncError`, `verificationEvidenceUrl` (where we saw the board link).

**JobSource** says where to read a company's jobs. One per company.

| Column | Meaning |
| --- | --- |
| provider | `greenhouse`, `lever`, `ashby`, `smartrecruiters`, `workday`, `amazon`, `jooble` |
| boardId | The id on that board, format depends on provider |
| active | Sync this company or not |

**Job** is one posting.

| Column | Meaning |
| --- | --- |
| source, sourceId | Board name and the board's own id. Together unique, so the same posting is never stored twice |
| title, description, url | As on the board |
| locations | List of places |
| workMode, employmentType | When the board says |
| minExperience, maxExperience | Only when the posting states it |
| postedAt | When the board says it was posted |
| discoveredAt | When we first saw it. Used for the "New" tag |
| isOpen | False once it disappears from the board |

Jobs are never deleted, only closed. Indexes: `(companyId, isOpen)` and `postedAt`.

**JobSkill** is a skill found in the job text at sync time, from a fixed list of about 45 skills. Stored once so matching does not have to read descriptions again.

## Personal job data

**JobMatch** is one score for one user and one job. `score` is 0 to 100, `breakdown` has the five sub-scores, `explanation` has matching and missing skills. Unique per user and job. All of a user's rows are replaced each time their matches are recalculated. Only scores above 0 are stored.

**SavedJob** is a bookmark. Unique per user and job.

**Application** is one job the person is tracking. Unique per user and job.

| Column | Meaning |
| --- | --- |
| status | `Discovered`, `Saved`, `Shortlisted`, `Application prepared`, `Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`, `Withdrawn` |
| appliedAt, interviewAt, followUpAt | Dates |
| notes, coverLetter | Free text |
| resumeId | Which resume they used |

**ApplicationHistory** logs every status change (from, to, when). **ApplicationDocument** is an attached file. **TailoredResumeDraft** is the resume draft prepared for this job: the text, relevant and missing skills, and which lines to highlight.

## Running the system

**IngestionRun** is one company sync: how many jobs found, inserted, updated, skipped, how long it took, and the error if it failed.

**SchedulerExecution** is one full hourly sync across all companies. A row with status `running` is the lock that stops two syncs at once.

**NotificationLog** records every Telegram message sent. `dedupeKey` is unique, so the same alert is never sent twice. Keys look like:

```
instant alert      job:<userId>:<jobId>
daily digest       digest:<userId>:<date>
weekly digest      digest:<userId>:<sunday of that week>
saved search       search:<searchId>:<jobId>
follow-up          followup:<applicationId>
```

The row is written before sending. If sending fails, the row is deleted so it can be retried next time.

**SystemSetting** is a small key-value store (JSON values).

| Key | Holds |
| --- | --- |
| `matching` | Threshold and weights for scoring |
| `jooble:<employer>` | When that employer was last fetched from Jooble |
| `workday-probe` | Result of the last admin Workday probe |

## Migrations

| Migration | What it added |
| --- | --- |
| 20261210000000_init | First schema: profile, resume, companies, jobs, matches, applications |
| 20261211000000_registry_and_ingestion_reports | Company registry fields, ingestion runs |
| 20261212000000_scheduler_executions | Scheduler runs and the lock |
| 20261213000000_multi_user_auth | userId on personal tables |
| 20261214000000_better_auth | Better Auth tables |
| 20261215000000_auth_rate_limit | RateLimit table |
| 20261216000000_saved_searches | SavedSearch |
| 20261217000000_application_details | Notice period and CTC on the profile |

Apply them with `npm run db:deploy`. Never edit an applied migration; add a new one.

## Connection notes

Supabase gives two connection strings:

- `DATABASE_URL` uses the pooler (port 6543, `pgbouncer=true`). The app uses this.
- `DIRECT_URL` uses a direct session (port 5432). Prisma migrations use this.

The pooler drops very large queries, which is why matching reads jobs in pages of 2,000 and writes matches in batches of 1,000.
