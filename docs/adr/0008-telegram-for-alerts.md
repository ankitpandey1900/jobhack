# 0008. Telegram for alerts

Status: Accepted
Date: 2026-12-11

## Context

Alerts need to reach people quickly on their phones. Email needs a paid sender, domain setup, and often lands in spam. WhatsApp's business API needs approval and costs money per message.

## Decision

A Telegram bot. People connect with one click: the app gives a one-time link, the person presses Start, and the app finds that message to learn their chat id.

## Consequences

- Free, instant, works on every phone.
- People without Telegram get no alerts (the app still works without it).
- The bot token is a secret; anyone with it can send as the bot.
