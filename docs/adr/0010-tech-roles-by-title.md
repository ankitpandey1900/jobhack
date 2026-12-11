# 0010. Decide tech roles from the job title

Status: Accepted
Date: 2026-12-11

## Context

Boards list every role: sales, HR, finance, warehouse. The app is only for tech and product roles. Boards do not have a reliable department field.

## Decision

Judge from the title with word lists: it must contain a tech word, must not contain a "never tech" word (sales, recruiter, legal), and a "soft" non-tech word (finance, HR) only removes it if it is not clearly a core tech role.

## Consequences

- Simple, fast, easy to test.
- Some edge cases will be wrong either way. They are fixed by adjusting the word lists, with a test for each.
