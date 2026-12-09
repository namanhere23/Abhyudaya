# Phase 25 — Custom camera drills, coach handovers and demonstration readiness

Requested 09-12-2026. Deliver through the existing web console, shared API, analytics and permission system. The responsive web console is the recording surface. Mobile should retain camera capture and receive the presentation and language updates.

1. **Teach the camera.** Add a typed, bounded drill language for ordered phases, joint angles, relative landmark positions, combined conditions, hold times and repeated movements. Compile the coach's English or Hindi description using the configured server-side language model. Provide an editable rule builder, explicit clarification and handling for movements the available camera landmarks cannot measure. Never execute generated code. Evaluate timed landmarks in the shared core, distinguish poor tracking from a failed attempt, and expose attempt-level evidence. Allow upload/capture, replay, revision, rescoring the same recording and saving a reusable drill.
2. **Living Handover.** On an athlete profile, assemble permitted dated facts and outgoing coach observations, tried approaches and open questions. Save drafts and approved handovers in PostgreSQL. Allow a currently authorized incoming coach to review, ask questions with source references, and acknowledge a handover. Recheck athlete scope and purpose-specific consent for each read and write. Limit what goes to an external language model and identify fallback and missing information. Keep personal coach reviews and medical notes private.
3. **Integrate for filming.** Register both features in the existing API, client, schema, bilingual resources and coach navigation. Generate one migration after both schemas are ready. Use a consented test athlete or clearly marked demo material. Add a short recording walkthrough with exact entry points and a fallback path for provider or camera problems.
4. **Refresh the presentation.** Use the existing sports-console typography, warm paper/charcoal themes, strong metric numerals and team accent colours. Put meaningful charts, recent results, awards or other area-specific information first on data pages. Use a compact IST date and context on task and form screens. Apply the shared treatment to nested pages and mobile, preserve keyboard and small-screen layouts, and simplify user-facing language in both locales.
5. **Verify the release.** Test scoring boundaries, low visibility, revisions, authorization, persistence, citations and failure states. Exercise both browser journeys, the older demo stories, desktop and phone layouts. Run the complete Vitest and Playwright suites, typechecks, lint and the production web build. Record the results and identify the checks that require real athletes.

Implementation spans `packages/core`, `packages/db`, `packages/api-client`, `packages/i18n`, `apps/api/src/modules`, `apps/web/src`, `apps/mobile/src`, and `e2e`.

## Delivered for the recording

- The drill editor and replay are available at `/drills`. The model can combine tests on all 33 tracked landmarks, specify simultaneous or ordered positions, add a hold and set a repetition goal with a deadline. Each attempt has a time, an outcome and a replay position. A coach can edit a rule and score the same footage again.
- Living Handover is a tab on the athlete profile. Coaches write private drafts and approve a version to share. Readers see what worked, what was tried and what to check next. Questions return dated excerpts with source links, and the reader can mark the published note as read.
- The console and mobile show the local date and role-specific highlights. The roster summarizes the currently loaded rows, the dashboard opens on the trend chart, and achievements open on the level and badge cabinet.
- The [jury walkthrough](../docs/media/Abhyudaya-jury-walkthrough.mp4) contains five chapters. The [filming guide](../docs/recording-walkthrough.md) includes the two new features, the existing feature inventory, persona selection, and commands to reproduce the recordings.

## Verification scope

### Two-video exercise check

1. Use the browser pose tracker to find a complete example repetition in the coach's recording. Let the coach choose the start and end of another repetition and review the learned movement.
2. Save the learned positions to the existing private drill collection. Open a saved exercise directly for an athlete, check video consent, and score an independent recording using the saved settings.
3. Show matching, missed, incomplete and unclear attempts with times and the joint or movement to review. Test save/reload, different people and speeds, incomplete movement, and poor tracking.

Live model checks covered an English squat rule, a Hindi revision that changed its hold, a five-squat target in 30 seconds, a request for force measurement, and a handover answer backed by an original coaching note. Chrome exercised both camera capture and file upload with calibration footage. The jury example uses an illustrated push-up. Accuracy on physical athletes remains a field-validation task.

The seven-role visual audit inspected 344 page and viewport combinations across 49 URLs. All main views were populated and had a heading. The Facilities page received a phone overflow fix and passed direct checks for each affected role. Independent checks on six athlete profiles, twelve history charts and five squad dashboard charts confirmed finite drawing coordinates. The Android export completed. On mobile, the two new features open the responsive web console from the athlete screen.
