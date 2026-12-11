# 0006. Assisted apply, not auto-apply

Status: Accepted
Date: 2026-12-14

## Context

Friends asked for automatic applying. Application forms are all different, many have CAPTCHAs, many ask questions only the person can answer, and a wrong automatic answer can cost someone the job. Automating it would also break most sites' terms.

## Decision

The app does everything up to the submit button and stops:

- the apply pack has all details ready to copy,
- a tailored resume draft can be prepared,
- "Apply" opens the real page, and on return the app asks "Did you apply?" and records it,
- a reminder comes a week later.

## Consequences

- No risk of wrong answers or banned accounts.
- Applying still takes the person a few minutes per job.
