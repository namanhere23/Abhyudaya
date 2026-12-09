# Run fitness tracker analysis

## Try the simulator

Use Node.js 24 and pnpm 10.14.0. After installing Node, install the project’s package manager with `npm install --global pnpm@10.14.0` if needed. From the repository root, run the following commands. If a local API already has the embedded PGlite database open, stop that API before running the database commands. Start it again with `pnpm dev`.

```powershell
pnpm install --frozen-lockfile
if (!(Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
pnpm db:migrate
pnpm db:seed
```

On a fresh demo database, run `pnpm db:seed:demo`. To add synthetic tracker histories to an existing demo database, run `pnpm db:seed:trackers`. Use the same `PGLITE_DIR` or `DATABASE_URL` as the API. Keep `DEMO_MODE=true` and start the app with `pnpm dev`.

Open <http://localhost:5173>. Sign in as **Athlete**, open **My progress**, then expand **Fitness tracker**. A coach opens **Athletes**, selects an athlete in their squad and chooses the **Fitness tracker** profile tab. A report appears immediately for a shared demo profile. An athlete can turn assigned-coach sharing off in their tracker. The API checks the grant again on every request. A coach with an already-open report gets an access refresh every 15 seconds while the page is active.

Each eligible demo profile gets six weeks of simulated step counts, resting heart rate, sleep and RMSSD (a heart-rate variability measure). The histories have different personal baselines, weekly activity patterns and gaps. Demo consent also varies by athlete. These reports work without a tracker or API key.

| In the report | What to try |
| --- | --- |
| Weekly sleep change | See how many minutes sleep changed per night, comparing only matching days of the week with readings in both weeks. |
| Sleep and resting heart rate | Compare the athlete's average pulse on days below their sleep midpoint with days at or above it. The report shows how many observations support each average and the average change between consecutive days. |
| Session planning | Enter 45 minutes at effort 6 to see a planned load of 270 AU. Compare 30 minutes at the same effort for a 90 AU difference. |
| Coach follow-up | Flag a check-in on a shared report. The athlete sees it and the coach can mark it complete. |
| Personal export | The athlete can download an English or Hindi PDF from their own report. |

## Enable an institution to use real readings

1. Use a separate live database with real athlete and position records. Set `DEMO_MODE=false` on the API. Use the existing authentication and registry workflows to link an adult athlete to their account, record active development-monitoring consent and assign a coach if needed.
2. In the admin feature flags, add an institution override for `wearables`. Leave the statewide default disabled during the pilot. Under configuration, `wearables.sources` independently controls `file`, `healthConnect` and `googleHealth`. File imports start enabled at participating institutions. Both provider switches start off.
3. The athlete chooses the data source, metrics and sharing permissions before connecting. Changing sources requires erasing the old connection. Open the web page to update coach and regional sharing. Turning off an institution stops new access and collection. The owner can still disconnect and erase from the web page.
4. Choose retention and analysis windows in admin configuration. The reference settings are 180 retained calendar days and at least 14 usable prior days in a 28-day personal baseline. The API scheduler prunes expired readings. Registry withdrawal of development-monitoring consent removes the connection, observations and encrypted provider credentials. The ordinary state export and restore exclude all three private tables.

### Import a daily summary file

As the athlete, select **Athlete-imported daily summaries**, choose the metrics, accept the notice and connect. Save a UTF-8 JSON file in this format and import it. Replace the example date with a day inside the retention period. Steps use whole counts, sleep uses minutes, resting heart rate uses bpm, and HRV uses milliseconds with its stated method.

```json
{
  "readings": [
    { "date": "2026-12-07", "metric": "restingHr", "revision": 1, "value": 56 },
    { "date": "2026-12-07", "metric": "sleepMinutes", "revision": 1, "value": 425 },
    { "date": "2026-12-07", "metric": "steps", "revision": 1, "value": 7210 }
  ]
}
```

Use a higher revision to correct a day. To remove that day's value, submit a higher revision with `"value": null`. Missing days remain gaps. Import at most 512 readings per file.

### Android Health Connect

Enable `healthConnect` in the source configuration. Use a personal Android phone with Health Connect and a watch or app that writes steps, resting heart rate or sleep. A compatible emulator with Health Connect Toolbox can supply test records. Use Android Studio's SDK, platform tools and a JDK compatible with the project's Gradle wrapper. Use the native pilot build on Android 9 or newer with Health Connect available. The standard build retains its existing Android API 24 minimum. The pilot APK links AndroidX Health Connect and requires API 26 to install. When switching build modes, regenerate the ignored Android project from a fresh checkout or clean generated directory. Keep the build flag set throughout the pilot build. On Windows, install CMake 3.31.6 in Android Studio under **SDK Manager → SDK Tools → Show Package Details → CMake**. The pilot uses this version for long native dependency paths.

