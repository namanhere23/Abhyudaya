// Assemble the five real browser captures into a chaptered MP4 with optional English captions.
import { spawnSync } from 'node:child_process';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../.data/recordings/', import.meta.url));
const encoder = process.env.FFMPEG_PATH || 'ffmpeg';
const chapters = [
  [
    '01-camera-drills',
    'Teach the camera a new drill',
    'A coach changes the bottom hold to two seconds and scores the same three attempts again.',
  ],
  [
    '02-living-handover',
    'Living Handover',
    'The incoming coach asks about the chalk marks. The answer links to the original coaching note.',
  ],
  [
    '03-coach-and-athletes',
    'Coach and athletes',
    'Follow the squad from the roster through training, assessments, competitions, achievements and planning.',
  ],
  [
    '04-directorate',
    'Directorate',
    'Explore state trends, facilities, data quality, selection events, reports and planning scenarios.',
  ],
  ['05-family', 'Family portal', 'A guardian opens the family portal and reads notifications.'],
];

function duration(file) {
  const probe = spawnSync(encoder, ['-hide_banner', '-i', file], { encoding: 'utf8', windowsHide: true });
  if (probe.error) throw probe.error;
  const match = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(probe.stderr);
  if (!match) throw new Error('Unable to read the duration of ' + file);
  return Math.round((Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000);
}

function timestamp(ms) {
  return new Date(ms).toISOString().slice(11, 23).replace('.', ',');
}

const temp = await mkdtemp(join(dir, '.encode-'));
try {
  const list = [],
    captions = [],
    metadata = [';FFMETADATA1', 'title=Abhyudaya jury walkthrough'];
  let elapsed = 0;
  for (const [name, title, caption] of chapters) {
    const length = duration(join(dir, name + '.webm'));
    list.push("file '../" + name + ".webm'");
    metadata.push(
      '[CHAPTER]',
      'TIMEBASE=1/1000',
      'START=' + elapsed,
      'END=' + (elapsed + length),
      'title=' + title,
    );
    captions.push(
      String(captions.length + 1) +
        '\n' +
        timestamp(elapsed) +
        ' --> ' +
        timestamp(elapsed + Math.min(length, 6500)) +
        '\n' +
        caption +
        '\n',
    );
    elapsed += length;
  }
  const manifest = join(temp, 'clips.txt'),
    meta = join(temp, 'chapters.txt'),
    subs = join(temp, 'subtitles.srt');
  await Promise.all([
    writeFile(manifest, list.join('\n')),
    writeFile(meta, metadata.join('\n')),
    writeFile(subs, captions.join('\n')),
  ]);
  const movie = join(temp, 'walkthrough.mp4');
  const encoded = spawnSync(
    encoder,
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      manifest,
      '-f',
      'ffmetadata',
      '-i',
      meta,
      '-i',
      subs,
      '-map',
      '0:v:0',
      '-map',
      '2:s:0',
      '-map_metadata',
      '1',
      '-map_chapters',
      '1',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-c:s',
      'mov_text',
      '-metadata:s:s:0',
      'language=eng',
      '-movflags',
      '+faststart',
      movie,
    ],
    { stdio: 'inherit', windowsHide: true },
  );
  if (encoded.error) throw encoded.error;
  if (encoded.status !== 0) throw new Error('Could not encode the jury walkthrough.');
  if (Math.abs(duration(movie) - elapsed) > 1000)
    throw new Error('Encoded duration does not match the five chapters.');
  const dest = join(dir, 'Abhyudaya-jury-walkthrough.mp4');
  await rename(movie, dest);
  console.log('Saved ' + dest + ' (' + Math.round(elapsed / 1000) + ' seconds, five chapters).');
} finally {
  await rm(temp, { recursive: true, force: true });
}
