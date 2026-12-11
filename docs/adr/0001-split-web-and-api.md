# 0001. Separate web app and API

Status: Accepted
Date: 2026-12-10

## Context

The app needs pages people use and a backend that reads job boards every hour. A full sync takes a few minutes. Vercel is the easiest place to host a Next.js app, but it stops server requests after a short time and does not run background jobs.

## Decision

Two apps in one repository:

- a Next.js web app on Vercel for pages and sign-in,
- a Fastify API on Railway for everything else, including the hourly sync.

The web app forwards API calls through a small proxy route.

## Consequences

- Long syncs and file storage work, because Railway runs a normal server with a disk.
- Two deploys instead of one, and two sets of environment variables to keep in step.
- One extra network hop per request. Fine at this size.
