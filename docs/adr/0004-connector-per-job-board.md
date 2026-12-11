# 0004. One connector per job board

Status: Accepted
Date: 2026-12-10

## Context

Companies use different job board systems: Greenhouse, Lever, Ashby, SmartRecruiters, Workday, and a few run their own. Each returns a different format.

## Decision

Each board gets one connector file that returns the same shape (`NormalizedJob`). The sync, dedupe, matching and alerts only ever see that shape. A company record says which connector and board id to use.

## Consequences

- Adding a new board is one file plus a line in the connector list.
- A bug in one connector cannot break the others.
- Some boards give less information (no experience, no work mode). The rest of the app treats missing values as "unknown", not as a mismatch.
