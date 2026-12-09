# Phase 25 — Match analysis from one fixed camera

Turns a fixed-camera clip of a court match into movement, ball and rally evidence: player tracking, distance,
speed, court-coverage heatmaps, ball or shuttle flights with height where the camera allows it, hits, shot
types and rallies. It follows the approach of single-camera padel analytics (person detection, tracking,
court homography, 3D ball fitting, pose-based shots), rebuilt on Apache-2.0/MIT components because the PRD
rejects Ultralytics YOLO for its AGPL licence (PRD §14, pose model choice).

Scope is Release 3 territory (Centre of Excellence video analytics, FR-VID-07), delivered as a pilot tool:
every number is a proposal until a coach confirms the analysis, and shot labels follow the PRD rule that
video measures and does not judge.

## Design

* **Hybrid pipeline (one analytics implementation).** The browser runs inference only: MediaPipe person
  detection, MediaPipe Pose on each player crop and a colour-and-motion ball detector. It produces compact
  per-frame observations (foot point, apparent height, six pose points, ball point). Everything after that is
  pure TypeScript in `packages/core/src/match`, and the server recomputes the stored analysis from the
  observations with the same functions, as it already does for jump, reps and sprint.
* **Video never leaves the device.** Only observations, calibration clicks and player labels are sent.
* **Court mapping.** The coach clicks 4–8 court keypoints. A normalised DLT homography maps the image to
  court metres; with the principal point at the image centre and square pixels, the same homography yields
  the focal length, rotation and position of the camera, which enables 3D flight fitting. A mirrored click
  order or a degenerate view switches 3D off and keeps the 2D results.
* **Players.** A ByteTrack-style tracker (two-stage IoU association, Hungarian matching) runs on court-gated
  detections, so people on neighbouring courts and spectators are dropped. Tracklets are linked into the
  configured number of players by continuity, speed limits and shirt colour; chains seen mostly outside the
  court (umpires, coaches at the side) are dropped, and teams come from the side of the net early in the
  clip. People are detected every few frames (`personEvery`) and spread back to the analysed rate. Positions
  are smoothed before distance and speed are computed.
* **Ball and shuttle.** Candidates are chained by constant-velocity prediction, outliers removed and short
  gaps filled. Stretches that do not move like a ball in flight are dropped: in flight the on-screen velocity
  changes little from frame to frame, while a chain of random blobs (players between rallies, the crowd)
  changes it at nearly every point (`flightMaxKick`, `erraticRunPoints`, `minFlightPoints`). Sharp direction changes are events: near a player's wrist they are hits, elsewhere bounces
  (ball sports) or net contacts. Each flight between events is fitted in 3D with gravity (and quadratic air
  drag for a shuttle) by Levenberg–Marquardt, anchored at the hitter, the floor or the receiver.
* **Shots and rallies.** Rules from config: serve (first hit), overhead (racket wrist above the head),
  smash (overhead with a fast, downward flight), volley (no bounce before the hit, bounce sports only),
  forehand/backhand (racket wrist on the racket-shoulder side or across the body). Rallies are separated by
  ball inactivity.
* **Privacy.** Linked athletes need video consent and must be in the user's scope; anyone else stays an
  anonymous player (P1…P12). No face recognition: identity comes only from the coach's labels. Analyses
  expire with the video retention period and links are removed when consent is withdrawn.
* **Insights.** Deterministic findings are always produced. With `META_API_KEY` set, the Meta model writes
  pseudonymised coaching advice in English or Hindi from the measured facts only.

## Owned paths

`packages/core/src/match/**`, `packages/db/src/schema/match.ts`, the phase migration,
`apps/api/src/modules/match/**`, `packages/api-client/src/match.ts`, `apps/web/src/features/match/**`.
Shared registration lines: core and schema indexes, `app.ts`, `types.ts`, `server.ts`, scheduler extras,
api-client index, web routes and navigation, i18n JSON, `config.json`.

## Tasks

