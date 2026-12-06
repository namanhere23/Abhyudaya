// Parses IMPLEMENTATION_PROGRESS.md task tables and renders the summary block.
export const STATUS = { done: '✅', active: '🟦', todo: '⬜', blocked: '⛔' };

const TASK_ROW = /^\|\s*(P(\d{2})-T\d{2})\s*\|\s*(.+?)\s*\|\s*(✅|🟦|⬜|⛔)\s*\|\s*$/u;
const PHASE_HEADING = /^###\s+(P\d{2})\s+—\s+(.+)$/u;
const TEST_ROW = /^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(.+?)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(.*?)\s*\|\s*$/u;

export function parseProgress(markdown) {
  const phases = new Map();
  const tests = [];
  let current = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = PHASE_HEADING.exec(line);
    if (heading) {
      current = { id: heading[1], title: heading[2].trim(), tasks: [] };
      phases.set(current.id, current);
      continue;
    }
    const row = TASK_ROW.exec(line);
    if (row) {
      const phaseId = `P${row[2]}`;
      const phase = phases.get(phaseId) ?? current;
      phase?.tasks.push({ id: row[1], title: row[3], status: row[4] });
      continue;
    }
    const t = TEST_ROW.exec(line);
    if (t) tests.push({ date: t[1], scope: t[2], passed: Number(t[3]), failed: Number(t[4]), notes: t[5] });
  }
  const list = [...phases.values()].filter((p) => p.tasks.length > 0);
  const all = list.flatMap((p) => p.tasks);
  const count = (s) => all.filter((t) => t.status === s).length;
  const phasesDone = list.filter((p) => p.tasks.every((t) => t.status === STATUS.done));
  const active = list.find((p) => !p.tasks.every((t) => t.status === STATUS.done)) ?? null;
  return {
    phases: list,
    totalTasks: all.length,
    done: count(STATUS.done),
    inProgress: count(STATUS.active),
    blocked: count(STATUS.blocked),
    phasesDone: phasesDone.length,
    active,
    lastTest: tests.at(-1) ?? null,
  };
}

export function percent(stats) {
  return stats.totalTasks === 0 ? 0 : Math.round((stats.done / stats.totalTasks) * 1000) / 10;
}

export function renderSummary(stats, today) {
  const test = stats.lastTest
    ? `${stats.lastTest.passed} passed / ${stats.lastTest.failed} failed (${stats.lastTest.date}, ${stats.lastTest.scope})`
    : '—';
  const active = stats.active ? `${stats.active.id} — ${stats.active.title}` : 'All phases complete';
  return [
    '<!-- SUMMARY:START -->',
    '| Item | Value |',
    '| --- | --- |',
    `| Overall completion | ${percent(stats)}% |`,
    `| Phases completed | ${stats.phasesDone} / ${stats.phases.length} |`,
    `| Tasks completed | ${stats.done} / ${stats.totalTasks} |`,
    `| Tasks in progress | ${stats.inProgress} |`,
    `| Tasks blocked | ${stats.blocked} |`,
    `| Current active phase | ${active} |`,
    `| Tests (last full run) | ${test} |`,
    `| Last updated | ${today} |`,
    '<!-- SUMMARY:END -->',
  ].join('\n');
}

export function replaceSummary(markdown, summary) {
  return markdown.replace(/<!-- SUMMARY:START -->[\s\S]*?<!-- SUMMARY:END -->/u, summary);
}

export function progressLine(stats) {
  const phaseNo = stats.active ? Number(stats.active.id.slice(1)) : stats.phases.length;
  const tests = stats.lastTest ? ` · tests ${stats.lastTest.passed} passed / ${stats.lastTest.failed} failed` : '';
  return `[Khel Pragati] Phase ${String(phaseNo).padStart(2, '0')}/${stats.phases.length} · tasks ${stats.done}/${stats.totalTasks} (${percent(stats)}%) · pending ${stats.totalTasks - stats.done}${tests}`;
}

export function phaseBars(stats, width = 20) {
  return stats.phases
    .map((p) => {
      const d = p.tasks.filter((t) => t.status === STATUS.done).length;
      const filled = Math.round((d / p.tasks.length) * width);
      const mark = d === p.tasks.length ? '✔' : p.tasks.some((t) => t.status !== STATUS.todo) ? '▶' : ' ';
      return `${mark} ${p.id} [${'█'.repeat(filled)}${'·'.repeat(width - filled)}] ${String(d).padStart(2)}/${String(p.tasks.length).padEnd(2)} ${p.title}`;
    })
    .join('\n');
}
