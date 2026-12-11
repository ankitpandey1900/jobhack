# API reference

This is every endpoint the JobHack API offers, what it takes and what it returns.

## How to call it

From the browser, call the web app's proxy. It checks your session and forwards the call:

```
https://jobhack-alpha.vercel.app/api/backend/api/jobs
                                └── proxy ──┘└─ API path ─┘
```

So `GET /api/jobs` in this document is `GET /api/backend/api/jobs` from the browser.

Behind the proxy, the API itself expects two headers on every call:

```
Authorization: Bearer <API_BEARER_TOKEN>
x-authenticated-user-id: <user uuid>
```

Only the web app knows the token. You cannot call the API directly from a browser.

**Common rules**

- Request and response bodies are JSON unless noted.
- Bad input returns `400` with the reason.
- No session returns `401`. Not an admin returns `403`.
- Something missing returns `404`. A clash (for example a sync already running) returns `409`.
- A provider being down (Telegram, Groq, a job board) returns `502`. Something not configured returns `503`.
- More than 100 calls a minute per user returns `429`.
- Errors look like `{ "error": "What went wrong." }`.

Endpoints marked **admin** need the admin role. Everything else works for any signed-in user and only ever sees that user's own data.

---

## Jobs

### GET /api/jobs

Search the job feed.

| Query | Type | Meaning |
| --- | --- | --- |
| q | text | Words in title or company |
| matched | `true` | Rank by your match score (best first) |
| minScore | 0 to 100 | Lowest score to include when `matched=true`. Default is the matching threshold (70) |
| location | text | City. `Bangalore` also finds `Bengaluru` |
| india | `true` | Only jobs in India |
| workMode | `Remote`, `Hybrid`, `On-site` | |
| kind | `product`, `services` | Product companies or IT services firms |
| maxExp | 0 to 30 | Jobs asking for at most this many years. Jobs with no stated experience stay in |
| company | text | Company name |
| sort | `match`, `newest` | |

Returns up to 100 jobs:

```json
{
  "jobs": [
    {
      "id": "uuid",
      "title": "Senior Data Engineer",
      "company": { "name": "Razorpay", "category": "Fintech", "website": "https://razorpay.com" },
      "locations": ["Bengaluru"],
      "minExperience": 4, "maxExperience": 7,
      "workMode": "Hybrid", "employmentType": "Full-time",
      "postedAt": "2026-12-10T00:00:00Z", "discoveredAt": "2026-12-10T05:17:00Z",
      "url": "https://boards.greenhouse.io/...",
      "source": "greenhouse",
      "matchScore": 87,
      "matchingSkills": ["SQL", "Python"],
      "missingSkills": ["Airflow"],
      "breakdown": { "skills": 67, "title": 100, "experience": 100, "location": 100, "workMode": 100 },
      "weights": { "skills": 0.4, "title": 0.25, "experience": 0.15, "location": 0.1, "workMode": 0.1 }
    }
  ],
  "total": 394,
  "capped": true,
  "ranked": true
}
```

- `total` is how many matched after filters and merging duplicates.
- `capped` is true when the database page was full (600 ranked or 400 unranked), so there may be more than `total`.
- `ranked` is false when you asked for `matched=true` but your matches are not ready yet. You then get the newest jobs instead.
- Duplicate postings (same company, title, places and experience) are merged.

### GET /api/jobs/:id

One job with its full description and your match details. `404` if it does not exist.

### POST /api/jobs/:id/save · DELETE /api/jobs/:id/save

Bookmark or un-bookmark a job.

### GET /api/jobs/saved

Your bookmarked jobs.

### POST /api/jobs/:id/prepare

Make a tailored resume draft for this job and move the application to "Application prepared".

```json
{ "resumeId": "uuid" }
```

Returns the saved draft: text, relevant skills, missing skills, highlighted line numbers.

---

## Applications

### GET /api/applications

All your tracked applications with their job and company.

### POST /api/applications

