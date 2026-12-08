import { describe, it, expect } from 'vitest';
import { parseProgress, renderSummary, replaceSummary, progressLine, percent } from './progress-lib.mjs';

const sample = `
<!-- SUMMARY:START -->
old
<!-- SUMMARY:END -->
## Test results log
| Date | Scope | Passed | Failed | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-06 | full | 10 | 0 | ok |
| 2026-12-07 | full | 12 | 1 | flaky |
### P01 — Foundation
| Task | Title | Status |
| --- | --- | --- |
| P01-T01 | A | ✅ |
| P01-T02 | B | ✅ |
### P02 — Core
| Task | Title | Status |
| --- | --- | --- |
| P02-T01 | C | 🟦 |
| P02-T02 | D | ⛔ |
| P02-T03 | E | ⬜ |
`;

describe('progress reporter', () => {
  it('counts tasks and phases', () => {
    const s = parseProgress(sample);
    expect(s.totalTasks).toBe(5);
    expect(s.done).toBe(2);
    expect(s.inProgress).toBe(1);
    expect(s.blocked).toBe(1);
    expect(s.phasesDone).toBe(1);
    expect(s.active?.id).toBe('P02');
    expect(percent(s)).toBe(40);
    expect(s.lastTest).toMatchObject({ passed: 12, failed: 1 });
  });

  it('renders an idempotent summary', () => {
    const s = parseProgress(sample);
    const once = replaceSummary(sample, renderSummary(s, '2026-12-06'));
    const twice = replaceSummary(once, renderSummary(parseProgress(once), '2026-12-06'));
    expect(twice).toBe(once);
    expect(once).toContain('| Tasks completed | 2 / 5 |');
  });

  it('prints a terminal progress line', () => {
    expect(progressLine(parseProgress(sample))).toBe(
      '[Khel Pragati] Phase 02/2 · tasks 2/5 (40%) · pending 3 · tests 12 passed / 1 failed',
    );
  });

  it('parses the real progress file', async () => {
    const { readFileSync } = await import('node:fs');
    const s = parseProgress(readFileSync(new URL('../IMPLEMENTATION_PROGRESS.md', import.meta.url), 'utf8'));
    expect(s.phases).toHaveLength(22);
    expect(s.totalTasks).toBe(208);
  });
});
