# 0005. Official job boards only, no scraping

Status: Accepted
Date: 2026-12-10, updated 2026-12-12

## Context

LinkedIn and Naukri have the most listings. Their terms forbid automated access, they block bots, and accounts that scrape get banned. Aggregator sites are full of old and repeated listings. Some company boards (Workday) also rate-limit or block automated callers.

## Decision

- Only read public job feeds that companies publish themselves, or an approved search API (Jooble).
- An admin confirms each board is official before it is switched on.
- Never scrape LinkedIn or Naukri. Offer buttons that open the same search there instead.
- Never disguise requests or get around a block. If a board refuses us, we wait or leave it out.

## Consequences

- Every job in the feed is real and current.
- Big companies without a public feed (Google, Microsoft, Flipkart and others) are missing.
- Workday companies only sync when Workday allows it.
