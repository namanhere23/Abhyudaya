# Competition planning pilot

## Run the demonstration

Use Node 24 and the repository’s pinned pnpm 10.14.0. Start the API and web console with `pnpm dev`. On a fresh demo database, run the standard migrations, reference seed and demo seed. The demo seed creates a future district athletics meet and private starting scenarios. Running the demo seed again replaces the existing synthetic records. An existing database can be upgraded with migrations and the reference seed alone.

1. Sign in as a demo district officer or Directorate user and open **Competition planning**. Choose **100 m preparation** under saved scenario revisions and click **Analyse scenario**. The demonstration starts with ten target medals, two categories, three awards per category and two preparation places. The rules allow at most six awards. Each candidate row comes from an authorized verified final.
2. Open a row's verified history. A positive shortfall gives the improvement required to reach the entered reference in the event's units. Expand the source information for a related assessment when available. A sprint assessment over a different distance supplies training context with its original unit and protocol.
3. Pin the report and preview “0 slots” or “० स्लॉट”. Reanalyse and compare the displaced candidates. To model a dated venue closure, set up a camp with an in-scope coach and facility at the same institution. Enter its date and capacity, then pin an open run and preview “close the camp in category 1”. Camp dates represent whole days. The allocator prevents double assignment of an athlete on the same day and can move a category to its next eligible candidate to fill another camp.
4. Click **Explain with Meta** to prioritize the report's supported claims. Calculations finish independently of the provider. Local English and Hindi explanations remain available when the service is slow, disabled or returns an invalid claim.
5. Save a revision. Reopen the saved evidence to compare it with a new analysis. Use **Refresh this revision in background** to run a durable, position-private refresh. Returning to the saved revision shows its latest jobs. An expired worker lease can be reclaimed after an API restart. Pick a milestone date and submit. Sign in as a different authorized reviewer who covers the submitting position. Review the evidence and record a reason. Approval creates one milestone per allocated baseline.
6. A coach's milestone inbox shows assigned squad members within the coach's current scope. A coach can open the athlete profile. Record a subsequent comparable verified final through competition capture or a verified retest through assessment capture. Retests use the approved baseline’s athlete, test version, method and unit. Its date, unit and signed change become available in the inbox for completion. The approved PDF can be downloaded by authorized exporters in either language while its evidence remains current.

## Data and authorization

The delegation proxy is current sport enrollment and the officer's authorized athlete scope. Eligibility uses the entered birth-date interval, current sex category and official event category. The operator supplies the organizer source, entry limit, number of awards and optional reference. An incomplete program leaves the overall ceiling unknown. The ceiling describes the entered award rules. Candidate availability and formal selection still require an officer's confirmation.

Saved revisions retain the objective, evidence cutoff, authorized source result IDs, calculation version and a digest. Opening a baseline reconstructs it from currently authorized records. Corrections, changes to consent, permissions or relevant assessments can invalidate replay. Review and download recompute evidence. The reports use athlete codes scoped to the competition and position. Coach profile access follows a separate audited action. Events, scores, names, dates of birth, free-text objectives and athlete identifiers stay on the API side of the Meta adapter.

## Operate the pilot

Apply the additive migrations and reference seed before starting the new application. Outside demo mode, set `feature.strategy` to true and enroll the permitted position IDs in `strategy.pilot_positions`. Each position retains its ordinary role and geographic or squad scope. Removing a position disables its access after the configuration cache refresh. Turning the feature off disables the pilot API and hides the navigation item on the next session refresh.

Set `META_API_KEY` in the server environment and optionally set `META_STRATEGY_MODEL`. Set `META_STRATEGY_ENABLED=false` to disable planning calls independently of video coaching. Every report can still run locally. In an incident, disable the pilot, preserve its tables and audit records, and repair forward.

For a database smoke test, set `STRATEGY_TEST_DATABASE_URL` to an empty disposable PostgreSQL database on loopback with a name beginning `strategy_test_`. Run `pnpm --filter @khel/api exec tsx src/scripts/strategy-postgres-smoke.ts`. It seeds synthetic data, checks concurrent revision writes and reads back the winning revision. It leaves the disposable database available for inspection.

## Release boundaries

The current workflow handles one approved individual measured-event competition per plan. The UI supports absolute medal/slot edits, scoped camp closures and evidence-focused questions. The synchronous analysis caps the source scan at 10,000 final records per request. Dated camps enforce capacity and same-day conflicts within the scenario. Coaches and facility managers confirm bookings across plans separately.

The larger proposal also specifies detailed timing and tie rules, field-tested multilingual intent evaluation, and forecast research. Wider rollout requires a production PostgreSQL concurrency and performance rehearsal, an agreed retention policy and officer/coach acceptance. Medal probabilities require independently validated competition fields and outcome data.
