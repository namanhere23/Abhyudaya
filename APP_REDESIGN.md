# Abhyudaya mobile app redesign

Working log for the mobile redesign (`apps/mobile`, Expo SDK 58, React Native 0.88). Branch:
`feat/mobile-redesign`, cut from `feat/abhyudaya-redesign` (the web redesign, whose tokens are the source of
truth). Each phase ends with a commit and an update to the **Status** section at the bottom, so a new
session can pick up from there.

---

## 1. Audit (2026-12-08, before any change)

### 1.1 What the app is

One Expo app for every role. After SMS sign-in, the phone is registered as a device and protected by a
PIN. Data lives offline in SQLite (`src/offline`) and syncs with signed pushes and pulls (`src/sync`).

| Phase (from `AppContext`) | Screen |
| --- | --- |
| `loading` | Spinner on `page` colour |
| `signedOut` | `SignInScreen`: mobile number, then the 6-digit SMS code |
| `needsPin` | `CreatePinScreen`: create, then confirm a 4–6 digit PIN (`PinEntry`) |
| `locked` | `UnlockScreen`: PIN, or "forgot PIN" → back to SMS sign-in |
| `ready` | Tabs: **Today · Alerts · Athletes · Tests · More**, each opening stack screens |

Stack screens: RecordSession, Sync, Athlete, Scan (QR), TestDay, CompetitionEntry, Talent, CoachReview,
Achievements, Dashboard (drill-down `SummaryScreen`), VideoCapture (push-up coach), Portal (athlete and
guardian view). The More tab shows modules per capability (`MoreScreen.MODULES`).

**Roles:** coach, test admin, institution head, medical staff, district, division and Directorate
officers, sports scientist, MIS admin, auditor, panel member, athlete and guardian. Everyone gets the
same five tabs; capabilities gate only the More list. An athlete or guardian therefore lands on a coach's
"Today" with no squads, and reaches their own portal three taps deep (More → Portal). This is noted as a
finding; changing the tabs is a navigation change, see §1.4.

### 1.2 What is already good (keep)

- **One component kit** (`src/components/ui.tsx`: Screen, T, Score, Button, Field, Card, Row, Badge, Chip,
  SwitchRow, EmptyState, SectionTitle), used by every screen. There are no raw hex values in screens.
- **Tokens mirror the web** (`src/theme/tokens.ts`), and a test fails if they drift. They already carry
  the web redesign's chalk, Chakra navy and night-indigo palette.
- **Outdoor high-contrast mode**, a light/dark scheme that follows the system, and 48 dp `TOUCH`.
- **Offline is honest:** the sync banner says what will happen, rows carry a sync badge only when unsynced,
  and sign-out warns about unsent changes.
- **Accessibility foundations:** roles, labels, `accessibilityState`, live regions on errors and history,
  and a progress bar role on goal bars.
- `PinEntry` is the most finished screen (stepper, slots, keypad sheet, recovery).
- Long athlete and test lists use `FlatList`.

### 1.3 Inconsistencies and gaps

| # | Finding | Where |
| --- | --- | --- |
| A-1 | **No identity.** System fonts, a PNG mark named `khel-mark.png`, a flat navy block on sign-in, and an app icon, adaptive icon and splash that are not set at all (Expo defaults). | `app.json`, `SignInScreen`, `PinEntry` |
| A-2 | **Text glyphs as tab icons** (`◉ ! ☰ ⏱ ⋯`), `⌫` on the keypad, no icons in rows or empty states. Glyphs render differently per Android OEM font. | `navigation.tsx`, `PinEntry` |
| A-3 | **Typography:** the size scale is fine (12–28), but there are no roles (display, title, label, numeric), `fontWeight` alone (custom weights do not apply on Android), Hindi line height equals English (1.45: matras clip at large scale), and three one-off sizes in `PinEntry` (36, 30, 25). | `ui.tsx` `T`, `PinEntry` |
| A-4 | **Every surface is the same bordered card**, so screens read as identical stacks (Today squads, Athlete consent and metrics, Dashboard KPIs, Portal sections). | most screens |
| A-5 | **Section titles** are 14 px bold muted text: functional, but with no rhythm between sections. | `SectionTitle` |
| A-6 | **No loading skeletons.** Screens render `null` or a centred spinner while SQLite or the API loads; `AthleteScreen` shows an empty screen. | `AthleteScreen`, `RootNavigation`, lists |
| A-7 | **Empty states are a grey sentence**, with no icon or reason, and rarely an action. | `EmptyState` |
| A-8 | **Errors** show raw `e.message` (Dashboard) or a generic line; there is no retry. | `SummaryScreen`, others |
| A-9 | **Charts:** four different bar styles (goal progress, badge progress, level bar, KPI cards), percentiles shown only as text, nothing tappable for exact values. | Athlete, Achievements, Portal, Dashboard |
| A-10 | **Touch targets under 48 dp:** `Chip` (40), and the sync banner (40). | `ui.tsx`, `sync.tsx` |
| A-11 | **No motion and no haptics** anywhere: pressed state is an opacity change, and there is no feedback when a session or result is saved, nor for a personal best. | all |
| A-12 | **Font scaling:** fixed-height boxes (`PinEntry` slots, 48 px; metric tiles, `minHeight` with fixed padding) and row layouts that do not wrap will break at 200%. | `PinEntry`, `AthleteScreen` |
| A-13 | **Copy:** mostly plain and sentence case. A few actions change name mid-flow ("Record session" on Today versus "Log session · 06:30" on a slot), and "Coming soon" modules are listed as dead rows. | `TodayScreen`, `MoreScreen` |
| A-14 | **First launch** goes straight to the SMS form: no sense of what the product is, and no language choice before the first sentence is read. | `SignInScreen` |
| A-15 | Role-blind tabs (see §1.1). | `navigation.tsx` |

