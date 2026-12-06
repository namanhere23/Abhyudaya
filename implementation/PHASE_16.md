# Phase 16 — Gamification for athletes and coaches

**Priority:** P1 · **Depends on:** P10, P15
**Owned paths:** `apps/api/src/modules/gamification/**`, `packages/core/src/gamification/**`,
`apps/web/src/features/gamification/**`, `apps/mobile/src/screens/gamification/**`

## Objective and scope
An engaging, polished, **fair** gamification layer: badges, milestones, personal records, levels,
improvement streaks, leaderboards and "distance to the next record" insights for athletes; achievements,
milestones, badges and a safeguarded leaderboard for coaches. Every rule is data in the database.

## Features implemented
* **Rule engine** (`@khel/core/gamification`): JSON criteria evaluated against an athlete/coach fact
  snapshot, e.g. `{ "all": [{ "fact": "metric.speed.score", "op": ">=", "value": 75 }] }`, `{ "fact":
  "streak.improvement", "op": ">=", "value": 3 }`, `{ "fact": "attendance.rate4w", ... }`. Operators: >=, <=,
  ==, in, between, all/any/not. Awards are idempotent (unique per definition × subject × period).
* **Badge definitions** (reference seed, editable): tiers bronze/silver/gold, icon, en/hi names,
  description, criteria, subject type (athlete/coach), repeatable flag.
* **Milestones**: first assessment, 10 sessions, benchmark reached (district/state/national), goal
  completed, verified competition medal …
* **Personal records**: detected per test from verified/valid results (direction-aware); PR feed.
* **Performance levels**: XP from configurable events (session attended, PR, badge, goal) → levels from
  `level_definitions` (thresholds and names in en/hi).
* **Improvement streaks**: consecutive cycles with improvement in composite/metrics; attendance streaks.
* **Leaderboards** (`leaderboard_definitions`): scope (district/state/division/institution), sport, event/test
  or metric, age category, sex, period; scoring transparent (shown with formula); safeguards — same age
  category + sex + event only, verified/valid results only, minimum participants (config), maturity/RAQ
  context badges, athletes see first names + initials of others or anonymised per config, ties shared.
* **Insights**: "You are just 0.90 s away from the district record", distance to next benchmark level,
  comparison with category best (percentile and gap), computed from `records` and `benchmarks`.
* **Coach gamification**: achievements (e.g. "5 athletes reached state benchmark", "100% attendance
  logging for 8 weeks", "development plan completed"), milestones, badges, context-adjusted coach
  leaderboard (Development Index posterior mean, thresholds, interval shown) with visibility per D5.
* Web hub: athlete gamification page (level ring, XP bar, badge cabinet with locked/unlocked states,
  PR timeline, streak flame, leaderboards with filters, record-distance cards) and coach achievements page.
* Mobile: same, optimised for phone.

## Detailed tasks
See IMPLEMENTATION_PLAN P16-T01…T08.

## Tests
* **Unit:** rule evaluation operators; idempotent awarding; PR detection with lower-is-better; level
  thresholds; streak counting; leaderboard filters exclude other age categories/sexes and unverified results;
  minimum participants hides board; record distance message formatting in en/hi.
* **API:** awards created by analytics run; leaderboard endpoint respects filters and scope; coach board
  visibility config respected (coach sees own rank only by default).
* **Component:** badge cabinet, leaderboard table, record-distance card.

## Acceptance criteria
All gamification behaviour changes by editing data only; no unfair cross-category comparisons (tested).

## Completion checklist
- [ ] T01 rule engine  - [ ] T02 PRs/levels/streaks  - [ ] T03 leaderboards  - [ ] T04 insights
- [ ] T05 coach gamification  - [ ] T06 web  - [ ] T07 mobile  - [ ] T08 tests green

## Known issues and next steps
* Coach leaderboards deviate from PRD FR-COA-07 by explicit brief request; safeguards per decision D5.