| Task | Title |
| --- | --- |
| P25-T01 | Court mapping and camera recovery |
| P25-T02 | Player tracking, linking, movement and heatmaps |
| P25-T03 | Ball and shuttle flights, events, shots and rallies |
| P25-T04 | Data model, migration and reference configuration |
| P25-T05 | Match analysis API with consent, scope, confirmation and purge |
| P25-T06 | Match findings and Meta coaching insights (English and Hindi) |
| P25-T07 | Browser detection pipeline |
| P25-T08 | Web workflow: court marking, player labels, results and insights |
| P25-T09 | Tests, checks and documentation |

## Validation gates before pilot use

Synthetic tests prove the maths; field accuracy is unproven until these pass on local footage
(fixed tripod 2.5–4 m high behind the baseline, whole court in frame, 1080p, ≥ 30 fps):

* Distance within 5% of a measured walking path; peak speed within 0.5 m/s of timing gates.
* Rally boundaries: F1 ≥ 0.95 against hand-marked rallies.
* Hit detection recall ≥ 0.9; shot-type accuracy ≥ 85% against coach labels, reported by sex and age band.
* Shuttle or ball height within 0.5 m at the net crossing against a second, side-on camera.

Until then `video.match_pilot` stays `true`, so every result says its numbers are estimates not yet checked
against measured footage; an administrator switches it off in the admin console once the gates pass.

## Verification (09-12-2026)

| Check | Result |
| --- | --- |
| Core match maths (`packages/core/src/match`) | 30 passed |
| Web match feature (browser pipeline 7, screens 4) | 11 passed |
| Match API (scope, consent, recompute, freeze, purge, insights) | 9 passed |
| i18n and progress scripts | 11 passed |
| Type checks (all workspaces), repo ESLint, Prettier on touched files | clean |
| First full regression of the working tree | 941 passed / 2 failed / 48 skipped; 7 of 157 files failed (see below) |
| Final full regression | stopped by low system memory; still owed |

The first full run predates the final display fixes and the pilot switch. Its seven failed files:

* The progress-file counter: fixed by counting this phase (25 phases, 227 tasks).
* Four API suites (alerts, coaching, talent, stress test): their setup hooks timed out while a full type
  check ran alongside. Run on their own they pass (53/53).
* The landing page tests (two files): Vite finds a stray `postcss.config.cjs` in the folder above the
  repository and fails to load `autoprefixer`. `vite.config.ts` has `css: { postcss: {} }` against this;
  `apps/web/vitest.config.ts` does not. With that line added for one run, they pass (16/16).

Browser check: an isolated API and web server ran on a throwaway demo database, deleted afterwards, with
in-memory SMS, WhatsApp and email. Two synthetic singles matches were saved through the API: 6 rallies and
14 rallies. The check covered:

* the results page at 1440 and 375 px, in the dark theme and in Hindi;
* the list page, the first wizard step and the players editor;
* the heatmap tooltip.

It led to these fixes:

* Rallies were numbered from 2.
* Value labels crowded the rally bars on phones.
* The shot chart listed P2 first.
* The P1/P2 key repeated under itself.
* Units bypassed i18n.
* The footer wording was ambiguous.
* Heatmap tiles were small and misaligned.
* The promised pilot notice did not exist. It is now the `video.match_pilot` setting.

One live call to the coaching model (`muse-spark-1.3`) wrote grounded, pseudonymised notes for both players.

Known limits:

* Synthetic flights have no air drag.
* About 0.2 m/s of phantom speed comes from ±3 px foot jitter at the far baseline.
* The ball detector is a greedy colour-and-motion heuristic; rackets can pass for shuttles.
* Processing runs at playback speed or slower.
* Frames the browser does not present are skipped.
* Player pictures never leave the device, so they are not stored.
* The MediaPipe models load from Google's servers (configurable in `video.match_detection`).
* Rally code assumes `personEvery` ≤ 5.
* Women's kabaddi and volleyball courts are not seeded.