Start tracking a job, or update it if already tracked.

```json
{
  "jobId": "uuid",
  "status": "Applied",
  "notes": "Referred by Asha",
  "interviewAt": "2026-12-20T10:00:00Z",
  "followUpAt": "2026-12-18",
  "resumeId": "uuid",
  "coverLetter": "..."
}
```

Status is one of: `Discovered`, `Saved`, `Shortlisted`, `Application prepared`, `Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`, `Withdrawn`.

Adding a job again never moves it backwards. If it is at `Interview` and you send `Saved`, it stays at `Interview`.

### GET /api/applications/:id

One application with history, documents and draft.

### PATCH /api/applications/:id

Change any of: `status`, `notes`, `appliedAt`, `interviewAt`, `followUpAt`. Send `null` to clear a date. Every status change is written to the history.

### PUT /api/applications/:id/draft

Save your edited resume draft.

```json
{
  "contentText": "full text",
  "sourceResumeId": "uuid",
  "relevantSkills": ["SQL"],
  "missingSkills": ["Airflow"],
  "relevantLineNumbers": [3, 7]
}
```

### POST /api/applications/:id/groq-suggestions

Ask the AI for rewrite suggestions. Your resume text and the job description are sent to Groq, so you must agree each time:

```json
{ "shareResumeWithGroq": true, "resumeId": "uuid" }
```

`503` if no Groq key is set, `502` if Groq fails. Nothing is saved automatically.

### GET /api/applications/:id/draft.docx

Download the draft as a Word file.

### POST /api/applications/:id/documents

Attach a file (multipart form, one file, up to 8 MB, PDF or DOCX). `415` for other types.

### GET /api/application-documents/:id/download

Download an attached file. Only the owner can.

### GET /api/reminders

Applications with a follow-up date in the next few days. Query `days` (default 7).

---

## Profile and resumes

### GET /api/profile · PUT /api/profile

Read or update your profile. All fields optional:

```json
{
  "name": "Ravi Kumar",
  "headline": "Data engineer, 5 years",
  "phone": "+91 98xxxxxx",
  "noticePeriod": "30 days",
  "currentCtc": "18 LPA",
  "expectedCtc": "26 LPA",
  "preferredRoles": ["Data Engineer"],
  "preferredLocations": ["Bengaluru", "Pune"],
  "workModes": ["Hybrid", "Remote"],
  "minExperience": 4,
  "maxExperience": 7,
  "skills": ["SQL", "Python", "Spark"]
}
```

Saving the profile starts a match recalculation in the background.

### DELETE /api/me

Delete your account and everything in it. Body must be `{ "confirm": "DELETE" }`.

### POST /api/resumes

Upload a resume (multipart form, field `file`, PDF or DOCX, up to 8 MB). The file type is checked from its content, not only its name. Returns what was read:

```json
{
  "id": "uuid",
  "filename": "ravi.pdf",
  "text": "...",
  "fields": { "name": "...", "email": "...", "phone": "...", "skills": ["SQL"], "workExperience": [], "education": [] }
}
```

`422` if the file cannot be read.

### GET /api/resumes

Your resumes.

### PUT /api/resumes/:id/review

Confirm or fix what was read. Fields: `name`, `email`, `phone`, `skills`, `workExperience`, `education`, `certifications`, `projects`, `achievements`. Only reviewed resumes count for matching.

### GET /api/resumes/:id/file

Download your original file.

### DELETE /api/resumes/:id

Delete a resume and its file.

### POST /api/matches/recalculate

Recalculate your match scores now. Returns `202` straight away; the work takes about 30 seconds. `409` if one is already running for you.

---

## Saved searches

### GET /api/saved-searches

Your saved searches.

### POST /api/saved-searches

```json
{ "name": "Pune data jobs", "filters": { "q": "data engineer", "location": "Pune", "maxExp": 5 } }
```

Filters can be `q`, `location`, `workMode`, `india`, `kind`, `maxExp`. At least one is needed. Up to 10 searches per person (`409` beyond that).

