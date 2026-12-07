// Web first-load budget (P20-T04, NFR-PERF-04: ≤ 250 KB of gzipped JavaScript). Reads the built
// apps/web/dist: the entry script and every module index.html preloads. Lazy route chunks are not counted.
// Usage: pnpm --filter @khel/web build && node scripts/bundle-budget.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = Number(process.env.BUNDLE_BUDGET_KB ?? 250);
const dist = join(import.meta.dirname, '..', 'apps', 'web', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const files = [
  ...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g),
  ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g),
].map((m) => m[1].replace(/^\//, ''));
let total = 0;
for (const f of new Set(files)) {
  const kb = gzipSync(readFileSync(join(dist, f))).length / 1024;
  total += kb;
  console.log(`${kb.toFixed(1).padStart(7)} KB  ${f}`);
}
console.log(`[bundle-budget] first load ${total.toFixed(1)} KB gzipped JS (budget ${BUDGET_KB} KB)`);
process.exit(total <= BUDGET_KB ? 0 : 1);
