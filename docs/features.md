# Features

This page walks through every feature: what the person sees, and what happens underneath. Each one has a small diagram.

Contents

1. [Sign up and profile](#sign-up-and-profile)
2. [Resume upload and review](#resume-upload-and-review)
3. [Job sync](#job-sync)
4. [Tech filter and duplicate merge](#tech-filter-and-duplicate-merge)
5. [Matching](#matching)
6. [Jobs page](#jobs-page)
7. [Apply flow and apply pack](#apply-flow-and-apply-pack)
8. [Tailored resume and AI suggestions](#tailored-resume-and-ai-suggestions)
9. [Application tracker](#application-tracker)
10. [Telegram connection](#telegram-connection)
11. [Job alerts and digests](#job-alerts-and-digests)
12. [Saved searches](#saved-searches)
13. [Follow-up reminders](#follow-up-reminders)
14. [Overview page](#overview-page)
15. [Company registry and verification (admin)](#company-registry-and-verification-admin)
16. [Sync health (admin)](#sync-health-admin)
17. [Scheduler](#scheduler)
18. [Company logos](#company-logos)

---

## Sign up and profile

**What you see.** Register with email and password, sign in, then fill in the Profile page: roles you want, cities, work modes, experience range, skills, and application details (phone, notice period, pay).

```mermaid
flowchart LR
    A[Register] --> B[Sign in] --> C[Profile:<br/>roles, cities, skills] --> D[Matches are<br/>calculated] --> E[Jobs page shows<br/>best matches]
```

**Underneath.**

- Sign-up and sign-in are handled by Better Auth inside the web app. Passwords must be at least 12 characters and are stored hashed. A session lasts 30 days.
- The address in `INITIAL_ADMIN_EMAIL` becomes the admin. Everyone else is a normal user.
- Saving the profile writes `UserProfile` and `UserSkill`, then starts a match recalculation in the background (see [Matching](#matching)).
- Deleting the account (Settings, type DELETE) removes the user and every personal row with them.

---

## Resume upload and review

**What you see.** Upload a PDF or Word file. The app shows what it read: name, email, phone, skills, experience. You fix anything wrong and confirm.

```mermaid
flowchart LR
    U[Upload PDF / DOCX] --> C{Real PDF or DOCX?<br/>under 8 MB?}
    C -- no --> X[Refused]
    C -- yes --> T[Read the text]
    T --> F[Pick out name, email,<br/>phone, skills]
    F --> R[You check and fix]
    R --> S[Saved as reviewed]
    S --> M[Used for matching]
```

**Underneath.**

- The file type is checked from the file's first bytes, not just the name, so a renamed file is refused.
- Text comes out with `pdf-parse` (PDF) or `mammoth` (DOCX).
- Email and Indian phone numbers are found with simple patterns. Skills are found by looking for a fixed list of known skills in the text.
- The file is saved on the server disk (`RESUME_STORAGE_DIR`), never in a public folder. Only the owner can download it.
- Only a resume with `reviewedAt` set is used. The skills from the newest reviewed resume are added to the skills typed in the profile.

---

## Job sync

**What you see.** Nothing directly. New jobs simply appear every hour.

```mermaid
flowchart TD
    A[For each verified company] --> B[Ask its job board]
    B --> C{Answer OK?}
    C -- no --> E[Record the error.<br/>Change nothing.]
    C -- yes --> D[Turn every posting into<br/>the same shape]
    D --> F[Keep tech titles only]
    F --> G[Drop exact repeats]
    G --> H[New? insert.<br/>Changed? update.<br/>Same? skip.]
    H --> I[Find skills in each job]
    I --> J{Full, clean answer<br/>with jobs in it?}
    J -- yes --> K[Close jobs that<br/>are no longer listed]
    J -- no --> L[Close nothing]
```

**Underneath.**

- Each company has one `JobSource`: which board (`provider`) and its id there (`boardId`).
- Each board has its own connector file. All connectors return the same fields, so the rest of the sync does not care where a job came from.
- A posting is identified by `source` + `sourceId`. If we have seen it, we only update it when something actually changed.
- Skills are extracted once here and stored in `JobSkill`, so matching never needs to read the long descriptions again.
- A company's jobs are closed only after a complete, successful fetch that had jobs and no broken records. An empty answer usually means the board is down, not that everyone stopped hiring.
- Jooble and Amazon only return their newest postings. A job missing from them is closed only once it is a month old.
- Jooble's free plan allows about 100 calls a day, so each employer is fetched at most every 12 hours. That time is kept in `SystemSetting` so a deploy does not reset it. If Jooble says "too many requests" we wait the full 12 hours.
- Every company sync is recorded in `IngestionRun` with counts and timing.

---

## Tech filter and duplicate merge

**What you see.** No sales, HR or finance roles. No list full of the same job copied for ten cities with the same text.

```mermaid
flowchart LR
    T[Job title] --> A{Has a tech word?<br/>engineer, data, devops...}
    A -- no --> X[Drop]
    A -- yes --> B{Has a never-tech word?<br/>sales, recruiter, legal...}
    B -- yes --> X
    B -- no --> C{Clearly a core tech role?<br/>software, SRE, data engineer...}
    C -- yes --> K[Keep]
    C -- no --> D{Has a soft non-tech word?<br/>finance, HR, audit...}
    D -- yes --> X
    D -- no --> K
```

**Underneath.**

- The filter is in `src/domain/techRoles.ts`. It only looks at the title, because boards do not have a reliable "department" field.
- "Sales Engineer" is dropped. "Software Engineer, Payments Finance" is kept.
- Duplicates are merged twice:
  1. At sync, the same `sourceId` from one board is stored once.
  2. In lists and alerts, postings with the same company, title, set of places and minimum experience are shown once (`src/domain/jobDedupe.ts`). About 3% of open jobs were repeats like this.

---

## Matching

**What you see.** A percentage on every job, and which of your skills fit and which are missing.

```mermaid
flowchart LR
    P[Your profile<br/>and resume skills] --> S
    J[A job] --> S[Five sub-scores]
    S --> W[Weighted total<br/>0 to 100]
    W --> H{Breaks a hard rule?}
    H -- yes --> Z[Score 0, not shown]
    H -- no --> R[Stored and shown<br/>if 70 or more]
```

**The five sub-scores**

| Part | Weight | How it is scored |
| --- | --- | --- |
| Skills | 40% | Share of the job's skills you have. 50 if the job lists none |
| Title | 25% | 100 if one of your roles appears in the title (or the other way round), else 0 |
| Experience | 15% | 100 if the ranges overlap, 60 if the job does not say, 0 if they do not overlap |
| Location | 10% | 100 if a city matches (Bangalore = Bengaluru), 50 if either side has none, else 0 |
| Work mode | 10% | 100 if it matches, 60 if the job does not say, 0 if it clashes |

**Hard rules** (score becomes 0): the company is not verified and active, the title does not match any of your roles, the experience is out of your range, the city does not match, or the work mode clashes. A rule only applies if you set that preference.

**Example.** You want "Data Engineer" in Bengaluru, Hybrid, 3 to 8 years, and know SQL and Python. A "Senior Data Engineer" job in Bengaluru, Hybrid, 4 to 7 years, asking for SQL, Python and Airflow:

```
skills      2 of 3 = 67   x 0.40 = 26.7
title       100           x 0.25 = 25.0
experience  100           x 0.15 = 15.0
location    100           x 0.10 = 10.0
work mode   100           x 0.10 = 10.0
                                   -----
                                    87
```

**Underneath.**

- Done in `src/domain/matching.ts`. It is plain arithmetic, so the same input always gives the same score.
- Your matches are recalculated after every sync and whenever you save your profile or confirm a resume. All your old rows are replaced in one transaction.
- Jobs are read in pages of 2,000 and scores written in batches of 1,000, because the hosted database drops very large queries.
- The admin can change the threshold and weights in `SystemSetting` key `matching`.

---

## Jobs page

**What you see.** A search box and filters, a list of jobs, and a detail panel. Tabs for best matches and all jobs.

```mermaid
flowchart TD
    F[Filters: text, city, India,<br/>work mode, product/services,<br/>max experience] --> Q{Best matches tab?}
    Q -- yes --> M[Your scored jobs,<br/>best first]
    Q -- no --> N[Newest jobs]
    M --> D[Merge duplicates]
    N --> D
    D --> L[Show up to 100]
```

**Underneath.**

- Filters run in the database, so they cover every job, not just the first few hundred.
- Best matches come from `JobMatch`, highest score first, up to 600. If your matches are not ready yet (for example right after signing up), you get the newest jobs instead and a note saying so.
- **New tag.** A job is "New" if it was found after your previous visit. A visit ends after 30 quiet minutes. This is stored in your browser, not on the server.
- **Search on LinkedIn / Naukri.** Two buttons open the same search on those sites in a new tab. Nothing is fetched from them.
- **Save this search** turns the current filters into a [saved search](#saved-searches).
- Company logos load only when the card is near the screen.
- While data loads you see grey placeholder rows instead of a spinner.

---

## Apply flow and apply pack

**What you see.** "Apply" opens the job on the company's site. When you come back, the app asks "Did you apply?". The apply pack shows your details ready to copy.

```mermaid
sequenceDiagram
    participant P as You
    participant J as JobHack
    participant C as Company site
    P->>J: Press Apply
    J->>J: Remember this job
    J->>C: Open the job page in a new tab
    P->>C: Fill the form, submit
    P->>J: Come back
    J->>P: Did you apply?
    P->>J: Yes
    J->>J: Track it as Applied, set the date
```

**Underneath.**

- The pending job is kept in the browser. Answering "Yes" calls `POST /api/applications` with status `Applied`. "No" just forgets it.
- If the job was already further along (say Interview), it stays there. Status never moves backwards from this.
- **Apply pack** is built from your profile: name, email, phone, headline, notice period, current and expected pay, and a short cover note template using the job title and company. Every row has a Copy button. On a computer it is in the job detail panel. On a phone it opens from the card's menu as a bottom sheet.
- The app never fills in or submits the company's form. See [ADR 0006](adr/0006-assisted-apply-not-auto-apply.md).

---

## Tailored resume and AI suggestions

**What you see.** "Prepare" on a job makes a resume draft for it. You can edit it, ask the AI for suggestions, and download it as a Word file.

```mermaid
flowchart LR
    R[Your reviewed resume] --> T[Compare with<br/>the job's skills]
    J[Job description] --> T
    T --> D[Draft:<br/>relevant lines highlighted,<br/>missing skills listed]
    D --> E[You edit]
    E --> X[Download DOCX]
    E -. only if you agree .-> G[Groq suggestions]
    G -.-> E
```

**Underneath.**

- The local draft (`src/domain/resumeTailoring.ts`) does not use AI. It finds lines in your resume that mention the job's skills, highlights them, and lists the job's skills your resume does not show. Your original resume is never changed.
- Preparing a draft moves the application to "Application prepared".
- AI suggestions are optional. You must tick "share my resume with Groq" each time. Only then are your resume text and the job description sent to Groq. Suggestions are shown, not saved. The prompt tells the model not to invent experience, but you should still check every line.
- The DOCX file is generated on the server with the `docx` library.

---

## Application tracker

**What you see.** A board with a column per stage. Each card opens a detail page with notes, dates, files and history.

```mermaid
stateDiagram-v2
    [*] --> Discovered
    Discovered --> Saved
    Saved --> Shortlisted
    Shortlisted --> ApplicationPrepared
    ApplicationPrepared --> Applied
    Applied --> Assessment
    Assessment --> Interview
    Applied --> Interview
    Interview --> Offer
    Discovered --> Rejected
    Applied --> Rejected
    Interview --> Rejected
    Applied --> Withdrawn
    Offer --> [*]
```

(Rejected and Withdrawn can happen from any stage. Only a few arrows are drawn to keep it readable.)

**Underneath.**

- One `Application` per person and job.
- Every status change adds a row to `ApplicationHistory`.
- "Add to tracker" or "Applied" never pulls a job back to an earlier stage (`keepFurtherStatus` in `src/domain/applications.ts`).
- Files attached to an application are stored on disk like resumes, up to 8 MB, PDF or DOCX.

---

## Telegram connection

**What you see.** In Settings, press "Connect Telegram". Telegram opens the JobHack bot. Press Start. Back in the app, it says connected.

```mermaid
sequenceDiagram
    participant P as You
    participant A as JobHack
    participant T as Telegram bot
    P->>A: Connect Telegram
    A->>A: Make a one-time code
    A-->>P: Link t.me/bot?start=code
    P->>T: Press Start (sends the code)
    P->>A: Back in the app
    A->>T: Any recent messages with my code?
    T-->>A: Yes, from chat 12345
    A->>A: Save chat 12345 for you
    A->>T: Send "Connected"
```

**Underneath.**

- The one-time code is stored in `Verification` and expires.
- Nobody has to find their chat id. The app reads the bot's recent messages and looks for the code.
- "Send test" sends a message to check it works.

---

## Job alerts and digests

**What you see.** Telegram messages with new jobs that match you well, either one per job (instant) or one summary a day or week.

```mermaid
flowchart TD
    S[Sync finished] --> P{Telegram connected<br/>and alerts on?}
    P -- no --> X[Nothing]
    P -- yes --> F{Instant or digest?}
    F -- instant --> I[New jobs from this sync<br/>with score ≥ your minimum]
    F -- digest --> H{Is it the digest hour?<br/>default 08:30 IST}
    H -- no --> X
    H -- yes --> D[All matching jobs found<br/>in the last day or week]
    I --> L{Already sent?}
    D --> L
    L -- yes --> X
    L -- no --> M[Send, then remember it]
```

**Underneath.**

- Your minimum score is separate from the 70 match bar. It defaults to 85 so alerts stay rare and good.
- A digest lists up to 30 jobs.
- Every message has a unique key in `NotificationLog`. The row is written first; if Telegram fails, the row is removed so it is tried again next hour. This is how the same alert is never sent twice.

---

## Saved searches

**What you see.** "Save this search" on the Jobs page. Later, a Telegram message when new jobs fit that search. Manage them in Settings.

```mermaid
flowchart LR
    S[Sync inserts new jobs] --> F[For each saved search]
    F --> M[Which new jobs fit<br/>the filters?]
    M --> D[Merge duplicates]
    D --> N{Any not sent yet?}
    N -- no --> X[Nothing]
    N -- yes --> T[One message per search,<br/>up to 10 jobs listed]
```

**Underneath.**

- Only jobs inserted in this sync are checked, so saving a search never floods you with old jobs.
- The filters are the same as the Jobs page and use the same database query.
- Up to 10 saved searches per person.
- Each job is remembered per search (`search:<searchId>:<jobId>`) after the message is sent.

---

## Follow-up reminders

**What you see.** One Telegram message listing applications where it might be worth following up.

```mermaid
flowchart LR
    S[Each hourly sync] --> Q[Your applications still<br/>at Applied, applied 7 to 30 days ago]
    Q --> N{Reminded before?}
    N -- yes --> X[Skip]
    N -- no --> M[One message listing them]
```

**Underneath.**

- Only the 7 to 30 day window counts, so it never digs up very old applications.
- Each application is reminded at most once (`followup:<applicationId>`).
- Needs Telegram connected and alerts on.

---

## Overview page

**What you see.** A first page with counts: open tech jobs, companies, jobs found per day over two weeks, and your applications by stage. Follow-ups due soon are listed.

**Underneath.** `GET /api/stats` and `GET /api/reminders`. Grey placeholders show while loading.

---

## Company registry and verification (admin)

**What you see.** Admin → Companies: every company, its board, status, open roles, and buttons to verify, sync, or switch it on and off.

```mermaid
flowchart LR
    A[Add company<br/>inactive, unverified] --> B[Find its board link<br/>on its own careers page]
    B --> C[Verify source]
    C --> D{Evidence link on the<br/>company's own site?<br/>Live jobs come back?<br/>A sample job opens?}
    D -- no --> X[Stays unverified]
    D -- yes --> V[Verified]
    V --> E[Switch on]
    E --> S[Synced every hour]
```

**Underneath.**

- A company only appears in the feed when it is active, eligible, classified, verified, and its source is active. All five.
- The verify step checks the evidence link is on the company's careers domain, fetches real postings, and opens one sample job link. The admin still confirms they saw the link on the official page; the app does not prove that part.
- Companies with no public job feed stay unverified rather than being shown empty.

---

## Sync health (admin)

**What you see.** On Admin → Companies, a card: "Last sync 8 min ago", a list of companies not synced in over 3 hours, and companies whose last sync failed with the reason. It turns red and says "Stalled" if nothing has synced for over 2 hours.

**Underneath.**

- Worked out in the browser from the company list already loaded (`src/domain/syncHealth.ts`). No extra API call.
- Only admins can open this page. Normal users never see sync errors.

---

## Scheduler

**What you see.** Nothing. Jobs stay fresh.

```mermaid
flowchart TD
    T[Every 5 minutes<br/>inside the API] --> Q{Last sync over 1 hour ago?<br/>or a stuck run over 15 min?}
    Q -- no --> W[Wait]
    Q -- yes --> R[Start a sync]
    G[GitHub Actions<br/>every hour, backup] --> R
    R --> L{Already running?}
    L -- yes --> X[Refused, 409]
    L -- no --> S[Full sync]
```

**Underneath.**

- The API's own timer is the main trigger. GitHub's scheduled jobs sometimes skip hours, so they are only a backup.
- A sync row marked `running` is the lock. If the API restarts mid-sync, that row would block everything, so a run older than 15 minutes is treated as dead and replaced.
- The sync endpoint uses its own secret, separate from the one the web app uses.

---

## Company logos

**What you see.** A small logo on every job card, or the company's initials if none is found.

```mermaid
flowchart LR
    R[Logo for tcs.com] --> G{Google has it?}
    G -- yes --> OK[Show it, cache 7 days]
    G -- no --> D{DuckDuckGo has it?}
    D -- yes --> OK
    D -- no --> F{tcs.com/favicon.ico?}
    F -- yes --> OK
    F -- no --> I[Initials, retry in 5 minutes]
```

**Underneath.**

- Served by `/api/logo/:domain` in the web app. Only image responses under 200 KB are accepted.
- A miss is cached for only a few minutes, so a logo that was briefly unavailable comes back soon.
