# Wearable intelligence pilot

The [delivery plan](../WEARABLE_INTELLIGENCE_IMPLEMENTATION_PLAN.md) specifies consent, source contracts, role views and validation gates. The [operator guide](../docs/wearable-pilot.md) covers installation, synthetic data, Android setup, Google credentials, daily imports, erasure and expected results.

| Area | Implemented |
| --- | --- |
| Consent and data | Default-off institutional pilot and provider switches, adult registry purpose check, own-device binding, per-metric consent, optional coaching and regional sharing, audited sensitive routes, retention and export/restore exclusions |
| Ingestion | Versioned append-only daily observations, exact replay handling, correction and deletion, simulator, file import, signed Android snapshots, OAuth cloud sync and signed change notifications |
| Evidence | Shared personal median, scaled MAD, separated HRV methods, coverage, verified assessments and attendance-derived load, protocol-specific exploratory sleep comparisons and session arithmetic |
| Experience | English/Hindi web athlete and coach views, Android capture and summary, bounded scope for officers, protected personal PDF and scoped preparation follow-ups in competition roadmaps |
| Field gates | Real tracker and provider round-trips, production PostgreSQL concurrency and scale, operational sign-off and protocol validation. Additional fleet adapters and prospective predictive models depend on the corresponding gates in the delivery plan. |

The full regression suite passed 955 tests in 155 files. All 29 runnable browser checks passed across the main run and targeted rerun. Seven opt-in screenshot checks were skipped. The native Android x86_64 debug APK built with Health Connect, installed on an Android 15 emulator, and launched its main activity. The Android Metro export, workspace type checks, lint and web production build passed. The setup guide distinguishes these checks from a physical-device or live-account trial.

The athlete profile and personal portal now open scoped tracker histories directly. Six-week demo histories include variable coverage and explicit synthetic sharing choices. The web, Android and personal PDF show same-weekday sleep changes and paired sleep–pulse evidence when enough days are available.

The 9 December profile update passed 959 tests across 156 files and all 30 runnable browser checks. Seven opt-in design screenshots were skipped. The athlete PDF downloaded successfully on the local demo and the coach export request returned 403.

The first implementation recomputes summaries on read. Android reconciles bounded calendar windows and uses an encrypted retry slot. Cloud change notifications request a refresh on the next athlete visit. The initial deployment uses one source per athlete to keep measurement methods comparable.
