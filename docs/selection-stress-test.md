# Selection Stress Test

Open **Talent → Selections**, open an event, then choose **Stress Test**. In demo mode,
sign in as **Directorate** to manage an event. An assigned, unexpired panel member can review it.

1. Build the candidate pool and record provisional decisions on the selection page.
2. Add assessment criteria, choose their weights and evidence dates, and approve the rubric with a reason.
3. Choose **Challenge this shortlist**. The review checks missing or unusable evidence, unmet minimums,
   comparable excluded candidates and ties. Missing measurements never become zero scores.
4. Inspect the masked source records, record panel responses, and compare alternative weights inside the
   approved ranges. The comparison shows baseline scores, hypothetical scores and their differences.
5. Resolve the questions and mark the review complete. Download the masked JSON pack to preserve the
   rubric, evidence, questions, responses and saved scenarios. Finalizing the actual selection remains a
   separate action on the selection page.

AI prioritizes supported questions using the configured Anthropic provider, or the existing Meta provider
when Anthropic is not configured. The shared TypeScript engine calculates all scores and factual findings.
Unknown findings, malformed output and unsupported questions fall back to deterministic English/Hindi text.
AI never selects athletes, changes weights or records a panel decision.

## Configuration and deployment

- Apply migrations and load the reference seed: `pnpm db:migrate`, then `pnpm db:seed`.
- In **Administration → Settings**, set `selection.stress_test.enabled` to `true` for a deployment.
  Demo mode makes the review workflow available without changing the production feature flag.
- Set `selection.stress_test.aiEnabled` to `true` to permit external AI calls. Keep the other configured
  limits. Credentials and model names use the existing `ANTHROPIC_*` or `META_*` environment variables.
- Each included athlete needs current `development_monitoring` consent; external AI additionally requires
  `external_sharing` consent for the complete pool. A disabled provider, missing consent or provider failure
  produces a clearly labeled evidence-only review. Synthetic demo athletes do not receive additional
  consent automatically.
- Previously unscoped events need the explicit state-manager reconciliation described in
  [Phase 22](../implementation/PHASE_22.md); the application does not infer historical authority.

Review creation deduplicates by event and request ID. Persisted leases allow recovery after an API restart;
the request normally waits for the bounded AI call. Authorization is checked again before processing and
publishing. Evidence changes make older reviews historical. Consent withdrawal blocks access to stored
evidence. Sensitive review responses are not cached offline, and reads, exports and writes are audited.

## Current limits

This increment uses normalized assessment evidence and manually approved rubrics. PDF/text criteria
extraction, a formatted PDF pack, automatic scenario exploration, scheduled retention/purge, optional
mandatory-review finalization policy, production PostgreSQL concurrency testing and the department pilot
remain tracked in Phase 22. Do not treat the phase as production-pilot complete.

## Verification

The feature has API tests for approval, concurrent request deduplication, scenarios, responses, closure,
export, stale evidence, expired panel access, replay protection and consent withdrawal. Structured AI tests
cover supported output and rejection of invented findings/questions. Web component tests cover the review
states and interactions. `e2e/tests/13-selection-review.spec.ts` exercises the real API and browser, including
rubric approval, review creation, a scenario and download at desktop, tablet and phone widths.

The configured Muse Spark provider was separately verified with two entirely synthetic findings on
2026-12-08. No athlete records were sent by that check.
