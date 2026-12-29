import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { computeEffectiveTopBar, resolveFfmpeg, wrapLabelText } from '../.apm/skills/screen-recording/scripts/render-recording.mjs';

const renderer = fileURLToPath(new URL('../.apm/skills/screen-recording/scripts/render-recording.mjs', import.meta.url));
let directory;
let source;
let sequence = 0;

function writeStubFfmpeg(dir, { filters = '', encoders = '', includeFfprobe = false } = {}) {
  mkdirSync(dir, { recursive: true });
  const ffmpegPath = join(dir, 'ffmpeg');
  const escapedFilters = filters.replace(/'/g, "'\\''");
  const escapedEncoders = encoders.replace(/'/g, "'\\''");
  writeFileSync(
    ffmpegPath,
    `#!/bin/sh
case "$*" in
  *-filters*)
    printf '%s\\n' '${escapedFilters}'
    ;;
  *-encoders*)
    printf '%s\\n' '${escapedEncoders}'
    ;;
  *)
    exit 0
    ;;
esac
`,
    'utf8',
  );
  chmodSync(ffmpegPath, 0o755);
  let ffprobePath = null;
  if (includeFfprobe) {
    ffprobePath = join(dir, 'ffprobe');
    writeFileSync(ffprobePath, '#!/bin/sh\nexit 0\n', 'utf8');
    chmodSync(ffprobePath, 0o755);
  }
  return { ffmpegPath, ffprobePath };
}

function run(program, args) {
  const result = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function createSource(path, options = []) {
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-n',
    '-f', 'lavfi', '-i', 'color=c=black:s=160x96:r=60:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2',
    '-c:v', 'ffv1', '-pix_fmt', 'bgr0', '-c:a', 'pcm_s16le', ...options, path,
  ]);
}

function render(timeline, video = source, extra = []) {
  const stem = join(directory, `take-${sequence++}`);
  const timelinePath = `${stem}.json`;
  const output = `${stem}.mkv`;
  writeFileSync(timelinePath, JSON.stringify(timeline));
  const result = spawnSync(process.execPath, [renderer, video, timelinePath, output, ...extra], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  assert.ifError(result.error);
  return { ...result, output };
}

function frameHashes(path) {
  return run('ffmpeg', [
    '-v', 'error', '-i', path, '-map', '0:v:0', '-pix_fmt', 'rgb24', '-f', 'framemd5', '-',
  ]).split('\n').filter(line => line && !line.startsWith('#')).map(line => line.split(',').at(-1).trim());
}

function videoInfo(path) {
  const metadata = JSON.parse(run('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_streams', '-show_frames',
    '-show_entries', 'stream=width,height,avg_frame_rate,nb_read_frames:frame=best_effort_timestamp_time',
    '-of', 'json', path,
  ]));
  return {
    streams: metadata.streams.map(({ width, height, avg_frame_rate, nb_read_frames }) => ({
      width, height, avg_frame_rate, nb_read_frames,
    })),
    frames: metadata.frames.map(frame => frame.best_effort_timestamp_time),
  };
}

function audioHash(path) {
  return run('ffmpeg', ['-v', 'error', '-i', path, '-map', '0:a:0', '-c:a', 'copy', '-f', 'hash', '-hash', 'sha256', '-']);
}

function reject(timeline, message, video = source, extra = []) {
  const result = render(timeline, video, extra);
  assert.notEqual(result.status, 0, 'Invalid input must fail');
  assert.match(result.stderr, message);
  assert.equal(existsSync(result.output), false, 'Invalid input must not create an output');
}

before(() => {
  directory = mkdtempSync(join(tmpdir(), 'screen-recording-test-'));
  source = join(directory, 'source.mkv');
  createSource(source);
});

after(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

test('cursor, click, and label overlays preserve video cadence, dimensions, and source audio', () => {
  const result = render({ events: [
    { type: 'step', t: 0, text: 'Ready: 50% [a], b' },
    { type: 'move', t: 0.1, duration_ms: 500, from: [24, 48], to: [110, 60] },
    { type: 'step', t: 0.65, text: '' },
    { type: 'click', t: 0.7, at: [110, 60] },
  ] });
  assert.equal(result.status, 0, result.stderr);
  const input = videoInfo(source);
  const output = videoInfo(result.output);
  assert.deepEqual(output.streams, input.streams);
  assert.equal(output.streams[0].nb_read_frames, '120');
  assert.deepEqual(output.frames, input.frames);
  assert.equal(audioHash(result.output), audioHash(source));
  const original = frameHashes(source);
  const presented = frameHashes(result.output);
  assert.notEqual(presented[0], original[0], 'The opening label and cursor must be visible');
  assert.notEqual(presented[48], presented[110], 'Click animation must differ from the settled cursor');
  assert.notEqual(presented[110], original[110], 'The settled cursor must remain visible');
});

test('labels-only timelines show and clear labels without adding a cursor', () => {
  const result = render({ events: [
    { type: 'step', t: 0, text: 'Label only' },
    { type: 'step', t: 1, text: '' },
  ] });
  assert.equal(result.status, 0, result.stderr);
  const original = frameHashes(source);
  const presented = frameHashes(result.output);
  assert.equal(presented.length, original.length);
  assert.notEqual(presented[10], original[10]);
  assert.deepEqual(presented.slice(60), original.slice(60));
});

test('an empty timeline preserves every decoded frame and audio payload', () => {
  const result = render({ events: [] });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(frameHashes(result.output), frameHashes(source));
  assert.equal(audioHash(result.output), audioHash(source));
});

test('rejects overlapping recorded movements', () => {
  reject({ events: [
    { type: 'move', t: 0, duration_ms: 800, from: [10, 40], to: [60, 40] },
    { type: 'move', t: 0.4, duration_ms: 600, from: [60, 40], to: [100, 40] },
  ] }, /movements must not overlap/i);
});

test('rejects a click before its recorded approach finishes', () => {
  reject({ events: [
    { type: 'move', t: 0, duration_ms: 800, from: [10, 40], to: [60, 40] },
    { type: 'click', t: 0.4, at: [60, 40] },
  ] }, /click occurs before.*movement finishes/i);
});

test('rejects a click that differs from the pointer endpoint', () => {
  reject({ events: [
    { type: 'move', t: 0, duration_ms: 400, from: [10, 40], to: [60, 40] },
    { type: 'click', t: 0.5, at: [90, 40] },
  ] }, /click does not match.*pointer position/i);
});

test('rejects incorrect FPS instead of resampling the recording', () => {
  reject({ events: [] }, /source fps 60 differs from expected 30/i, source, ['--expected-fps', '30']);
});

test('rejects HDR transfer metadata on an 8-bit source', () => {
  const hdr = join(directory, 'hdr.mkv');
  createSource(hdr, [
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0',
    '-x264-params', 'colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc',
  ]);
  const metadata = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', hdr]));
  assert.equal(metadata.streams[0].color_transfer, 'smpte2084');
  reject({ events: [] }, /HDR input.*SDR only/i, hdr);
});

test('rejects source pixels with more than eight bits per component', () => {
  const highDepth = join(directory, 'high-depth.mkv');
  createSource(highDepth, ['-pix_fmt', 'yuv444p10le']);
  reject({ events: [] }, /at most 8 bits per component/i, highDepth);
});

test('refuses to overwrite an existing output by default', () => {
  const timeline = join(directory, 'overwrite.json');
  const output = join(directory, 'existing.mkv');
  writeFileSync(timeline, JSON.stringify({ events: [] }));
  const sentinel = Buffer.from('Existing recording must remain unchanged.');
  writeFileSync(output, sentinel);
  const result = spawnSync(process.execPath, [renderer, source, timeline, output], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /output already exists/i);
  assert.deepEqual(readFileSync(output), sentinel);
});

test('overwrites an existing output when --overwrite or -y is passed', () => {
  const timelineA = join(directory, 'overwrite-a.json');
  const timelineB = join(directory, 'overwrite-b.json');
  const output = join(directory, 'reusable.mkv');
  writeFileSync(timelineA, JSON.stringify({ events: [{ type: 'step', t: 0, text: 'Take A' }] }));
  writeFileSync(timelineB, JSON.stringify({ events: [{ type: 'step', t: 0, text: 'Take B' }] }));
  writeFileSync(output, Buffer.from('stale output'));

  const first = spawnSync(process.execPath, [renderer, source, timelineA, output, '--overwrite'], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  assert.ifError(first.error);
  assert.equal(first.status, 0, first.stderr);
  const hashesA = frameHashes(output);
  assert.notDeepEqual(hashesA, frameHashes(source));

  const second = spawnSync(process.execPath, [renderer, source, timelineB, output, '-y'], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  assert.ifError(second.error);
  assert.equal(second.status, 0, second.stderr);
  const hashesB = frameHashes(output);
  assert.notEqual(hashesB[0], hashesA[0], '-y must replace the existing output with the new render');
});

test('resolveFfmpeg falls back from stripped PATH ffmpeg to a full build and pairs sibling ffprobe', () => {
  const fullFilters = [
    ' .. ass               V->V       Render ASS subtitles.',
    ' T. drawtext          V->V       Draw text.',
  ].join('\n');
  const fullEncoders = ' V....D libx264rgb           libx264 RGB';

  const strippedDir = join(directory, 'stub-stripped');
  const fullDir = join(directory, 'stub-full');
  writeStubFfmpeg(strippedDir, { filters: ' .. scale V->V Scale', encoders: fullEncoders });
  const { ffmpegPath, ffprobePath } = writeStubFfmpeg(fullDir, {
    filters: fullFilters,
    encoders: fullEncoders,
    includeFfprobe: true,
  });

  const resolved = resolveFfmpeg({
    env: { PATH: strippedDir },
    fallbackPaths: [join(directory, 'missing', 'ffmpeg'), ffmpegPath],
  });
  assert.equal(resolved.ffmpeg, ffmpegPath);
  assert.equal(resolved.ffprobe, ffprobePath);

  const withProbeEnv = resolveFfmpeg({
    env: { PATH: strippedDir, FFPROBE_BIN: '/custom/ffprobe' },
    fallbackPaths: [ffmpegPath],
  });
  assert.equal(withProbeEnv.ffmpeg, ffmpegPath);
  assert.equal(withProbeEnv.ffprobe, '/custom/ffprobe');
});

test('resolveFfmpeg honors explicit --ffmpeg and FFMPEG_BIN overrides and rejects incomplete builds', () => {
  const fullFilters = [
    ' .. ass               V->V       Render ASS subtitles.',
    ' T. drawtext          V->V       Draw text.',
  ].join('\n');
  const fullEncoders = ' V....D libx264rgb           libx264 RGB';

  const explicitFull = writeStubFfmpeg(join(directory, 'stub-explicit-full'), {
    filters: fullFilters,
    encoders: fullEncoders,
    includeFfprobe: true,
  });
  const explicitBroken = writeStubFfmpeg(join(directory, 'stub-explicit-broken'), {
    filters: ' .. ass               V->V       Render ASS subtitles.',
    encoders: fullEncoders,
  });

  const viaEnv = resolveFfmpeg({
    env: { FFMPEG_BIN: explicitFull.ffmpegPath },
    fallbackPaths: [],
  });
  assert.equal(viaEnv.ffmpeg, explicitFull.ffmpegPath);
  assert.equal(viaEnv.ffprobe, explicitFull.ffprobePath);

  const viaArg = resolveFfmpeg({
    ffmpeg: explicitFull.ffmpegPath,
    env: { FFMPEG_BIN: explicitBroken.ffmpegPath },
    fallbackPaths: [],
  });
  assert.equal(viaArg.ffmpeg, explicitFull.ffmpegPath);

  assert.throws(
    () => resolveFfmpeg({ ffmpeg: explicitBroken.ffmpegPath, env: {}, fallbackPaths: [] }),
    /missing filter:drawtext.*brew install ffmpeg-full/i,
  );

  assert.throws(
    () => resolveFfmpeg({
      env: { PATH: join(directory, 'stub-explicit-broken') },
      fallbackPaths: [join(directory, 'does-not-exist', 'ffmpeg')],
    }),
    /No FFmpeg binary with drawtext, ass, and libx264rgb found.*brew install ffmpeg-full.*--ffmpeg/i,
  );
});

test('CLI rejects an explicit --ffmpeg binary lacking required filters', () => {
  const timeline = join(directory, 'bad-ffmpeg.json');
  const output = join(directory, 'bad-ffmpeg.mkv');
  writeFileSync(timeline, JSON.stringify({ events: [] }));
  const broken = writeStubFfmpeg(join(directory, 'cli-broken-ffmpeg'), {
    filters: ' .. scale V->V Scale',
    encoders: ' V....D libx264rgb           libx264 RGB',
  });
  const result = spawnSync(process.execPath, [renderer, source, timeline, output, '--ffmpeg', broken.ffmpegPath], {
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing filter:drawtext, filter:ass/i);
  assert.equal(existsSync(output), false);
});

test('resolveFfmpeg scans secondary PATH entries behind a stripped ffmpeg binary', () => {
  const fullFilters = [
    ' .. ass               V->V       Render ASS subtitles.',
    ' T. drawtext          V->V       Draw text.',
  ].join('\n');
  const fullEncoders = ' V....D libx264rgb           libx264 RGB';
  const firstDir = join(directory, 'path-first-stripped');
  const secondDir = join(directory, 'path-second-full');
  writeStubFfmpeg(firstDir, { filters: ' .. scale V->V Scale', encoders: fullEncoders });
  const second = writeStubFfmpeg(secondDir, { filters: fullFilters, encoders: fullEncoders, includeFfprobe: true });

  const resolved = resolveFfmpeg({
    env: { PATH: `${firstDir}:${secondDir}` },
    fallbackPaths: [],
  });
  assert.equal(resolved.ffmpeg, second.ffmpegPath);
  assert.equal(resolved.ffprobe, second.ffprobePath);
});

test('wrapLabelText wraps long Latin and CJK labels cleanly within narrow frame widths', () => {
  const wrappedEn = wrapLabelText('Verify mobile composer Return key inserts newline instead of sending', 360, 15);
  assert.ok(wrappedEn.includes('\n'), 'expected English text to wrap on narrow width');
  const wrappedCjk = wrapLabelText('After：下拉查看前台通知并验证默认端口保活与快捷按钮状态', 240, 18);
  assert.ok(wrappedCjk.includes('\n'), 'expected CJK text to wrap on narrow width');
});

test('render-recording supports --top-bar, named flags, and direct --mp4 PR delivery export', () => {
  const timeline = join(directory, 'topbar.json');
  const mp4 = join(directory, 'topbar-pr.mp4');
  writeFileSync(timeline, JSON.stringify({
    logical_scale: 1,
    initial_pointer: [20, 20],
    events: [
      { type: 'step', t: 0, text: '1/2 · Open' },
      { type: 'move', t: 0.1, duration_ms: 250, from: [20, 20], to: [120, 60] },
      { type: 'click', t: 0.4, at: [120, 60] },
    ],
  }));

  const result = spawnSync(process.execPath, [
    renderer,
    '--input', source,
    '--timeline', timeline,
    '--mp4', mp4,
    '--top-bar', '48',
    '--overwrite',
  ], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(mp4), true);

  const { ffprobe } = resolveFfmpeg();
  const probeOut = JSON.parse(spawnSync(ffprobe, [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,profile,level,width,height,pix_fmt,sample_aspect_ratio,color_space',
    '-of', 'json', mp4,
  ], { encoding: 'utf8' }).stdout);
  const stream = probeOut.streams[0];
  assert.equal(stream.codec_name, 'h264');
  assert.equal(stream.pix_fmt, 'yuv420p');
  assert.equal(stream.sample_aspect_ratio, '1:1');
  assert.ok(Number(stream.level) <= 52, `expected level <= 52, got ${stream.level}`);
  assert.equal(stream.width, 160);
  assert.equal(stream.height, 96 + 48);
});

test('computeEffectiveTopBar auto-expands at 2x/3x logical_scale so wrapped text never overflows', () => {
  assert.equal(computeEffectiveTopBar(0, { maxLines: 2, logicalScale: 2 }), 0);
  assert.equal(computeEffectiveTopBar(72, { maxLines: 1, logicalScale: 1 }), 72);
  // 2x Retina with 2 wrapped lines needs >= 2*30 + 12 + 48 = 120px (> 72)
  const twoXTwoLines = computeEffectiveTopBar(72, { maxLines: 2, logicalScale: 2 });
  assert.ok(twoXTwoLines >= 120 && twoXTwoLines % 2 === 0, `unexpected ${twoXTwoLines}`);
  // 3x iOS single line needs >= 45 + 72 = 117 -> 118px (> 72)
  const threeXSingle = computeEffectiveTopBar(72, { maxLines: 1, logicalScale: 3 });
  assert.ok(threeXSingle >= 118 && threeXSingle % 2 === 0, `unexpected ${threeXSingle}`);
});

test('render-recording --normalize handles non-60fps input and auto-expands --top-bar at 2x scale', () => {
  const vfrSource = join(directory, 'vfr-24fps.mp4');
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=s=320x200:r=24:d=0.6',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', vfrSource,
  ]);
  const timeline = join(directory, 'norm-2x.json');
  const mp4 = join(directory, 'norm-2x.mp4');
  writeFileSync(timeline, JSON.stringify({
    logical_scale: 2,
    events: [
      { type: 'step', t: 0, text: '1/2 · Verify long wrapped caption expands top bar cleanly at 2x scale' },
    ],
  }));

  const result = spawnSync(process.execPath, [
    renderer,
    '--normalize',
    '--input', vfrSource,
    '--timeline', timeline,
    '--top-bar', '72',
    '--mp4', mp4,
    '--overwrite',
  ], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.normalized, true);
  assert.ok(receipt.top_bar > 72, `expected top_bar auto-expanded > 72, got ${receipt.top_bar}`);
  assert.equal(receipt.height, 200 + receipt.top_bar);
  assert.equal(receipt.output_average_fps, '60/1');
});

test('resolveFfmpeg supports custom requiredFilters and requiredEncoders for tart-vnc-record', () => {
  const noFiltersOnlyH264 = writeStubFfmpeg(join(directory, 'stub-h264-only'), {
    filters: ' .. scale V->V Scale',
    encoders: ' V....D libx264 libx264 H.264',
    includeFfprobe: true,
  });
  const resolved = resolveFfmpeg({
    env: { PATH: join(directory, 'stub-h264-only') },
    fallbackPaths: [],
    requiredFilters: [],
    requiredEncoders: ['libx264'],
  });
  assert.equal(resolved.ffmpeg, noFiltersOnlyH264.ffmpegPath);
});

test('click ripple ring centers accurately at click.at across logical_scale and --top-bar', () => {
  const w = 320;
  const h = 320;
  const clickX = 160;
  const clickY = 160;
  const bigSource = join(directory, 'ring-center-source.mkv');
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:r=60:d=1`,
    '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'ultrafast',
    bigSource,
  ]);

  const transparentCursor = join(directory, 'blank-cursor.png');
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=black@0:s=16x16:d=0.1,format=rgba',
    '-frames:v', '1', transparentCursor,
  ]);

  const result = render(
    {
      logical_scale: 2,
      initial_pointer: [clickX, clickY],
      events: [{ type: 'click', t: 0.1, at: [clickX, clickY] }],
    },
    bigSource,
    ['--top-bar', '72', '--cursor', transparentCursor, '--cursor-size', '16', '--overwrite'],
  );
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout);
  const outH = receipt.height;
  const topBar = receipt.top_bar;

  // Sample frame 15 (t = 0.25s, mid-ripple expansion) and compute the ring bounding-box center.
  const raw = spawnSync('ffmpeg', [
    '-v', 'error', '-i', result.output,
    '-vf', "select='eq(n,15)'", '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ], { maxBuffer: 16 * 1024 * 1024 });
  assert.ifError(raw.error);
  assert.equal(raw.status, 0);
  const buf = raw.stdout;

  let minX = w, maxX = -1, minY = outH, maxY = -1;
  for (let y = topBar; y < outH; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 3;
      if (buf[idx] + buf[idx + 1] + buf[idx + 2] > 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  assert.ok(maxX > minX && maxY > minY, 'Expected visible click ripple ring pixels');
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  assert.ok(Math.abs(centerX - clickX) <= 2, `Expected ring centerX ~${clickX}, got ${centerX}`);
  assert.ok(Math.abs(centerY - (clickY + topBar)) <= 2, `Expected ring centerY ~${clickY + topBar}, got ${centerY}`);
});
