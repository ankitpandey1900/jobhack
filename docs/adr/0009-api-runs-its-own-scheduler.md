# 0009. The API runs its own hourly sync

Status: Accepted (replaces "GitHub Actions only")
Date: 2026-12-11

## Context

The hourly sync was started only by a GitHub Actions schedule. GitHub skipped hours in a row (gaps of 1.5 to 8 hours were seen). Also, a deploy in the middle of a sync left it marked "running", which blocked every later run for 30 minutes.

## Decision

- The API checks every 5 minutes. If no sync started in the last hour, it starts one.
- A run still marked "running" after 15 minutes is treated as dead and replaced.
- GitHub Actions stays as a backup. Only one sync can run at a time, so the two cannot clash.

## Consequences

- Syncs run on time without depending on GitHub.
- If the API is down, nothing syncs, but then nothing else works either.
- With more than one API instance, each would try to start a sync. The database lock still allows only one.
