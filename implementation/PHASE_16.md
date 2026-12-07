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

## Differences from the plan
* **One daily run.** `GamificationRunner` (`apps/api/src/modules/gamification/runner.ts`) runs after the full analytics run and the coach review, because coach badges read the shared Development Index. `POST /gamification/run` (`analytics.run`) runs it on demand. Each step is idempotent, so a second run on the same day writes nothing:
  * personal records, inserted against a unique (athlete, test, result) key; a record whose result stops counting is soft-deleted;
  * platform records;
  * facts for every active athlete and coach, built in bulk SQL (`facts.ts`);
  * streaks, upserted, with the best value never lowered;
  * badge awards, unique per badge, subject and period key (`once`, `season:<start>`, `cycle:<end>`);
  * XP, one ledger row per event (unique source and source id), dated when the event happened.
* **Counted results.** Records, PRs and test boards use only valid, not superseded results. An exceptional result counts once verified. Values are the derived adjusted value (hand-timing adjustment included), or the raw value adjusted with `adjustForMethod`. Growth tests (height, weight) never make records.
* **Platform records.** The `records` table had no data source. The run now rebuilds rows with `source = 'platform'`: the best counted result per institution, district and state (`gamification.engine.recordScopes`) × test × age category × sex, once at least `recordMinEntrants` (3) athletes take part. Records from other sources (federation, national) are kept as entered and also appear in insights.
* **Benchmark badges.** `benchmark.reached.<level>` counts metric scores at or above the level's score in `benchmarks.policy.metricLevels`. Single-test percentiles are left out: with a dozen tests, one test at p97 by chance is common, and counting it made the state and national badges too easy in the demo data.
* **Notifications.** New badges are notified (`badge_awarded`, en/hi) to the athlete's own account and to coaches. The scheduler notifies only once XP rows already exist, so the first back-filling run does not send hundreds of messages. The on-demand run always notifies.
* **Leaderboards.** The plan listed division boards; the seeded boards use institution, district and state, and the scope is data (`leaderboard_definitions.scope_levels`).
  * An athlete's board is always their own sport, age category and sex, in their own institution or district; a `scopeId` they send is ignored.
  * Staff must choose a sport, an age category (from `benchmarks.policy.ageCategories`, returned by `GET /leaderboards`) and a sex. Without them the API answers 422.
  * Names outside the viewer's `athletes.view` scope show as first name and initial. Context badges show the relative-age quarter and maturity category from the latest talent signals.
  * The top `boardTop` (20) rows are shown, plus the viewer's own row when it is lower.
* **Coach boards (D5).** With `gamification.coach_leaderboard_visibility = officials_and_self`, a coach sees only their own rank and the anonymous, sorted values of the others. Officials with `coach_dev.view` see the board. The Development Index board ranks the latest shared index estimates with their intervals and leaves out "Not enough data" coaches.
* **Insights.** Insights give, per test, the athlete's best this season, the gap to each institution, district, state and national record of their age category and sex, and their percentile and gap within their district category. The gap to the next benchmark level is already on the athlete profile (Phase 10), so it is not repeated here.
* **Web location.** The pages are in `apps/web/src/features/gamification/`. The routes are:
  * `/achievements` (own hub, leaderboards, records);
  * `/athletes/:id/achievements`;
  * `/coaches/:id/achievements`.
  The athlete and coach profiles link to them. The level ring uses the existing `ProgressRing`. The badge cabinet groups badges by category, with locked badges showing progress for single "at least" criteria.
* **Mobile.** `screens/gamification/AchievementsScreen.tsx`, with logic in `lib/gamification.ts`, is opened from More. It shows level and XP, the latest badges, the locked badges closest to being earned, streaks, PRs, record distances and the user's place on their first board. All of it is cached for offline reading. The full cabinet and every leaderboard are on the web.

## Tests
* 613 passed / 0 failed (`pnpm test`, 81 files). `pnpm typecheck` and `pnpm lint` are clean.
* New this phase (34 tests):
  * Core: 10 tests. Covered:
    * every operator, including nested all/any/not, and missing facts;
    * criteria validation;
    * period keys per season and cycle;
    * PR detection for higher- and lower-is-better, where a tie is not a record;
    * level thresholds and progress;
    * improvement and attendance streaks, where sick days and competitions do not break a streak;
    * board eligibility (other categories, invalid, superseded, unverified and exceptional results excluded);
    * shared ranks after rounding;
    * initials, percentile rank and distance to a target.
  * API: 13 tests. Covered:
    * every seeded badge criterion is valid;
    * the run creates awards, PRs, streaks, XP and platform records, and a second run writes nothing;
    * a platform record equals the holder's best counted result;
    * a new badge notifies the athlete with a link to `/achievements`;
    * the athlete profile: level matching `levelFor`, locked progress, streaks, PRs, marking as seen;
    * profile scope: 404 outside scope, 403 for marking someone else's badges seen;
    * coach achievements: own only, 403 for another coach and for athletes;
    * board lists by viewer;
    * the athlete board: own category and district, initials for others, shared ranks, a `scopeId` that is ignored;
    * staff must choose a category (422) and see names in scope;
    * a hidden board below the minimum;
    * coach board visibility (D5);
    * record insights with initials, and 404 for another athlete.
  * api-client: 1 test (URLs and methods).
  * Web: 6 tests. Covered:
    * level, XP, streaks, PR timeline, badge cabinet with locked progress, and marking as seen;
    * the athlete board with ties, context, formula and no category pickers;
    * record-distance lines in English and Hindi;
    * the hidden-board message;
    * staff choosing a category before a board loads;
    * a coach's own-rank view.
  * Mobile: 4 tests. Covered:
    * load and cache, the offline fallback, the no-hub case and an unavailable board;
    * the badge summary;
    * the board place;
    * the record wording key.
* A run on the test seed (scale 0.15: 198 athletes, 66 coaches) took about 15 s for two runs. It gave 5,012 personal-record rows, 663 platform records, 1,667 awards and 14,378 XP rows. The most common awards were First Steps and PR Breaker (198 each), PR Machine (155), District Standard (146) and State Standard (111), down to Coach Medal Factory (1).

## Completion checklist
- [x] T01 rule engine  - [x] T02 PRs/levels/streaks  - [x] T03 leaderboards  - [x] T04 insights
- [x] T05 coach gamification  - [x] T06 web  - [x] T07 mobile  - [x] T08 tests green

## Known issues and next steps
* Coach leaderboards deviate from PRD FR-COA-07 by explicit brief request; safeguards per decision D5.
* **Demo coach index board.** The test seed's squads are too small for the Development Index, so `COACH_DEVELOPMENT` is hidden there. On the full-scale demo it ranks the coaches the review shares.
* **Badge criteria.** A badge's criteria are evaluated against the facts the engine computes, listed in the reference seed's note. A new fact needs code in `facts.ts`. A new badge, threshold, XP value, level or board needs only data.
* **Coach XP from athletes.** XP for an athlete's record or benchmark badge goes to the athlete's current coaches. If an athlete changes squad, earlier events stay with whoever coached the athlete at the first run that saw them.
* **Phone scope.** The phone shows the user's own hub and one board place. Staff boards with category choice are on the web.
