# 0007. Rule-based matching, not AI

Status: Accepted
Date: 2026-12-10

## Context

Every job needs a score for every person after every sync. That is thousands of jobs times every user, every hour. People also want to know why a job scored what it did.

## Decision

A fixed formula: five sub-scores (skills 40%, title 25%, experience 15%, location 10%, work mode 10%) added up, plus hard rules that set the score to 0. Skills come from a fixed list found in the job text at sync time.

## Consequences

- Fast and free. The same input always gives the same score.
- Easy to explain: the app shows matching and missing skills and each sub-score.
- It misses meaning a person would catch (a skill written another way, a role with an unusual title). The skill list has to be kept up to date by hand.
- AI is only used where a person asks for it (resume suggestions).