On a physical phone, point the app at the API origin reachable from the phone. For local USB development, the Android Debug Bridge can forward the API port without exposing the API on the network.

```powershell
adb reverse tcp:4000 tcp:4000
$env:WEARABLE_ANDROID_BUILD = '1'
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:4000'
pnpm --filter @khel/mobile exec expo prebuild --platform android --no-install
pnpm --filter @khel/mobile exec expo run:android
```

Sign in as the athlete on the personal device. From the athlete portal, open **Fitness tracker**, choose the types, read the notice, allow Health Connect access and select **Sync tracker**. Data availability depends on the writer. Android sleep totals aggregate by the local calendar day. For a first test, leave the phone in India time. Check an exact date against the Health Connect display.

The first connection needs the API. After a successful connection the app can capture from its open tracker screen. An upload interrupted by a network failure stays encrypted in local SQLite, bound to the signed-in user and device. The foreground sync scheduler retries after reconnect, checks platform permissions and the current grant, and acknowledges only the snapshot it sent. The device re-reads a bounded 28-day window to reconcile corrections and deletions. Sign-out wipes the local store. To verify removal, delete a source record in Health Connect, sync the phone again and check that date. [Health Connect Toolbox](https://developer.android.com/health-and-fitness/health-connect/test/health-connect-toolbox)

### Fitbit through Google Health

Use a Google Cloud project with Google Health API enabled, a web OAuth client, an allowed test account and a synced compatible tracker. On the API server set the variables below and restart. Register the redirect URI exactly as configured. Use HTTPS for a deployed site. Enable `googleHealth` in admin source configuration. [Google Health setup](https://developers.google.com/health/setup)

| Server variable | Value |
| --- | --- |
| `WEARABLE_GOOGLE_CLIENT_ID` | Web OAuth client ID |
| `WEARABLE_GOOGLE_CLIENT_SECRET` | Its client secret |
| `WEARABLE_GOOGLE_REDIRECT_URI` | The web tracker page, e.g. `http://localhost:5173/wearables` |
| `WEARABLE_TOKEN_KEY` | Stable 32-byte secret encoded as 64 hex characters. Generate with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep this key in the server secret store. |
| `WEARABLE_GOOGLE_WEBHOOK_SECRET` | Optional separate, randomly generated subscriber bearer secret of at least 32 characters. Configure it for provider notifications. |

In the athlete account choose **Fitbit / Google Health**, grant the desired metrics and select **Connect with Google Health**. After returning to the tracker page, select **Finish Google authorization**. **Sync tracker** retrieves daily resting heart rate and RMSSD using the read-only health metrics scope and the Google wearables source family. Athlete-owned PDF exports and assigned-coach sharing follow the selected local grant. Regional reporting is disabled for this source. [Google Health reconciliation](https://developers.google.com/health/reference/rest/v4/users.dataTypes.dataPoints/reconcile)

For optional notifications register the public HTTPS endpoint `/api/v1/wearables/google/notifications` as a Google Health subscriber with the configured bearer header. Subscribe to the permitted daily metrics and enable account revocation/deletion notifications where available. The endpoint validates Google's verification handshakes and signed payloads, coalesces daily changes into a pending refresh, and removes matching connections for account events. The athlete opening the Google connection refreshes the pending window. A manual sync also works without a public endpoint. After a local erasure, the UI tells the athlete if provider revocation needs to be completed in their Google account. [Google webhook registration](https://developers.google.com/health/webhooks) · [Signatures and delivery](https://developers.google.com/health/notifications)

## Reading the analysis

The shared TypeScript engine computes medians, changes and coverage for each metric. It keeps SDNN and RMSSD distinct. Missing data and a zero-spread baseline suppress the affected comparison. The sleep panel pairs a verified mark with sleep on the preceding complete calendar day and groups by test version, measurement method and unit. With at least 12 pairs across six weeks the panel can show a rank correlation and the range obtained by omitting one week at a time. This range describes sensitivity to individual weeks. Athletes and coaches can compare these observations with the recorded training and the athlete's own feedback. Regional totals use small-cell and complementary suppression.

The pilot delivers daily summaries and training decisions based on observed data. Additional device families, matched-workload endurance analysis, calibrated forecasting, a physiological digital twin and field validation are tracked in the [implementation plan](../WEARABLE_INTELLIGENCE_IMPLEMENTATION_PLAN.md). Sign off each connector with an actual wearable and account before using it for a live squad.
