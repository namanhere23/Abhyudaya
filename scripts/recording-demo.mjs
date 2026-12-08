import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { basename, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

// The video workspace uses its own on-disk database and in-memory delivery adapters.
const root = fileURLToPath(new URL('../', import.meta.url));
const db = join(root, 'packages/db'),
  api = join(root, 'apps/api'),
  web = join(root, 'apps/web');
const envFile = join(root, '.env');
const configured = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
const freshQa = process.argv.includes('--fresh-qa');
const qa = freshQa || process.argv.includes('--qa');
const built = process.argv.includes('--built');
const apiPort = freshQa ? 4136 : qa ? 4126 : 4116,
  webPort = freshQa ? 5306 : qa ? 5296 : 5286;
const allowedModels = Object.fromEntries(
  [
    'META_API_KEY',
    'META_COACHING_MODEL',
    'META_TRANSCRIPTION_MODEL',
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_MODEL',
  ].flatMap((key) => {
    const value = process.env[key] ?? configured[key];
    return value && !qa ? [[key, value]] : [];
  }),
);
const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: '',
  DEMO_MODE: 'true',
  PGLITE_DIR: qa ? '.data/phase25-qa' : '.data/phase25-filming',
  PORT: String(apiPort),
  HOST: '127.0.0.1',
  CORS_ORIGINS: `http://127.0.0.1:${webPort},http://localhost:${webPort}`,
  RATE_LIMIT_MAX: '100000',
  LOG_LEVEL: 'warn',
  JWT_SECRET: randomBytes(32).toString('hex'),
  QR_SIGNING_SECRET: 'local-recording-demo-qr-only',
  SMS_PROVIDER: 'memory',
  OTP_PROVIDER: 'local',
  WHATSAPP_PROVIDER: 'memory',
  EMAIL_PROVIDER: 'memory',
  PUSH_PROVIDER: 'memory',
  FILE_STORAGE_DIR: join(root, '.data', qa ? 'phase25-qa-files' : 'phase25-filming-files'),
  META_API_KEY: '',
  ANTHROPIC_API_KEY: '',
  ...allowedModels,
  VITE_API_URL: `http://127.0.0.1:${apiPort}`,
  E2E_ISOLATED: '1',
  RECORDING_CACHE_DIR: 'node_modules/.vite-recording-' + webPort,
};
const children = new Set();
const startup = new AbortController();
async function announceWhenReady() {
  while (!startup.signal.aborted) {
    try {
      const signal = AbortSignal.any([startup.signal, AbortSignal.timeout(4000)]);
      const [apiResponse, webResponse] = await Promise.all([
        fetch('http://127.0.0.1:' + apiPort + '/api/v1/auth/demo/personas', { signal }),
        fetch('http://127.0.0.1:' + webPort + '/sign-in', { method: 'HEAD', signal }),
      ]);
      if (webResponse.ok && apiResponse.ok && (await apiResponse.json()).length) {
        console.log('Recording workspace ready: http://127.0.0.1:' + webPort + '/sign-in');
        return;
      }
    } catch {
      // The API can still be opening the embedded database while the web page is available.
    }
    await delay(2000, undefined, { ref: false, signal: startup.signal }).catch(() => {});
  }
}
// Keep one launcher per recording database, including while its migrations and seeds are running.
const lock = createServer();
async function reserveWorkspace() {
  await new Promise((resolve, reject) => {
    lock.once('error', reject);
    lock.listen(apiPort + 1, '127.0.0.1', resolve);
  });
}
function launch(cwd, args) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  children.add(child);
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      children.delete(child);
      if (code === 0) resolve();
      else reject(new Error('Demo process stopped: ' + (signal ?? code)));
    });
  });
}
function stop() {
  for (const child of children) child.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
try {
  await reserveWorkspace();
  if (freshQa) {
    const localData = join(root, '.data');
    mkdirSync(localData, { recursive: true });
    const freshDirectory = mkdtempSync(join(localData, 'phase25-qa-'));
    env.PGLITE_DIR = '.data/' + basename(freshDirectory);
    env.FILE_STORAGE_DIR = freshDirectory + '-files';
  }
  if (built && !existsSync(join(web, 'dist/index.html')))
    throw new Error('Build the web app before using --built.');
  await launch(db, ['--import', 'tsx', 'src/cli.ts', 'prepare-recording-demo']);
  const vite = join(
    dirname(createRequire(join(web, 'package.json')).resolve('vite/package.json')),
    'bin/vite.js',
  );
  console.log('Starting the local recording workspace and loading the demo accounts…');
  void announceWhenReady();
  await Promise.race([
    launch(api, ['--import', 'tsx', 'src/server.ts']),
    launch(web, [
      vite,
      ...(built ? ['preview'] : []),
      '--host',
      '127.0.0.1',
      '--port',
      String(webPort),
      '--strictPort',
      '--bypass-lock',
    ]),
  ]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  startup.abort();
  stop();
  if (lock.listening) lock.close();
}
