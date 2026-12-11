# 0003. Sign-in in the web app, API behind a proxy

Status: Accepted
Date: 2026-12-13

## Context

Several people now use the app, so every request must be tied to a person and nobody may see another person's data. The session cookie belongs to the website, not to the API's domain.

## Decision

- Better Auth runs inside the web app and stores sessions in PostgreSQL.
- The browser calls `/api/backend/...` on the web app. The proxy checks the session against the database, then calls the API with a secret bearer token and the user's id.
- The API refuses any call without the token, and filters every personal query by that user id.
- Admin actions re-check the role in the database.

## Consequences

- The API is never usable straight from the internet.
- One place to get identity right (the proxy), and one rule in the API (always filter by user id).
- If the bearer token leaks, someone could act as any user. It must be rotated like a password.
