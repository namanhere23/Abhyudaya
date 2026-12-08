// Prepare pinned MediaPipe assets beside the web app for a recording without internet access.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = join(root, 'apps/web');
const out = join(web, 'public/mediapipe');
const { settings } = JSON.parse(
  await readFile(join(root, 'packages/db/seeds/reference/config.json'), 'utf8'),
);
const source = settings.find((item) => item.key === 'video.pose_model').value;
const bytes = process.argv[2] ? await readFile(process.argv[2]) : await download(source.modelUrl);
if (
  createHash('sha256').update(bytes).digest('hex') !==
  '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'
) {
  throw new Error(
    'Unexpected pose model checksum. Check the configured model before preparing the recording.',
  );
}
await mkdir(out, { recursive: true });
const runtime = join(web, 'node_modules/@mediapipe/tasks-vision');
const { version } = JSON.parse(await readFile(join(runtime, 'package.json'), 'utf8'));
if (!source.wasmUrl.endsWith('@' + version + '/wasm')) throw new Error('Pose runtime version mismatch.');
for (const suffix of ['internal.js', 'internal.wasm', 'module_internal.js', 'module_internal.wasm']) {
  const name = 'vision_wasm_' + suffix;
  await copyFile(join(runtime, 'wasm', name), join(out, name));
}
await writeFile(join(out, 'pose.task'), bytes);
await writeFile(join(out, 'source.json'), JSON.stringify(source));
console.log('Local camera model ready. Start or rebuild the web app to use it.');

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error('Could not download the pose model: HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}
