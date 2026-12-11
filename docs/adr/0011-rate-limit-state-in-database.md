# 0011. Keep rate-limit timers in the database

Status: Accepted
Date: 2026-12-11

## Context

Jooble's free key allows about 100 calls a day. Each employer was limited to one fetch every 12 hours, but that timer lived in memory. Every deploy reset it, so several deploys in a day used up the quota and every Jooble company failed.

## Decision

Store each employer's last fetch time in `SystemSetting` (`jooble:<employer>`). When Jooble answers "too many requests", keep the timer and wait the full 12 hours instead of retrying.

## Consequences

- Deploys no longer burn the quota.
- One small database read and write per Jooble company per sync.