### 1.4 Constraints for the redesign

- Presentation layer only: `AppContext`, `offline`, `sync`, `lib` and the API client stay as they are.
  Navigation keeps every route name and parameter.
- Tabs stay the same for every role in this pass (A-15 is recorded, not changed). Making them
  role-aware changes what each role can reach, so it needs a product decision.
- Every visual value comes from tokens; the token sync test with the web stays green.
- No device or emulator is available on this machine (no Android SDK), so visual QA uses the Expo **web**
  build. Frame-rate claims are design intent backed by UI-thread animation, not device measurements.

### 1.5 Identifiers (rename safety)

| Identifier | Current | Decision |
| --- | --- | --- |
| Display name | Abhyudaya (renamed in the web branch) | Keep |
| `scheme` | `abhyudaya` (was `khelpragati`) | Keep. Nothing links to it: no `linking` config, no OAuth redirect, no SMS links. |
| `ios.bundleIdentifier` / `android.package` | `in.gov.up.abhyudaya` (changed in the web branch) | **Revert to `in.gov.up.khelpragati`.** EAS credentials (Android keystore) and any installed preview APKs are keyed to the old ID; changing it makes a different app that cannot update the installed one. |
| Expo `slug` (`naman`), `owner`, EAS `projectId` | unchanged | Keep: tied to the EAS project. |
| SQLite file `khel-pragati.db`, web IndexedDB `khel-pragati-queue` | unchanged | Keep: renaming would orphan queued offline work. |
| QR payload prefix `khel:v1:` | unchanged | Keep: printed on athlete ID cards already issued. |
| Sync header `x-khel-signature` | unchanged | Keep: the API and every installed app sign pushes with it; renaming needs a server that accepts both during a rollout. |
| Export format `khel-pragati-full-export` | accepted alongside `abhyudaya-full-export` | Keep for restoring old backups. |
| Package scope `@khel/*` | unchanged | Keep: internal, touches every import and the lockfile, never seen by users. |
| API URL `abhyudaya-qchd.onrender.com` | already Abhyudaya | Keep |

---

## 2. Design plan

### 2.1 Idea in one line

**The app is a running track at dawn.** Lanes are the structure (lists, charts, progress), the saffron sun
is the one warm thing that moves (milestones, current place, the first launch), and night indigo is where
the day begins (launch, sign-in, PIN). Everything else is chalk-white and quiet, because a coach uses it at
06:15 on a dusty ground.

### 2.2 Colour (six named colours, from the web tokens)

| Name | Value | Role |
| --- | --- | --- |
| **Raat** (night) | `#0A1230` | Launch, sign-in and PIN canvases; the tab bar's active "lane". Never behind dense data. |
| **Chakra** | `#1B3A93` (dark theme `#93AEFF`) | The only action colour: buttons, links, selected state, focus. 10.1:1 on white. |
| **Chalk** | `#F6F5F1` page, `#FFFFFF` surface | Warm, paper-like ground for every working screen. |
| **Ink** | `#12141C`, muted `#464954`, subtle `#5B5E6A` | Text. Subtle stays above 5.4:1 on sunken chalk. |
| **Kesari** (saffron) | decorative `#F08A24`, text-safe `#B4500A` | The sun: the active tab marker, personal bests, the first launch. Max one Kesari element per screen. |
| **Hara** (green) | `#128A4A` | Only inside the 3 px tricolour rule (Kesari, white, Hara) and the launch lanes. |

