#!/usr/bin/env node
// Usage: node scripts/complete-phase.mjs P03 "<phase title>" <passed> <failed> "<notes>" [nextTask]
// Marks every task of the phase done, logs the test run and phase completion, ticks the phase
// checklist, marks the next task active and prints the progress line.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const [phase, title, passed, failed, notes, nextTask] = process.argv.slice(2);
if (!/^P\d{2}$/.test(phase ?? '') || !title || passed === undefined || failed === undefined) {
  console.error('usage: complete-phase.mjs P03 "Title" <passed> <failed> "notes" [P04-T01]');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (...args) => execFileSync('node', [join(root, 'scripts', 'mark-task.mjs'), ...args], { stdio: 'inherit' });
run('done', phase);
if (nextTask) run('active', nextTask);

// The project's day is the day in India (AGENTS.md: display in IST), not the UTC date.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const file = join(root, 'IMPLEMENTATION_PROGRESS.md');
let md = readFileSync(file, 'utf8');
const insertAfterHeader = (header, row) => {
  const sep = '| --- | --- | --- | --- | --- |\n';
  const at = md.indexOf(header);
  if (at < 0) return;
  const sepAt = md.indexOf(sep, at) + sep.length;
  // append after the last row of this table
  let end = sepAt;
  while (md.startsWith('|', end)) end = md.indexOf('\n', end) + 1;
  md = md.slice(0, end) + row + '\n' + md.slice(end);
};
insertAfterHeader('## Test results log', `| ${today} | ${phase} full suite | ${passed} | ${failed} | ${notes ?? ''} |`);
let commit = '';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim();
} catch {
  /* no git */
}
insertAfterHeader('## Phase log', `| ${phase} ${title} | ✅ | ${today} | ${today} | ${commit} |`);
writeFileSync(file, md);

const phaseDoc = join(root, 'implementation', `PHASE_${phase.slice(1)}.md`);
writeFileSync(phaseDoc, readFileSync(phaseDoc, 'utf8').replace(/- \[ \] /g, '- [x] '));
execFileSync('node', [join(root, 'scripts', 'progress.mjs')], { stdio: 'inherit' });
