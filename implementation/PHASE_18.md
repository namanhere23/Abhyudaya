# Phase 18 — AI narratives and video analysis

**Priority:** P2 · **Depends on:** P10, P17 (video maths can start after P02)
**Owned paths:** `apps/api/src/modules/{narratives,video}/**`, `apps/api/src/adapters/llm/**`,
`packages/core/src/{narrative,video}/**`, `apps/web/src/features/{video,narratives}/**`,
`apps/mobile/src/screens/video/**`

## Objective and scope
AI-generated performance reports and summaries that are grounded and reviewed (FR-NAR-01, 02, 04), and
video-based measurement: jump height, repetition counting and sprint timing (FR-VID-01…06).

## Features implemented
* **LLM adapter:** Claude Messages API (model from config) when `ANTHROPIC_API_KEY` is set; pseudonymiser
  replaces names/IDs/phones with tokens before sending and restores after; deterministic template generator
  as fallback (en and hi).
* **Grounding check:** every number in the generated text must match a value in the source fact set
  (tolerating formatting); otherwise the draft is discarded and the template is used.
* **Athlete summary:** ≤ 120 words, en/hi, labelled "AI-drafted", coach edits and approves before guardian
  visibility; versions kept.
* **Report narratives:** institution and district monthly narrative sections with the same check and
  reviewer approval.
* **Video jump:** browser capture/upload; MediaPipe Pose Landmarker (WASM) extracts ankle/heel/toe keypoints
  per frame; `@khel/core/video/jump` detects take-off and landing from foot-height signal + velocity;
  coach nudges frames ±1; h = g·t²/8; stores method, fps, model version, confidence; refuses < 120 fps for
  CMJ (configurable) with explanation.
* **Repetition counting:** elbow/hip angle signal → hysteresis state machine counting reps with form
  thresholds (config); invalid reps marked on timeline; coach confirms count.
* **Sprint timing:** calibrated start/finish lines (two clicks on frame) → hip keypoint crossing times with
  sub-frame interpolation.
* **Video assets:** consent check (video purpose), encrypted local storage on device, upload only when
  flagged/sampled, retention dates, access log; web review tool: frame stepping, skeleton overlay,
  side-by-side, annotations.
* Mobile push-ups and partial curl-ups use a live camera overlay and on-device pose detection. Other exercises use expo-camera and web review.

## Detailed tasks
See IMPLEMENTATION_PLAN P18-T01…T09.

## Tests
* **Unit:** pseudonymiser round trip; grounding check catches altered numbers; template fallback
  ≤ 120 words; jump detection on synthetic keypoint series with known flight time (error < 1 frame);
  rep counter on synthetic angle series incl. partial reps; sprint line-crossing interpolation.
* **API:** narrative requires approval before guardian view; payload inspection test finds no direct
  identifiers in LLM requests (fake adapter captures payload); video consent withdrawal blocks capture.
* **Component:** frame scrubber nudging; approval workflow.

## Acceptance criteria
FR-NAR-01/02/04, FR-VID-01…06 (accuracy targets validated in pilot; algorithm verified on synthetic data).

## Differences from the plan
* **Pseudonymised facts only.** The narratives service builds the facts and swaps names, State IDs, phone numbers and email addresses for tokens (`[ATHLETE]`, `[COACH_B]`, `[ID]` …) before the writer sees them (`packages/core/src/narrative`). The tokens are put back in the reply.
* **Four checks on every AI draft.** A draft is discarded for the deterministic template when:
  * the writer is off, missing or fails;
  * the reply contains an unknown token;
  * the reply is over the word limit;
  * any number in it is not in the facts.

  The grounding check accepts shares as percentages, rounding to the decimals the text uses, unsigned changes, Indian grouping and Devanagari digits. The reason and the unsupported numbers are kept with the draft for the reviewer.
