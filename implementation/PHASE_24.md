# Conversational competition roadmaps

## Implementation plan

1. Make the competition tab open with a chat box. Accept a competition and medal goal in the coach's own words. Remember the selected meet and target during follow-up questions. Ask a short question when the meet or goal is unclear.
2. Resolve competitions against the calendar. Use the signed-in person's scope for evidence. Give athletes a personal roadmap and coaches a team roadmap. Make general preparation guidance available when a role has no athlete records.
3. Explain the target in everyday English and Hindi. Show what the entry rules support, which results are verified, who can work with each athlete, and what to check before entry. Identify missing information explicitly. Build the schedule around the competition date.
4. Display the roadmap as a readable report inside the conversation and provide a printable export. Preserve the existing scenario and independent approval workflow for official plans.
5. Exercise personal and team access, follow-up questions, ambiguous competitions, missing evidence, targets exceeding the rules, and export. Run workspace checks and record the results here.

## Delivered workflow

- The responsive web tab at `/strategy` accepts English or Hindi questions. It remembers the competition and medal target while the conversation is open. Coaches and officers can open the formal scenario workspace at `/strategy/scenarios`.
- The chat reads approved competitions, supplied organiser rules, current squad assignments and consented results on the server. Shared TypeScript logic allocates a proposed target across the known categories. It uses verified entries first, registered entrants next, and then identifies remaining places that need evidence.
- Athletes receive their own roadmap. Coaches receive their active squad's roster, verified marks, named coach pairings and a dated retest plan. Other planning roles see scoped candidate codes. Calendar-only guidance is available to users with no roster planning grant.
- A competition outside the calendar can be entered by name and date. Its preliminary roadmap contains preparation steps and flags the organiser information needed for an evidence-based target.
- Each response can be exported as a watermarked working PDF. The server rechecks access and the current data at download time. Team exports use the existing row limits. Official scenario reports continue through independent review.
- Goal parsing and report composition run locally on the API. Free-text chat and athlete names stay within the application. Instructions for supplying organiser rules and trying the seeded meet are in [the pilot guide](../docs/strategy-pilot.md).

## Verification

- The final Node 24 run passed all 843 tests across 130 files. The eight workspace type checks, ESLint, secret scan and production web/PWA build passed. The initial JavaScript bundle measured 230.1 KB compressed against the 250 KB budget.
- The 23-scenario Playwright run passed 22 on its first pass. The district dashboard measured 443 ms against a 400 ms limit during concurrent regression tests. A fresh isolated run passed that check at 188 ms, and repeated both new chat journeys successfully. The coach changed a five-medal goal to ten and downloaded the PDF. The athlete opened a personal roadmap on a phone-sized viewport.
- Live checks covered real squad assignments and personal marks in the synthetic demo, an unlisted competition and a PDF download. Rendered English and Hindi coach PDFs showed the dated actions, athlete pairings and watermark. At a width of 390 px the populated coach chat fit the screen and produced zero serious or critical WCAG A/AA findings in axe.
- Exercising the restore suite exposed unstable CSV row order after configuration updates. The full exporter now orders serialized rows consistently. The existing restore test verified the full export round trip.

## Acceptance

A coach can start with “How can my district win 5 medals in [meet]?”, change the goal to 10 in a second message, and export the resulting roadmap. An athlete can ask “How can I win [meet]?” and see preparation steps and only their own personal evidence. A coach assignment must come from a recorded relationship. A roadmap must distinguish an achievable entry count from a predicted medal.