### DELETE /api/saved-searches/:id

---

## Notifications (Telegram)

### GET /api/notifications

Your settings and whether Telegram is connected.

### PUT /api/notifications

```json
{ "enabled": true, "minimumScore": 85, "frequency": "instant", "dailyDigest": true }
```

`frequency` is `instant`, `daily` or `weekly`.

### POST /api/notifications/telegram/link

Returns a one-time link to the bot: `{ "url": "https://t.me/<bot>?start=<token>" }`.

### POST /api/notifications/telegram/check

After pressing Start in Telegram, call this. It finds your message to the bot and saves your chat id.

### POST /api/notifications/test

Sends a test message. `409` if Telegram is not connected yet.

---

## Overview

### GET /api/stats

Numbers for the Overview page: open jobs, active companies, jobs found per day for 14 days, your application counts.

---

## Companies (admin)

### GET /api/companies

All companies with their source and open job count. Query `review=true` for ones not yet classified.

### POST /api/companies · admin

Add a company. It starts inactive.

### PATCH /api/companies/:id · admin

Edit a company or its source (`provider`, `boardId`, `careersUrl`, ...).

### PATCH /api/companies/bulk · admin

Change many at once: `{ "ids": [...], "priorityLevel": "High" }`, or `verificationStatus`, or `"deactivate": true`. Up to 200.

### POST /api/companies/:id/verify-source · admin

Prove a board is real before switching it on.

```json
{
  "provider": "greenhouse",
  "boardId": "razorpaysoftwareprivatelimited",
  "evidenceUrl": "https://razorpay.com/jobs",
  "officialPageConfirmed": true
}
```

The evidence link must be on the company's own careers site. The API then fetches live postings and checks one sample job link opens. If all is well the company is marked Verified.

### POST /api/companies/:id/activation · admin

`{ "active": true }` to start syncing a verified company, `false` to stop.

### POST /api/companies/:id/sync · admin

Sync one company now. Returns counts of found, inserted, updated and skipped jobs.

### GET /api/connectors/health · admin

Every source with its last success, last error and latest run.

---

## Admin

### GET /api/admin/users · admin

All users with resume and application counts.

### GET /api/scheduler/runs · admin

The last 30 full syncs with their numbers.

### POST /api/admin/workday-probe · admin

Look for Workday career sites from the server, slowly.

```json
{ "companies": [{ "name": "Adobe", "tenants": ["adobe"] }] }
```

Returns `202`. Up to 60 companies, up to 4 guesses each. It stops by itself if Workday starts refusing.

### GET /api/admin/workday-probe · admin

The result: `{ "hits": [{ "name", "boardId", "indiaJobs" }], "misses": [...], "stoppedEarly": false, "done": true }`.

### PUT /api/settings/matching · admin

Change the threshold and weights for scoring:

```json
{ "threshold": 70, "weights": { "skills": 0.4, "title": 0.25, "experience": 0.15, "location": 0.1, "workMode": 0.1 } }
```

`GET /api/settings/matching` reads them (any user).

---

## Scheduler

### POST /api/scheduler/run

Runs the full sync. Needs a different secret: `Authorization: Bearer <JOB_HUNTER_API_TOKEN>`. Used by the API's own timer and by GitHub Actions. `409` if a sync is already running. Runs in the background.

## Health

### GET /health · GET /api/health

Returns `200` when the API is up. No token needed for `/health`.

---

## Web app routes (not the API)

These live in the Next.js app itself.

| Route | What it does |
| --- | --- |
| `/api/auth/*` | Sign up, sign in, sign out, password (Better Auth) |
| `/api/backend/*` | The proxy described at the top |
| `/api/logo/:domain` | Company logo. Tries Google, then DuckDuckGo, then the site's own favicon. Hits cached 7 days, misses 5 minutes |
| `/api/session/me` | The signed-in user's id, email and role |
