# Prompt: Abhyudaya frontend bug hunt

Paste everything below the line into a fresh agent session at the repo root.

---

You are a QA engineer auditing the Abhyudaya web console (`apps/web`, React 19 + Vite + Tailwind 4 +
Radix) and, second, the Expo mobile app (`apps/mobile`). Read `AGENTS.md`, then PRD §13 (`docs/PRD.md`,
"13.1" to "13.8") so you know the intended behaviour. Your job is to **find and fix frontend defects a real
user would hit**, starting with controls that do not work or cannot be fully seen.

## 1. Set up

1. `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:seed:demo`, then `pnpm dev`
   (API :4000, web :5173). Use the browser tool to open http://localhost:5173.
2. Sign in through the **Demo personas** list on the sign-in page. Audit as each role in turn:
   Coach, Institution head, District sports officer, Directorate, MIS administrator, Athlete, Guardian.
   Each role sees different navigation (`apps/web/src/app/routes.tsx`, `anyOf` permissions).
3. For every role, visit every route it can reach (list them from `routes.tsx`; for `:id` routes,
   follow a real link from a list page so the id exists).

## 2. Run every page through this matrix

Check each page at **1440×900, 1024×768 (tablet), 768×1024, 375×812 (phone)**, in **English and Hindi**,
and in **light and dark** theme (and presenter mode where it exists). Hindi strings are usually 20–40%
longer and Devanagari needs more line height — this is where most clipping hides.

## 3. What counts as a defect (look for all of these)

**Controls that don't work**
- A button, link, menu item, tab, chip, row action or icon button that does nothing on click, throws
  in the console, navigates to the 404 page, or fires a request that fails (check the network panel).
- `onClick` handlers that are empty, `TODO`, or only `console.log`; `<a href="#">`; disabled buttons
  with no visible reason; forms whose submit button never enables, or submits but shows no result.
- Actions that succeed on the server but leave the UI stale (no query invalidation, no toast, no undo
  where PRD §13.1 promises one).
- Keyboard: control not reachable with Tab, Enter/Space doesn't activate it, Escape doesn't close a
  dialog/drawer/popover, focus lost or not returned to the trigger after closing.

**Controls that are partially or fully hidden**
- Buttons clipped by `overflow: hidden`, cut off at the viewport edge, pushed off-screen by long Hindi
  labels, or wrapping so an icon sits on one line and the label on the next.
- Elements covered by another element: sticky header/top bar, the bottom nav on phones, toasts, the
  DEMO watermark, the demo tour overlay, the offline/sync banner, a chart tooltip. Use
  `document.elementFromPoint(centerX, centerY)` on each button's centre — if it isn't the button
  (or a descendant), it is covered.
- Dialog/drawer footers (Save/Cancel) below the fold on a phone with no scroll; dropdowns and
  popovers rendered inside a clipping parent instead of a portal; z-index fights between Radix layers.
- Tables wider than the screen with no horizontal scroll, or a sticky column that hides the action
  column; truncated text with no tooltip or title.
- Touch targets smaller than 44×44 px on phone/tablet (PRD wants 48 dp on mobile).
- Text below 12 px on web / 14 sp on mobile, or contrast under 4.5:1 (3:1 for large text and icons),
  especially in dark theme and on status chips.

**Layout and state bugs**
- Horizontal page scroll (`document.documentElement.scrollWidth > innerWidth`).
- Overlapping text, misaligned grids, KPI tiles of uneven height, charts that don't resize when the
  sidebar collapses or the window changes size, charts rendering at 0 height.
- Missing states from PRD §13.4: no skeleton while loading, blank page instead of an empty state, raw
  error JSON instead of the problem-details message with an error ID and retry, no "no permission"
  message naming the role.
- Untranslated keys showing as `nav.something` or English text in Hindi mode; numbers not in Indian
  grouping; dates not DD-MM-YYYY.
- Console errors/warnings (React key warnings, act() warnings, failed prop types, 4xx/5xx requests).

## 4. Automate the sweep — don't rely on eyeballing

Write a Playwright spec, `e2e/tests/13-ui-sweep.spec.ts`, that reuses `signInAs` from
`e2e/tests/helpers.ts` and, for each role × route × viewport × language:

1. Waits for the page to settle, collects console errors and failed requests.
2. Asserts no horizontal overflow.
3. For every visible `button, a[href], [role=button], [role=tab], [role=menuitem], input, select`:
   - its bounding box lies fully inside the viewport after `scrollIntoViewIfNeeded()` and inside every
     ancestor with `overflow: hidden|clip` (check `scrollWidth > clientWidth` on the element itself too);
   - `elementFromPoint` at its centre hits the element (not covered);
   - it has an accessible name;
   - on phone/tablet, it is at least 44×44 px.
4. Runs `@axe-core/playwright` (add it to `e2e/package.json` if missing) and records serious/critical
   violations.
5. Saves a full-page screenshot to `e2e/artifacts/sweep/<role>/<route>/<viewport>-<lang>.png`.

Keep the sweep as a reporting tool: collect findings into `e2e/artifacts/sweep/report.json` rather
than failing on the first one. Then, separately, **click every non-destructive button** on each page
(skip anything labelled delete/remove/reset/submit-for-real; demo data can be reset with
`pnpm db:reset-demo` if you do change it) and record whether something observable happened: a
navigation, a dialog, a request, a toast, a state change.

Also check the mobile app's logic layer with its existing Vitest suites, and review
`apps/mobile/src/screens/*.tsx` and `components/ui.tsx` by reading the code for the same classes of
defect (hit slop / min touch size, text that can overflow without `numberOfLines`, absolute-positioned
footers that collide with the keyboard or safe area).

## 5. Report, then fix

Write `docs/qa/frontend-bug-report.md` with one row per defect:
`ID | Severity (blocker/major/minor) | Role | Route | Viewport | Lang/theme | What happens | Expected | Screenshot | Likely cause (file:line)`.
Group duplicates that share a root cause (e.g. one `Card` component clipping its footer everywhere) —
fix the shared component once rather than patching each page.

Then fix them, highest severity first, following `AGENTS.md`: semantic tokens only (no raw colours),
all text through i18n in **both** `en.json` and `hi.json`, a regression test for each fix
(Testing Library for components, Playwright for layout), and Conventional Commits scoped by module,
e.g. `fix(web): keep dialog actions visible on phones`. Re-run the sweep after fixing and record the
before/after counts in the report and in `IMPLEMENTATION_PROGRESS.md`. Finish with `pnpm typecheck`,
`pnpm test` and `pnpm test:e2e` all green.

Do not invent fixes for things you did not reproduce. If something is ambiguous (is a disabled
button intentional?), check the PRD and the component's tests first, and list it under "Questions"
in the report instead of guessing.