Status colours (good, watch, serious, critical) keep their existing tokens and always come with an icon and
a label, never colour alone.

### 2.3 Type

**Noto Sans + Noto Sans Devanagari**, the same families as the web, designed together so Latin and
Devanagari share stroke, colour and x-height. The app loads static weights 400, 600 and 800, picks the
family by language (Devanagari carries its own Latin, so mixed strings never switch fonts mid-line), and
sets the weight through `fontFamily`, because Android ignores `fontWeight` for custom fonts.

| Role | Size / line height (en · hi) | Weight | Use |
| --- | --- | --- | --- |
| display | 36 / 40 · 50 | 800, −1.2 tracking (en only) | First launch, PIN and sign-in headlines |
| title | 28 / 34 · 42 | 800 | Screen hero (greeting, athlete name) |
| heading | 20 / 26 · 32 | 700 | Section headings |
| body | 16 / 24 · 26 | 400 | Text |
| label | 14 / 20 · 24 | 600 | Buttons, rows, chips |
| caption | 12 / 16 · 20 | 400 | Metadata, units |
| numeric | 22–40, tabular | 800 | Scores and counts (the "scoreboard") |

Hindi gets about 25% more line height in every role so matras never clip. Every text box grows with font
scale (no fixed heights on text), tested at 200%.

### 2.4 Space, radius, elevation

- **Space:** 4, 8, 12, 16, 24, 32, 48 (`xs` to `xxxl`). Screen gutter 16 (20 on ≥ 600 dp), sections 24
  apart, rows 12 apart.
- **Radius:** 8 for inputs and chips' inner shapes, 12 for cards and buttons, 20 for sheets and the keypad
  panel, pill for status.
- **Elevation:** none at rest. Cards are told apart by **grouping, not shadows**: a section is a plain
  surface with hairline row dividers (the "lane"), and only one hero block per screen gets a fill.
  Shadows only on sheets and the toast.

### 2.5 Components

`Text` roles · `Button` (primary, secondary, quiet, danger; press scale and haptic) · `IconButton` ·
`ListRow` (leading icon, title, meta, trailing value or chevron) · `Section` (heading, optional action, a
grouped surface of rows) · `StatTile` (scoreboard numeral with comparison) · `StatusChip` (icon + label) ·
`Chip` (48 dp) · `Field` and `SearchField` · `LaneBar` (the single chart style) · `Skeleton` blocks that
match the final layout · `EmptyState`, `ErrorState` and `OfflineState` (icon, why, next action) ·
`TricolourRule` · `BrandMark` (SVG) · `Celebration` (personal best).

### 2.6 One chart style: the lane

Every quantity on the phone is a **lane**: a 10 dp track with the value as a filled run and, where there is
one, the norm or target as a tick. Goals, badge progress, levels, percentiles and KPIs all use it.

- One insight per chart: the label states it ("62nd percentile: above most of age group").
- Tap a lane to see its exact value and comparison in place; screen readers get the same sentence.
- Colour-blind safe: a single hue (Chakra) plus the tick and the number, so nothing depends on hue.
- Fits 360 dp: labels go above the lane, never beside it.

### 2.7 Motion principles

1. **Spend boldness once.** Only the first launch performs; working screens settle in 200 ms or less.
2. **Motion explains.** Things move from where they came from (a saved session slides into Today's list,
   the sun climbs as onboarding progresses), never a generic fade-and-rise on every element.
3. **Durations:** 120 ms press, 200 ms state change, 320 ms screen; springs only for things the finger
   moves.
4. **UI thread only** (Reanimated worklets); no JS-driven animation loops.
5. **Haptics confirm, never decorate:** light for selection, success for a save, a single heavy pulse
   for a personal best.
6. **Reduced motion or a low-end device** (≤ 3 GB RAM or Android API < 29): opacity crossfades only,
   with the intro shortened to one still frame and the onboarding text.

### 2.8 Signature first launch: "Pehli kiran" (first light)

1. **Native splash (instant):** Raat with the mark, so every launch, first or not, is fast.
2. **Dawn (first launch only, about 3.5 s, skippable):** eight lane arcs draw out from the horizon. The
   Kesari sun rises from behind them, and the sky warms as one solid dawn layer fades in (no gradient
   wash). A light haptic as the sun clears the horizon. "अभ्युदय" and then "Abhyudaya · rise" settle.
