# Competition planning pilot

## Competition coach

Open **Competition coach** and ask “How can my district win five medals in District athletics preparation meet?” Follow with “Make it 10”, “Who should train with whom?” or “What should we do next?” An athlete can ask “How can I win District athletics preparation meet?” The chat keeps the competition and target for the current conversation. New chat, a change of account or position, or reloading the tab starts a fresh conversation.

The shared `strategy.chat` grant opens the chat for all seeded roles. Coaches see athletes currently enrolled in their squads. Athletes and guardians see linked records. Team planners see scoped results, with candidate codes outside the athlete's own coaching relationship. Other roles receive event-level guidance. Coach suggestions use current squad assignments. Staff confirm availability and submit entries separately.

The report gives a proposed medal target for each event group, a dated practice and retest calendar, and the improvement each athlete needs to reach the published reference. **Download roadmap PDF** regenerates a working report from current authorised records. Individual rows require personal access or a matching team export scope within the configured limits. The existing approval workflow produces the official PDF for a saved scenario.

For a registered meet, an administrator can update `strategy.meet_programs` under configuration. Each key is an approved competition ID. Its value contains `programComplete` and `categories` using the category fields documented in the setting. Each category needs the organiser's dated eligibility range, event, sex, awards, entry limit and rule source. Set `reference` to null until a verified reference mark is available. If a meet is missing from the calendar, choose **My competition is not listed** and give its name and date. The chat can then build a provisional schedule. Personal records and medal ceilings require a matching registered program.

To add the example entry rules to an existing demo database, apply the reference seed, then run `pnpm --filter @khel/db exec tsx src/cli.ts seed-roadmap-demo`. This updates the synthetic meet's configuration in place and preserves saved scenarios.

## Run the scenario demonstration

Use Node 24 and the repository’s pinned pnpm 10.14.0. Start the API and web console with `pnpm dev`. On a fresh demo database, run the standard migrations, reference seed and demo seed. The demo seed creates a future district athletics meet and private starting scenarios. Running the demo seed again replaces the existing synthetic records. An existing database can be upgraded with migrations and the reference seed alone.

1. Sign in as a demo district officer or Directorate user and open **Competition coach → Open scenario planner**. Choose **100 m preparation** under saved scenario revisions and click **Analyse scenario**. The demonstration starts with ten target medals, two categories, three awards per category and two preparation places. The rules allow at most six awards. Each candidate row comes from an authorized verified final.
2. Open a row's verified history. A positive shortfall gives the improvement required to reach the entered reference in the event's units. Expand the source information for a related assessment when available. A sprint assessment over a different distance supplies training context with its original unit and protocol.
3. Pin the report and preview “0 slots” or “० स्लॉट”. Reanalyse and compare the displaced candidates. To model a dated venue closure, set up a camp with an in-scope coach and facility at the same institution. Enter its date and capacity, then pin an open run and preview “close the camp in category 1”. Camp dates represent whole days. The allocator prevents double assignment of an athlete on the same day and can move a category to its next eligible candidate to fill another camp.
4. Click **Explain with Meta** to prioritize the report's supported claims. Calculations finish independently of the provider. Local English and Hindi explanations remain available when the service is slow, disabled or returns an invalid claim.
5. Save a revision. Reopen the saved evidence to compare it with a new analysis. Use **Refresh this revision in background** to run a durable, position-private refresh. Returning to the saved revision shows its latest jobs. An expired worker lease can be reclaimed after an API restart. Pick a milestone date and submit. Sign in as a different authorized reviewer who covers the submitting position. Review the evidence and record a reason. Approval creates one milestone per allocated baseline.
6. A coach's milestone inbox shows assigned squad members within the coach's current scope. A coach can open the athlete profile. Record a subsequent comparable verified final through competition capture or a verified retest through assessment capture. Retests use the approved baseline’s athlete, test version, method and unit. Its date, unit and signed change become available in the inbox for completion. The approved PDF can be downloaded by authorized exporters in either language while its evidence remains current.

## Data and authorization

The delegation proxy is current sport enrollment and the officer's authorized athlete scope. Eligibility uses the entered birth-date interval, current sex category and official event category. The operator supplies the organizer source, entry limit, number of awards and optional reference. An incomplete program leaves the overall ceiling unknown. The ceiling describes the entered award rules. Candidate availability and formal selection still require an officer's confirmation.

Saved revisions retain the objective, evidence cutoff, authorized source result IDs, calculation version and a digest. Opening a baseline reconstructs it from currently authorized records. Corrections, changes to consent, permissions or relevant assessments can invalidate replay. Review and download recompute evidence. The reports use athlete codes scoped to the competition and position. Coach profile access follows a separate audited action. Events, scores, names, dates of birth, free-text objectives and athlete identifiers stay on the API side of the Meta adapter.

## Operate the pilot

Apply the additive migrations and reference seed before starting the new application. Outside demo mode, enable `feature.strategy` and enroll the permitted position IDs in `strategy.pilot_positions`. The Feature flags page can override the default for a single institution. Institution and squad positions use their institution’s setting. District, division and state positions use the global setting. Every production position still needs pilot enrollment and its ordinary role permissions. To stop the pilot everywhere, clear the enrolled positions. The scenario API checks the effective setting on each request, and the web console updates the scenario link on the next session refresh.

Set `META_API_KEY` in the server environment and optionally set `META_STRATEGY_MODEL`. Set `META_STRATEGY_ENABLED=false` to disable planning calls independently of video coaching. Every report can still run locally. In an incident, disable the pilot, preserve its tables and audit records, and repair forward.

For a database smoke test, set `STRATEGY_TEST_DATABASE_URL` to an empty disposable PostgreSQL database on loopback with a name beginning `strategy_test_`. Run `pnpm --filter @khel/api exec tsx src/scripts/strategy-postgres-smoke.ts`. It seeds synthetic data, checks concurrent revision writes and reads back the winning revision. It leaves the disposable database available for inspection.

## Release boundaries

The current workflow handles one approved individual measured-event competition per plan. The UI supports absolute medal/slot edits, scoped camp closures and evidence-focused questions. The synchronous analysis caps the source scan at 10,000 final records per request. Dated camps enforce capacity and same-day conflicts within the scenario. Coaches and facility managers confirm bookings across plans separately.

The larger proposal also specifies detailed timing and tie rules, field-tested multilingual intent evaluation, and forecast research. Wider rollout requires a production PostgreSQL concurrency and performance rehearsal, an agreed retention policy and officer/coach acceptance. Medal probabilities require independently validated competition fields and outcome data.
