#!/usr/bin/env node
// Usage: pnpm progress [--quiet]
// Prints the overall progress line + per-phase bars and rewrites the summary block.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseProgress, renderSummary, replaceSummary, progressLine, phaseBars } from './progress-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'IMPLEMENTATION_PROGRESS.md');
const md = readFileSync(file, 'utf8');
const stats = parseProgress(md);
// The project's day is the day in India (AGENTS.md: display in IST), not the UTC date.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
writeFileSync(file, replaceSummary(md, renderSummary(stats, today)));
console.log(progressLine(stats));
if (!process.argv.includes('--quiet')) console.log(phaseBars(stats));
