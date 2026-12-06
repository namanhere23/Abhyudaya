#!/usr/bin/env node
// Usage: node scripts/mark-task.mjs <done|active|todo|blocked> P07-T01 [P07-T02 ...]  (or P07 for a whole phase)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { STATUS } from './progress-lib.mjs';

const [statusName, ...ids] = process.argv.slice(2);
const status = STATUS[statusName];
if (!status || ids.length === 0) {
  console.error('usage: mark-task.mjs <done|active|todo|blocked> <task or phase ids...>');
  process.exit(1);
}
const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'IMPLEMENTATION_PROGRESS.md');
let md = readFileSync(file, 'utf8');
let changed = 0;
md = md.replace(/^\|\s*(P\d{2}-T\d{2})\s*\|(.+?)\|\s*(✅|🟦|⬜|⛔)\s*\|\s*$/gmu, (line, id, title) => {
  const hit = ids.some((x) => x === id || (x.length === 3 && id.startsWith(`${x}-`)));
  if (!hit) return line;
  changed++;
  return `| ${id} |${title}| ${status} |`;
});
writeFileSync(file, md);
console.log(`marked ${changed} task(s) ${status}`);