* **Writer.** `ClaudeNarrativeWriter` (`apps/api/src/adapters/llm`) uses structured output (`{text}`) and the model in `ANTHROPIC_MODEL`. Without `ANTHROPIC_API_KEY` there is no writer, and every draft comes from the bilingual template (i18n keys `narrative.template.*`). Tests use `RecordingNarrativeWriter`, which records every request.
* **One fact source.** The athlete progress report and the athlete summary read the same `athleteFacts` query (`modules/reports/athlete-facts.ts`). Report narratives are written from the dashboard summary of the institution or district for the month.
* **Approval.**
  * Drafting, editing, approving and rejecting need `narratives.approve`. Decided versions are frozen, and regenerating adds a version.
  * Athletes and guardians get only the latest approved text per language. Their view has no draft text, model or fallback detail, and is labelled "AI-drafted, reviewed by …".
  * An approved narrative for the subject and month opens that month's report PDF, with the reviewer note.
  * Word limits: `narratives.max_words` (120) for athletes and `narratives.report_max_words` (200, new) for reports. The API returns the limit with each narrative for the editor.
* **Video measurement on the server.**
  * The device or browser finds the pose and sends one value per frame.
  * The server recomputes the measurement with the same core function (`measureFromSignal`) and never trusts a sent value.
  * Confirming turns the measurement into an ordinary result with method `video`, through the assessment service. Plausibility and big-change checks therefore apply, and an unusual value needs the re-check confirmation.
* **Video settings are data.** `video.analysis` holds the analysis kind for each test: joint and angle thresholds for reps, and default sprint lines. Also in config: `video.min_fps`, `video.retention`, `video.max_upload_mb` and `video.pose_model` (model and WebAssembly URLs, and a version stored with each analysis).
* **Video assets.**
  * Capture needs video consent and the minimum frame rate.
  * The file is uploaded only with a reason (verification, sample, review).
  * `retention_until` is set from config.
  * Every view or play of a video writes a sensitive audit event.
  * A daily scheduler job purges videos past retention and every video of an athlete whose video consent is no longer in force. File storage gained `delete`. Analyses and confirmed results stay.
* **Web review tool.**
  * On the athlete page, the Video tab has a frame scrubber (±1 frame, slider, arrow keys) and the MediaPipe Pose Landmarker (`@mediapipe/tasks-vision` 1.3.0) run frame by frame in the browser.
  * The skeleton overlay is drawn in SVG.
  * Reviewers can mark lines (for sprints these are the start and finish) and add notes on frames.
  * Measure and Confirm complete the flow.
  * Side-by-side comparison of two videos is not built.
* **Phone.**
  * Jump and sprint captures use expo-camera and register the clip metadata. The server checks consent and the configured frame-rate floor.
  * Captures made offline are queued and sent on the next open; captures the server refuses are dropped with the reason.
  * For push-ups and partial curl-ups, the local Expo module uses CameraX or AVFoundation with the bundled ML Kit stream detector. Start arms the shared joint-angle counter and Stop confirms the measured set. The API accepts timestamped joint angles, verifies the count and creates the video-method assessment in one transaction. The camera needs no microphone permission and creates no video file for these exercises.
  * The phone stores the Stop request in SQLite before sending. Reconnect retries the same session ID. A large change or implausible result requires the coach to check the count and confirm again. Other exercises still use web review.
  * The phone also shows the athlete's approved summary on the athlete screen, and reviewers can approve or reject the newest draft there.
* **Pose landmarks to signal** (`packages/core/src/video/pose.ts`) is shared, so any future phone pose runner sends the server the same signal as the browser.

## Tests
* **Core: 15 new tests.**
  * Narrative (6): the pseudonymiser round trip (names, given names, IDs, phones, emails, Devanagari); hiding strings inside facts; grounding accepting formatted figures and catching altered or invented ones; number reading; word limits.
  * Video (9):
    * jump take-off and landing within one frame, with h = g·t²/8;
    * refusal below the minimum frame rate and with no jump;
    * reps counting with partial and too-fast reps flagged;
    * wobble at the top ignored;
    * joint angles;
    * sprint crossings within one frame with splits;
    * detection gaps;
    * measurement values;
    * pose landmarks to signal.
* **API: 14 tests.**
  * Narratives (6):
    * the writer gets pseudonymised facts only, and names are restored;
    * an invented number falls back to the template with the reason kept;
    * writer failure and an over-long reply fall back, in Hindi too, within 120 words;
    * athletes and guardians see nothing until approval, then only the approved text;
    * only reviewers in scope draft and decide;
    * the institution narrative reaches the monthly report.
  * Video (8):
    * setup from config;
    * consent withdrawal blocks capture;
    * low frame rate and non-video tests refused;
    * athletes kept away;
    * the jump recomputed on the server and confirmed into a `video` result;
    * a signal with no jump refused;
    * views audited, with annotations;
    * the retention and consent purge.
