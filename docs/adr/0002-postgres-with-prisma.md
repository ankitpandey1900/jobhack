# 0002. One PostgreSQL database through Prisma

Status: Accepted
Date: 2026-12-10

## Context

The data is relational: users have applications, applications point at jobs, jobs belong to companies. I need unique rules (one application per person per job, one posting per board id) and transactions.

## Decision

PostgreSQL, hosted on Supabase, accessed only through Prisma. Schema changes are Prisma migrations kept in the repository.

## Consequences

- Types come from the schema, so most query mistakes show up when compiling.
- Unique constraints do real work: they stop duplicate jobs, duplicate applications and duplicate alerts.
- Supabase's connection pooler drops very large queries, so big reads and writes are done in pages.
- Free Supabase projects pause when idle. A paid plan is needed for steady use.
