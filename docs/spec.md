# Product spec

## The problem

Looking for a tech job in India means checking a lot of places. Company career pages, LinkedIn, Naukri, WhatsApp groups. Most listings are old, repeated, or not even tech roles. You lose track of where you applied, and you forget to follow up.

I wanted one place that:

1. shows real, current openings from the companies themselves,
2. puts the ones that fit me at the top,
3. tells me when a good one appears,
4. and keeps track of what I did about it.

## Who it is for

A small group of friends, mostly engineers, data people and product managers in India, with 0 to 15 years of experience. They are comfortable with the web, use Telegram, and mostly look at Bengaluru, Hyderabad, Pune, Gurugram, Chennai, Mumbai and remote roles.

It is not built for recruiters, companies or the general public.

## Goals

- Every job in the feed is a real, open posting from the company's own job board.
- A person can go from signing up to seeing ranked matches in under 5 minutes.
- Good new jobs reach the person on Telegram within about an hour of being posted.
- A person always knows the state of every job they are interested in.

## Non-goals

These are left out on purpose.

- **Applying automatically.** Application forms differ, many have CAPTCHAs, and wrong answers hurt the candidate. The app prepares everything, but the person submits. See [ADR 0006](adr/0006-assisted-apply-not-auto-apply.md).
- **Scraping LinkedIn, Naukri or other job sites.** Their terms forbid it and accounts get banned. There are buttons that open the same search on those sites instead. See [ADR 0005](adr/0005-official-boards-only.md).
- **Getting around blocks.** If a job board refuses or rate-limits us, we wait. We do not disguise requests.
- **Non-tech roles.** Sales, HR, finance and similar roles are filtered out.
- **A public product.** No payments, no teams, no single sign-on.

## Requirements

### Accounts

- R1. Anyone with the link can register with email and password (at least 12 characters).
- R2. One admin account can manage companies and see all users.
- R3. A person can delete their account and all their data.
- R4. One person can never see another person's profile, resumes, matches, applications or settings.

### Profile and resume

- R5. A person sets the roles, cities, work modes, experience range and skills they want.
- R6. A person uploads a resume (PDF or DOCX, up to 8 MB). The app reads name, contact details and skills from it.
- R7. The person checks and corrects what was read before it is used. Unchecked resumes are never used for matching.
- R8. A person can store phone, headline, notice period and current and expected pay for quick applying.

### Finding jobs

- R9. The app reads the job boards of every verified company every hour.
- R10. A company is only shown once an admin has confirmed its board is official and working.
- R11. Only tech and product roles are kept, judged from the job title.
- R12. The same posting is never stored twice. Postings repeated with the same company, title, places and experience are shown once.
- R13. A job that disappears from its board is marked closed. A board that fails or returns nothing closes nothing.

### Matching

- R14. Every open job gets a score from 0 to 100 for every person, from skills, title, experience, location and work mode.
- R15. A job that breaks a hard rule (wrong role, wrong city, wrong work mode, experience out of range) scores 0 and is not shown as a match.
- R16. The default bar for a "match" is 70. The admin can change the bar and the weights.
- R17. Each match shows which of the person's skills fit and which are missing.

### Jobs page

- R18. Search by text, city, India only, work mode, product or services company, and maximum experience.
- R19. Sort by best match or newest.
- R20. Mark jobs found since the person's last visit as "New".
- R21. Offer "Search on LinkedIn" and "Search on Naukri" with the same search filled in.
- R22. Save a search to get alerts for it.

### Applying

- R23. "Apply" opens the job on the company's own site. When the person comes back, ask "Did you apply?" and record it if yes.
- R24. An apply pack shows the person's details with copy buttons and a short cover note template.
- R25. A tailored resume draft can be prepared for a job, edited, and downloaded as DOCX.
- R26. AI suggestions (Groq) are optional and only run after the person agrees to share their resume, every time.

### Tracking

- R27. Applications move through Discovered, Saved, Shortlisted, Application prepared, Applied, Assessment, Interview, Offer, Rejected, Withdrawn.
- R28. Adding a job again never moves it back to an earlier stage.
- R29. Every status change is recorded with its date.
- R30. Notes, dates and files can be attached to an application.

### Alerts

- R31. A person can connect Telegram with one click, without finding a chat id.
- R32. Instant alerts for new jobs above the person's own minimum score (default 85), or a daily or weekly digest.
- R33. Saved-search alerts list new jobs that fit the search, once per job.
- R34. One reminder to follow up 7 to 30 days after applying, if still at Applied.
- R35. The same alert is never sent twice.

### Admin

- R36. The admin can add companies, set their board, verify the board and switch syncing on and off.
- R37. The admin sees sync health: when the last sync ran, which companies are behind, and which failed.
- R38. Sync health is only visible to the admin.

## Quality targets

| Area | Target |
| --- | --- |
| Freshness | New postings appear within about an hour |
| Sync time | Full sync of about 110 companies in under 5 minutes |
| Page speed | Jobs page answers in under 3 seconds for normal use |
| Reliability | A failed board or a crash never deletes jobs or loses applications |
| Privacy | Resume text only leaves the server when the person asks for AI suggestions |
| Accessibility | Works with a keyboard, readable on a phone |

## Known gaps

- Email verification is off, so "forgot password" by email does not work yet. The admin resets passwords.
- Big companies without a public job feed (Google, Microsoft, Flipkart and others) are not in the feed.
- Workday sometimes refuses our requests. Those companies only sync when it lets us.
- Built for one server. Rate limits live in memory.

## Current numbers (12 December 2026)

- 248 companies in the registry, 110 verified and syncing
- About 7,200 open tech roles
- Sources: Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Amazon, Jooble
