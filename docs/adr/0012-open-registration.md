# 0012. Open registration, no invite codes

Status: Accepted
Date: 2026-12-11

## Context

The first version was going to use invite codes or a fixed email domain to keep it private. In practice that only got in the way of friends signing up.

## Decision

Anyone with the link can register with email and password. Invite codes are supported in code but switched off. Email verification is off for now.

## Consequences

- Sharing the app is just sharing the link.
- Anyone who finds the link can sign up. Accounts only ever see their own data, and the admin can ban a user.
- With email verification off, password reset by email does not work. The admin resets passwords by hand.
