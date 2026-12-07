// Builds a fresh demo database for the end-to-end run (P20): wipes the e2e PGlite folder, applies the
// migrations, loads the reference data and generates the synthetic demo data. Never touches the
// developer's own database (.data/pglite).
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.env.PGLITE_DIR;
if (!dir || !dir.startsWith('.data/e2e')) throw new Error('PGLITE_DIR must point at .data/e2e…');
rmSync(join(root, dir), { recursive: true, force: true });
execFileSync('pnpm', ['--filter', '@khel/db', 'seed:demo'], { cwd: root, stdio: 'inherit', shell: true });
