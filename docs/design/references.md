# Abhyudaya UI: reference designs and what we took from them

We take patterns from these systems, never branding. Each row names the exact pattern Abhyudaya UI adopts, so
later work stays consistent. The notes come from each system's public documentation. Screenshots were
not captured for this pass; add them under `docs/design/img/` if a pattern is disputed.

| Reference | Pattern adopted | Where it shows up |
| --- | --- | --- |
| **UX4G Design System** (ux4g.gov.in), Government of India | The accessibility floor: WCAG 2.1 AA, 4.5:1 text contrast and 3:1 for UI boundaries, a keyboard path for every component, a visible focus ring that never relies on colour alone. Government content tone: formal but plain, no marketing voice, bilingual labels with the same weight in both scripts | Every component, `:focus-visible` in `app.css`, the copy in `packages/i18n` |
| **GOV.UK Design System** (design-system.service.gov.uk) | *One thing per page* question pages for long flows. An **error summary** at the top that links to each field, plus inline errors beside the field. A *Check your answers* page before a submit that cannot be undone. Buttons that name the action ("Save consent", not "Submit"). The inset-text panel for "what this means" | Athlete registration, consent, grievance and data-request flows; Direction B's "Where attention is needed" panel |
| **UKHSA data dashboard** (ukhsa-dashboard.data.gov.uk) | Headline number, then the trend, then a plain-language sentence. Every chart has **Chart / Table / About** tabs and a download. A short "what this shows" line before any chart | District and state home (S8), report previews, `Chart` component tabs |
| **IBM Carbon** (carbondesignsystem.com): data table, data visualisation, dashboards | Table **toolbar** (filter, column chooser, density, export), batch-action bar that replaces the toolbar when rows are selected, sticky header, compact 32–36 px and regular 48 px rows, expandable rows, **skeleton tables** while loading. The KPI "data summary" strip | `DataTable`, every list page, the data-quality workbench (S12); Direction A's KPI strip |
| **GitHub Primer** (primer.style) | Calm neutral palette with a single accent used only for actions and the current location. **Underline nav** for in-page sections and **segmented control** for view switches (Chart/Table, Compact/Regular). Blank-slate pattern: an icon, one sentence that says why it is empty, and the next action | `Tabs`, segmented controls, `EmptyState` |
| **Kitman Labs iP / Teamworks AMS (Smartabase)**, public marketing screenshots only | Athlete profile with a status-first header (photo, name, status chip, one-line reason), availability and wellness at a glance, injury and return-to-play shown as a timeline | Athlete profile (S5), coach Today (S1) |
| **Our World in Data** grapher | Titles that **state the finding**. Direct labels on lines and points in place of legends. Chart / Table / Sources tabs. Download as PNG and CSV. Muted gridlines and one highlighted series | Shared ECharts theme and `presets.ts`; every chart title in i18n |
| **Linear** | Ctrl/⌘ K command palette, fast list → detail without a full page reload, restrained motion (150–220 ms, no bounce), keyboard shortcuts shown inside menus | `GlobalSearch`, list → detail on alerts and athletes |

## Rules that follow from the references

1. **Accent means "you can act here".** Navy is used for buttons, links, the current nav item and focus.
   It is never used for decoration or to mark a data series.
2. **Status colour means status.** Green, yellow, orange and red appear only on status chips, status mix
   bars and alert severity. They always come with an icon or a text label.
3. **Every chart has three faces:** the chart, the same data as a table, and an "About" view with the
   definition, source and data date. It also offers a download.
4. **Titles state the finding.** "Only Sample Stadium B is above the expected range" is a title.
   "Stalled rate by institution" is an axis label.
5. **Errors are summarised and placed.** Forms show an error summary at the top and the message beside
   the field, with the acceptable range.