* **api-client: 1 new test.** Narrative and video URLs and bodies.
* **Web: 6 tests.**
  * Narratives (3): the fallback reason, the word counter, and approving the edited text; the guardian view with the AI-drafted label; drafting the report narrative.
  * Video (3): frame scrubber nudging; the consent refusal; pose → measure → confirm with a fake pose runner.
* **Mobile: 5 tests.** The capture frame-rate check, the cached setup, the offline queue with refusals, and the approved summary and pending draft shown offline.
* **Full suite:** 712 passed, 0 failed. `pnpm typecheck` and `pnpm lint` are clean.

## Completion checklist
- [x] Live rep capture, timestamped scoring, local persistence and atomic publication on Stop. The Android camera library builds and both platform JavaScript bundles export. A native iOS build and a coach-counted physical-device trial are pending.

The 9 focused video suites passed all 46 tests. The workspace Vitest run passed 147 of 150 suites and 940 tests. The remaining three suites passed all 20 checks when rerun from feature commit `45cbbbf` in a clean directory. The shared checkout had an additional uncommitted phase in the progress file, and the web tests inherited a PostCSS configuration from the parent Downloads directory.
- [x] T01 adapter/grounding  - [x] T02 athlete summaries  - [x] T03 report narratives  - [x] T04 jump
- [x] T05 reps  - [x] T06 sprint  - [x] T07 assets/review  - [x] T08 mobile  - [x] T09 tests green

## Known issues and next steps
* **Breakthrough Coach.** Web reviewers can propose, approve and evaluate a single push-up cue, inspect matched attempts and replay phase-aligned evidence. Athletes and guardians can read approved challenges and outcomes on web and mobile. English and Hindi captions support device speech. The initial matching and alignment thresholds need validation against coach-labelled recordings. See the [deployment guide](../docs/deployment.md#push-up-breakthrough-coach).
* **Push-up alignment.** Side-view standard push-ups now include shoulder-to-ankle alignment cues, rep numbers and timestamps. Load the new `video.push_up_alignment` reference setting with the normal `pnpm db:seed` release step. The screening thresholds need validation on coach-labelled clips. The model has no landmarks along the spine.
* **Push-up coaching.** Web reviews and recent confirmed sets on mobile use the same Meta-backed coaching endpoint. It sends anonymous per-rep measurements and recorded classifications, compares the previous confirmed push-up set when available and caches validated advice per analysis and language. The measured result remains available during a provider failure.
* **Accuracy.** Real-world accuracy (MAE ≤ 2 cm against a jump mat, rep and sprint agreement) needs the validation study with real devices. The algorithms are verified on synthetic data only.
* **Phone measurement.** Install a native development or release build for live rep tracking. Run `pnpm --filter @khel/mobile android` on an Android development machine or `pnpm --filter @khel/mobile ios` on a Mac. The model is bundled in the app. Deploy the API with `POST /api/v1/athletes/:id/live-rep-sets` before distributing the mobile build. The screen is under More → Video. For a field check, compare each exercise with a coach's count, interrupt visibility mid-rep, and stop one set offline before reconnecting.
* **Frame rate on the phone.** expo-camera records at the camera's normal rate (usually 30 fps). That suits rep tests but not jumps (120 fps) or sprints (60 fps). Those need the phone's slow-motion camera, and the file is then reviewed on the web.
* **Phone video files.** Recordings stay in the app's cache. They are not deleted after `video.retention.deviceDays`, because the app has no file-system module.
* **Pose model hosting.** The pose model and WebAssembly files load from the URLs in `video.pose_model` (public CDNs by default). A deployment without internet access should host them and change the setting **[C]**.
* **Video review.** General side-by-side review is available in P21. The athlete portal limits replay to the recordings from an approved push-up experiment.
* **LLM cost and latency.** Only the template path is exercised in CI. The Claude path needs `ANTHROPIC_API_KEY`, and should be checked against real data before the pilot.
