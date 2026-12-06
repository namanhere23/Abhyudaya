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
const today = new Date().toISOString().slice(0, 10);
writeFileSync(file, replaceSummary(md, renderSummary(stats, today)));
console.log(progressLine(stats));
if (!process.argv.includes('--quiet')) console.log(phaseBars(stats));