3. **Three onboarding panes**, swiped with parallax (lanes move at 0.3× the text). The sun climbs an arc
   at the top as the progress indicator, instead of dots: *Record on the ground, even offline* ·
   *See every athlete rise* · *Choose your language*. The last pane sets the language before the user
   reads a single form label.
4. **Sign in** continues on Raat, so the whole entry feels like one dawn.
5. **First arrival on Today:** the greeting band carries the small sun, which settles into the Today tab
   marker. Played once, then the band is static.

Later launches: splash, then straight to the PIN. A flag (`introSeen`) is kept in prefs; "Skip" is always
visible, and reduced motion shows the panes with no dawn animation.

### 2.9 Check against the brief (what I revised and why)

- *Onboarding dots* were my first default. **Revised** to the climbing sun: it is the product's meaning
  and the progress indicator at once.
- *A gradient hero on sign-in* was the second default. **Revised** to a flat Raat field with the lane
  mark: gradients were explicitly called out, and the web already proved the flat night reads premium.
- *A card per section* (the current pattern, and the generic one). **Revised** to grouped "lane"
  sections with dividers and one filled hero per screen.
- *All-caps section labels.* **Not used:** headings are sentence-case 20 px.
- *Confetti for achievements* is the default celebration. **Revised** to the sun rising behind the new
  number with one haptic: earned, short (900 ms), and on-brand.
- *Real-time 3D.* **Not used:** with no device to prove 60 fps on a mid-range Android, the depth comes
  from layered SVG and parallax on the UI thread.

---

## 3. Status

| Phase | State | Notes |
| --- | --- | --- |
| 1 Audit and plan | Done | This document |
| 2 Rename | Done | Bundle ID / package restored to `in.gov.up.khelpragati`; `abhyudaya-mark.png`; new app icon, Android adaptive icon (Raat background), splash (Raat, dark `#050916`) and web favicon, rendered from the mark's geometry (script: `apps/mobile/scripts/make-icons.py`). Repo-wide search: only the identifiers in §1.5 still say khel. |
| 3 Design system | Done | `theme/typography.ts` (roles, Noto Sans + Noto Sans Devanagari, per-script leading, 200% cap), `theme/fonts.ts`, `theme/motion.ts` (reduce-motion + low-end detection), `lib/haptics.ts`, tokens (`lineInput`, brand colours, `xxxl`, sheet radius, motion), `components/brand.tsx` (SVG mark, tricolour rule), `components/ui/` (text, button, fields, surfaces, feedback, lane), Lucide tab icons with the saffron marker, Noto headers. Font loading lands with phase 4 (App root). |
| 4 First launch | Done | `screens/intro/DawnScene.tsx` (lanes draw, sun rises, rays and tricolour horizon, two runners lapping; stacked layers moved by view transforms so web and native behave alike), `screens/intro/FirstLaunch.tsx` (four panes, the sun climbs with each, Skip, language choice, `kp.introSeen`), App root (fonts behind the native splash with a 4 s safety, gesture root, intro only for a signed-out new install). Reduced motion, low-end phones and screen readers get the finished frame. The first-arrival band lands with the Today screen in phase 5. |
| 5 Screens | Done | Sign-in and PIN on Raat with the form or keypad on a chalk sheet; Today (header hidden, `DawnBand` hero whose sun rises on the first arrival, squad tiles, "Record the 06:00 session" slot actions, sticky thumb-zone button); Athletes (search, initials, virtualised list, sticky Scan button); Tests; Athlete (hero, lanes for scores, goals and attendance, skeleton); Alerts (notices, skeleton, severity edge, success haptic); More (grouped rows with icons, phone modules first); Sync; Dashboard (two-up KPIs, skeleton, error with retry, grouped drill-down); Portal (percentile lanes with a median tick, goal lanes); Achievements (lanes); Test day (personal-best celebration, `bestValue` and `isPersonalBest` with tests); success haptics on saves. Remaining screens (Talent, Coach review, Competition, Video, Record session) inherit the kit. |
| 6 QA | Done | See §4. |

---

## 4. QA (phase 6)

**Checks:** `pnpm typecheck` clean in every workspace; ESLint clean on `apps/mobile`; mobile tests 78/78
(including the new personal-best helper tests and the web-token sync test), i18n 5/5 (English and Hindi
parity), web 200/200.

