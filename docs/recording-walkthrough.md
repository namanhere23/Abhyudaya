# Record Abhyudaya

Watch the [jury walkthrough](media/Abhyudaya-jury-walkthrough.mp4). The five chapters cover camera drills, Living Handover, coaching, the Directorate and the family portal.

Use a desktop Chrome window at 1440 × 900 for the jury presentation. The filming workspace contains synthetic athletes. Its database, sign-ins and notifications are separate from the normal development server.

## Start the workspace

From the repository root, install dependencies with the project's pnpm version. Run the following commands in order.

```sh
pnpm demo:camera-assets
pnpm demo:recording
```

The first command downloads and checks the pose model and copies the matching browser runtime. It accepts a previously downloaded model path as an argument. Start or rebuild the web app after preparing the assets. The filming command prepares a local database and preserves subsequent saves. Open [the filming sign-in page](http://127.0.0.1:5286/sign-in) and click **Show all people**. Search for **Sunita Yadav** and choose her Coach position at the Lucknow sports hostel. Kiran belongs to her squad. Model-assisted steps use the configured Meta or Anthropic key from the server environment or the repository's local `.env`. The key stays on the server.

To film a fixed production build, run `pnpm perf:bundle` after preparing the camera assets, then start the workspace with `pnpm demo:recording --built`.

On the Expo athlete screen, the same two workflows open in the web console. Set `EXPO_PUBLIC_WEB_URL` to a console address reachable from that device. The recording server listens on the computer's loopback interface for a local desktop recording.

For a fresh test run, `pnpm demo:recording --fresh-qa --built` starts a newly seeded QA workspace on port 5306 with its API on 4136. It preserves the filming database. This is useful for rehearsing actions such as consent withdrawal that change what the next visitor sees.

## Scene 1 · Teach the camera a new drill

1. Open [Camera drills](http://127.0.0.1:5286/drills). Choose **Load sample movement**, then **Apply and score**. The illustrated replay shows three attempts. Select the second attempt to inspect the counted movement.
2. Type or dictate *Keep the same push-up and elbow angles. Change the hold at the bottom to two seconds.* Generate the rule. Read the change aloud, then apply it. Hindi alternative: *वही पुश-अप और कोहनी के कोण रखें। नीचे दो सेकंड रुकना ज़रूरी करें।*
3. Click the second and third attempts in turn. The same second attempt now misses the rule, while the third still counts. Use the slider to show where it happened. Save the revised drill to the coach’s collection or download its rule to share.
4. For real footage, choose **Kiran Demo** in the athlete selector, record in the browser or upload a short clip, then start tracking. Keep the joints used by the rule in frame and the camera still. Reuse that recording for each revision. The built-in sample is explicitly labelled and repeatable.

For another example, ask for a standing hold with a raised left wrist above the left shoulder. Review the landmarks and hold time. Coaches can combine positions, distances and angles, choose an ordered sequence, and set a repetition goal and time limit. The editor also works without a provider. A single camera measures visible movement in the image. Force, pain and hidden joints need other evidence. Each recording may run for up to two minutes.

## Scene 2 · Living Handover

1. Open **Athletes**, search for **Kiran Demo**, and select **Living Handover**, or use [the athlete's handover](http://127.0.0.1:5286/athletes/01a36912-7780-7000-a000-000000000025?tab=handover). The seeded outgoing coach's note explains why the athlete used three chalk marks.
2. Ask *When should we remove the chalk marks, and what should I ask the athlete?* For the live model, select the optional AI checkbox before asking. Show the quoted answer and click its source. The note records the proposed timing and the question to ask Kiran.
3. Ask a question the record does not answer, such as *What shoes did Kiran wear?* Show the missing evidence. The record also supports questions about an approach already tried or a comparison of older shared handovers when available.
4. To film the outgoing coach, choose **Write a handover**, record what helped, what you tried and what to check next. Save a private draft, reopen it, then **Approve and share**. A second authorized coach or institution head can acknowledge a shared note. Acknowledgements and citations point to the published version.

The demo athlete is prepared with synthetic consent for this walkthrough. Other athletes retain their existing permissions. A coach can still read shared notes and use local source matching when external sharing is unavailable or turned off.

## Record the other roles

| Sign in as | Show on screen |
| --- | --- |
| Coach | Athlete roster and progress, training and attendance, test days, competitions, alerts, talent, coaching, achievements and competition planning |
| Directorate | Dashboard, facilities, data quality, selection reviews, reports and planning scenarios |
| Guardian | The family portal, child’s achievements and goals, and notifications. Switch to Hindi to show the family experience. |

The [presentation script](../PRESENTATION_SCRIPT.md) covers the existing stories in more detail.

## What to film in each part of the platform

The first two scenes above are the headline features. For a longer cut, the most distinctive follow-ups are the selection review, the competition roadmap and the offline coach session. Each has a visible decision or result you can show on camera.

| Area | What a viewer can see |
| --- | --- |
| Athlete and coach registry | Find athletes by name or ID, open a profile, inspect enrolment, squads, institutions and coaching assignments. Authorized staff can register athletes, import records and review corrections. |
| Daily training | Record a session, attendance and effort. Enter a spoken session, review the draft, then save. Show offline capture and sync after reconnecting. |
| Wellness and injuries | Open daily check-ins, injury records and training restrictions with the appropriate staff role. |
| Assessments | Plan a test day, open a station, record attempts and review the selected result. Show overdue tests and the verification queue. |
| Performance analytics | Open an athlete’s metric card, show the tests and weights behind the score, then compare changes across assessment dates. |
| Video analysis | Open athlete videos, choose a movement, compare recordings and inspect observed landmarks. Use Camera drills to teach a custom scoring rule. |
| Competition results | Open a meet, review entries and results, and inspect the extraction or verification workflow on an eligible result sheet. |
| Alerts and support | Acknowledge an alert, plan a support step, mark it done and return to the case timeline. |
| Talent and selection | Open the watchlist, nominations, trials and selection events. In a selection review, approve criteria, compare evidence and export a scenario for the panel. |
| Coaching development | Review coaching activity, requests, development plans, notes and feedback. Open Living Handover from an athlete profile to transfer practical knowledge. |
| Competition planning | Ask the chat about a medal target, inspect the event targets and coach assignments and download the roadmap. Officers can compare preparation scenarios. |
| Achievements | Show an earned badge and its reason, recent records and streaks, and the leaderboard for a chosen group. |
| Dashboards and reports | Change the dashboard period or area, show trends and facility data, open a saved report or a generated narrative. |
| Athlete and family portal | Review progress, goals, achievements and the inbox. Authorized family members can manage consent, raise a concern and follow a data request. |
| Administration and governance | Show data-quality issues, rules, metric settings, access roles, audit history and controlled exports with the appropriate position. |
| Mobile and accessibility | Demonstrate phone navigation, Hindi, larger text or keyboard navigation. The Expo app also provides offline entry and sync. |

## Export rehearsal videos

Keep the filming workspace running. In a second terminal run `pnpm exec playwright install ffmpeg` once and ensure Chrome is installed, then run `pnpm demo:record`. Use `pnpm demo:record features` for just the two new features or `pnpm demo:record tour` for the other three videos. The recorder uses an actual signed-in browser and checks that the model answered in the AI scenes. It writes silent 1440 × 900 WebM clips under `.data/recordings/`.

To combine the five clips, run `pnpm demo:assemble` with FFmpeg on your path or set `FFMPEG_PATH` to the full encoder executable. The resulting `Abhyudaya-jury-walkthrough.mp4` includes chapter markers and English captions. The soundtrack is left open for your narration.
