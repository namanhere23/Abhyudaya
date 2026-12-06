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
* Mobile: capture with expo-camera, analysis through the same core functions (keypoints from a WebView pose
  runner), results entered into test-day flow.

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

## Completion checklist
- [ ] T01 adapter/grounding  - [ ] T02 athlete summaries  - [ ] T03 report narratives  - [ ] T04 jump
- [ ] T05 reps  - [ ] T06 sprint  - [ ] T07 assets/review  - [ ] T08 mobile  - [ ] T09 tests green

## Known issues and next steps
* Real-world accuracy (MAE ≤ 2 cm vs jump mat) requires the validation study with real devices.
