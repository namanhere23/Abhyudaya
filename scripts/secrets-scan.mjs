// Scans every file tracked by git for committed credentials (P20-T05). Exit code 1 when anything is found.
// Usage: node scripts/secrets-scan.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { scanFile } from './secrets-lib.mjs';

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const binary = /\.(png|jpe?g|gif|webp|ico|pdf|zip|woff2?|ttf|mp4|wasm|lockb)$/i;
const findings = [];
for (const f of files) {
  if (binary.test(f)) continue;
  let text;
  try {
    text = readFileSync(f, 'utf8');
  } catch {
    continue; // deleted in the working tree
  }
  findings.push(...scanFile(f, text));
}
for (const x of findings) console.log(`${x.path}:${x.line}  ${x.name}`);
console.log(`[secrets-scan] ${files.length} tracked files, ${findings.length} finding(s)`);
process.exit(findings.length ? 1 : 0);