**Screenshots:** `apps/mobile/scripts/qa-shots.mjs` drives the Expo web build with Playwright against the
demo API: first launch (dawn, three panes), SMS sign-in with the demo code, PIN creation, Today, Alerts,
Athletes, Tests, More and an athlete profile. Contact sheets per variant are in `docs/design/mobile/`:
`small` (360×740), `large` (412×915), `tablet` (800×1280), `dark`, `hindi`, `large-text` (200%) and
`offline`. Every variant ran the whole flow, signing in as the demo coach against the real API.

**Found in screenshots and fixed:**

| Problem | Fix |
| --- | --- |
| Every primary button invisible on web (an animated `Pressable` lost its style function) | `Button` is a plain `Pressable` around an animated view |
| SVG groups moved with `translateX` props are rejected by react-native-svg on web | Dawn scene split into layers moved by view transforms |
| Lane fill wrong on tablet (36/40 drawn at 25%) | Lane measures its track and animates a pixel width |
| Today greeting wrapped to three lines beside the sunrise; duplicate "Today" header | Date and sunrise on one row, greeting full width; header hidden |
| Dark theme: Raat almost equals the page, so the band, avatar and sign-in sheet lost their edges | Hairline borders; sign-in sheet on the raised surface in dark mode |
| Athletes list full-width on tablets while its search box was centred | List content in the same centred 720 dp column |
| 200%: onboarding text ran under the footer, headlines broke mid-word, PIN title did not grow | Panes scroll vertically; headlines scale to 1.3× at most (body text reaches 200%) |
| Hindi headlines had over-generous leading | Large Devanagari roles at 1.45× line height; running text keeps 1.75× |

**Not verified (no device or emulator on this machine):** frame rate on a mid-range Android phone, native
haptics, the native splash and adaptive icon on a launcher, and TalkBack/VoiceOver. These need one EAS
preview build on a real phone (see §5).

---

## 5. Final report

### Direction

"A running track at dawn." Lanes are the structure (lists, the one chart style), the saffron sun is the
one warm thing that moves (the first launch, the current tab, personal bests), and night indigo (Raat) is
where the day begins (launch, sign-in, PIN). Working screens are chalk-white and calm. Tokens are the
web's: Raat `#0A1230`, Chakra `#1B3A93`, chalk `#F6F5F1`, ink `#12141C`, Kesari `#F08A24` (text-safe
`#B4500A`), Hara `#128A4A`; Noto Sans and Noto Sans Devanagari; 4 dp spacing; radii 8/12/20/pill; motion
120/200/320 ms.

### Screens changed

Sign-in, Create PIN and Unlock, Today, Athletes, Tests, Athlete, Alerts, More, Sync, Dashboard summary,
Portal, Achievements and Test day (with the personal-best celebration). Record session, Competition
entry, Talent, Coach review and Video capture keep their layouts and pick up the new kit (type, buttons,
fields, chips, rows, badges, states) plus success haptics on save. New: the first-launch sequence and the
Today dawn band.

### Renamed, and kept on purpose

Renamed: every user-facing string (English and Hindi), app name, icon, adaptive icon, splash, favicon, mark
asset, docs. Kept, with reasons in §1.5: `ios.bundleIdentifier` / `android.package`
(`in.gov.up.khelpragati`), Expo `slug` / `owner` / EAS `projectId`, the SQLite file and web IndexedDB
names, the `khel:v1:` ID-card QR prefix, the `x-khel-signature` sync header, the old export format name
(still restorable) and the internal `@khel/*` package scope. The deep-link `scheme` is now `abhyudaya`
(nothing linked to the old one).

### Outside the code

- **Store listings / EAS:** the app is still `in.gov.up.khelpragati`. If you want the ID to say Abhyudaya,
  do it before any store release: create the new ID in EAS (new Android keystore, new iOS bundle), and
  note that installed preview builds will not update in place.
- **Firebase / OAuth:** none are configured in this app (no `google-services.json`, no OAuth redirects), so
  nothing to change.
- **A real-device pass:** run one EAS preview build (`eas build -p android --profile preview`) on a
  mid-range Android phone to confirm 60 fps for the dawn, haptics, the adaptive icon and TalkBack labels.

### Known limitations

- Tabs are the same for every role (A-15): an athlete or guardian still reaches their portal through More.
  This needs a product decision.
- The first-launch sequence and celebration were checked on the web build only; the reduced-motion and
  low-end paths were checked by code, not on a device.
- `EXPO_PUBLIC_QA_FONT_SCALE` exists only so the web build can preview 200% text; it is unset in real
  builds.
