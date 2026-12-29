import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertReadableSideBySideLayout,
  computePanelRowLayout,
  computeSideBySideLayout,
} from '../.apm/skills/screen-recording/scripts/compose-side-by-side.mjs';
import { resolveFfmpeg } from '../.apm/skills/screen-recording/scripts/render-recording.mjs';

const composer = fileURLToPath(new URL('../.apm/skills/screen-recording/scripts/compose-side-by-side.mjs', import.meta.url));
const verifyScript = fileURLToPath(new URL('../.apm/skills/screen-recording/scripts/verify.mjs', import.meta.url));
let directory;
let ffmpegBin;
let ffprobeBin;

function run(program, args) {
  const result = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

before(() => {
  directory = mkdtempSync(join(tmpdir(), 'screen-recording-sbs-test-'));
  const bins = resolveFfmpeg();
  ffmpegBin = bins.ffmpeg;
  ffprobeBin = bins.ffprobe;
});

after(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

test('computeSideBySideLayout preserves native aspect ratios and produces even dimensions', () => {
  const layout = computeSideBySideLayout({
    leftWidth: 1206,
    leftHeight: 2622,
    rightWidth: 1080,
    rightHeight: 2400,
    panelHeight: 1200,
    topBar: 96,
    bottomBar: 60,
    padding: 48,
    gap: 48,
  });
  assert.equal(layout.left.width, 552);
  assert.equal(layout.left.height, 1200);
  assert.equal(layout.right.width, 540);
  assert.equal(layout.right.height, 1200);
  assert.equal(layout.canvasWidth % 2, 0);
  assert.equal(layout.canvasHeight % 2, 0);
  assert.equal(layout.canvasWidth, 1236);
  assert.equal(layout.canvasHeight, 1356);
});

test('--normalize trims frame-accurately after 60 fps expansion on a long-GOP clip', () => {
  // First 1.0s is pure red, second 1.0s is pure blue, encoded with a single keyframe at t=0.
  const source = join(directory, 'long-gop.mkv');
  run(ffmpegBin, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=red:s=120x240:r=10:d=1',
    '-f', 'lavfi', '-i', 'color=c=blue:s=120x240:r=10:d=1',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map', '[v]', '-c:v', 'libx264', '-g', '300', '-keyint_min', '300', '-sc_threshold', '0',
    '-pix_fmt', 'yuv420p', source,
  ]);

  const normalized = join(directory, 'normalized.mkv');
  const res = run(process.execPath, [
    composer, '--normalize',
    '--input', source,
    '--output', normalized,
    '--trim-start', '1.05',
    '--duration', '0.5',
    '--fps', '60',
  ]);
  const info = JSON.parse(res);
  assert.equal(info.width, 120);
  assert.equal(info.height, 240);

  // Verify the very first frame is blue (not red from a coarse keyframe seek) and cadence is exact 60 fps.
  const verify = JSON.parse(run(process.execPath, [verifyScript, '--video', normalized, '--cadence']));
  assert.equal(verify.decode.ok, true);
  assert.equal(verify.frames, 30);
  // Matroska stores millisecond timestamps (16 ms / 17 ms for 60 fps).
  assert.ok(verify.cadence.minMs >= 16 && verify.cadence.minMs <= 17, `unexpected minMs ${verify.cadence.minMs}`);
  assert.ok(verify.cadence.maxMs >= 16 && verify.cadence.maxMs <= 17, `unexpected maxMs ${verify.cadence.maxMs}`);
  assert.equal(verify.cadence.over20ms, 0);

  const probePixel = run(ffmpegBin, [
    '-hide_banner', '-loglevel', 'error',
    '-i', normalized, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ]);
  // Check that blue channel dominates red channel on frame 0
  const buf = Buffer.from(probePixel, 'latin1');
  assert.ok(buf[2] > 180 && buf[0] < 60, `Expected blue frame 0 after trim-start=1.05, got RGB(${buf[0]},${buf[1]},${buf[2]})`);
});

test('side-by-side assembly preserves setsar=1, draws captions, and emits verified H.264 MP4', () => {
  const left = join(directory, 'left.mkv');
  const right = join(directory, 'right.mkv');
  run(ffmpegBin, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=0x1e293b:s=120x260:r=60:d=0.5',
    '-c:v', 'libx264rgb', '-crf', '0', left,
  ]);
  run(ffmpegBin, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=0x111827:s=108x240:r=60:d=0.5',
    '-c:v', 'libx264rgb', '-crf', '0', right,
  ]);

  const master = join(directory, 'sbs.mkv');
  const mp4 = join(directory, 'sbs.mp4');
  const out = JSON.parse(run(process.execPath, [
    composer,
    '--left', left,
    '--right', right,
    '--output', master,
    '--mp4', mp4,
    '--left-label', 'iOS Simulator',
    '--right-label', 'Android Emulator',
    '--panel-height', '240',
    '--top-bar', '40',
    '--bottom-bar', '36',
    '--padding', '16',
    '--gap', '16',
  ]));

  assert.equal(existsSync(master), true);
  assert.equal(existsSync(mp4), true);
  assert.equal(out.layout.left.width, 110);
  assert.equal(out.layout.right.width, 108);

  const sar = run(ffprobeBin, [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=sample_aspect_ratio,pix_fmt,codec_name',
    '-of', 'json', mp4,
  ]);
  const stream = JSON.parse(sar).streams[0];
  assert.equal(stream.codec_name, 'h264');
  assert.equal(stream.pix_fmt, 'yuv420p');
  assert.equal(stream.sample_aspect_ratio, '1:1');

  const verify = JSON.parse(run(process.execPath, [verifyScript, '--video', mp4, '--cadence']));
  assert.equal(verify.decode.ok, true);
  assert.equal(verify.frames, 30);
  assert.equal(verify.cadence.over20ms, 0);
});

test('N-panel side-by-side supports 3 panels (iOS + Android + HarmonyOS) with direct --mp4 output', () => {
  const rowLayout = computePanelRowLayout({
    panels: [
      { width: 1206, height: 2622 },
      { width: 1080, height: 2400 },
      { width: 760, height: 1682 },
    ],
    panelHeight: 240,
    topBar: 40,
    bottomBar: 36,
    padding: 16,
    gap: 16,
  });
  assert.equal(rowLayout.panels.length, 3);
  assert.equal(rowLayout.canvasWidth % 2, 0);
  assert.equal(rowLayout.canvasHeight % 2, 0);

  const p1 = join(directory, 'p1.mkv');
  const p2 = join(directory, 'p2.mkv');
  const p3 = join(directory, 'p3.mkv');
  for (const [p, color] of [[p1, '0x1e293b'], [p2, '0x111827'], [p3, '0x1f2937']]) {
    run(ffmpegBin, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', `color=c=${color}:s=108x240:r=60:d=0.4`,
      '-c:v', 'libx264rgb', '-crf', '0', p,
    ]);
  }
  const mp4 = join(directory, 'three-way.mp4');
  const out = JSON.parse(run(process.execPath, [
    composer,
    '--panel', p1, '--panel-label', 'iOS',
    '--panel', p2, '--panel-label', 'Android',
    '--panel', p3, '--panel-label', 'HarmonyOS',
    '--mp4', mp4,
    '--panel-height', '240',
    '--top-bar', '40',
    '--bottom-bar', '36',
    '--padding', '16',
    '--gap', '16',
    '--overwrite',
  ]));
  assert.equal(existsSync(mp4), true);
  assert.equal(out.layout.panels.length, 3);

  const verify = JSON.parse(run(process.execPath, [verifyScript, mp4, '--cadence', '--expected-fps', '60']));
  assert.equal(verify.decode.ok, true);
  assert.equal(verify.stream.sample_aspect_ratio, '1:1');
  assert.ok(Number(verify.stream.level) <= 52);
  assert.deepEqual(verify.warnings, []);
});

test('--normalize auto-probes duration when --duration is omitted', () => {
  const clip = join(directory, 'auto-dur-src.mp4');
  run(ffmpegBin, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=green:s=120x160:r=24:d=0.6',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
  ]);
  const outMkv = join(directory, 'auto-dur-out.mkv');
  const res = JSON.parse(run(process.execPath, [
    composer, '--normalize',
    '--input', clip,
    '--output', outMkv,
    '--trim-start', '0.1',
    '--fps', '60',
    '--overwrite',
  ]));
  assert.equal(existsSync(outMkv), true);
  assert.ok(res.duration >= 0.45 && res.duration <= 0.55, `unexpected auto-probed duration ${res.duration}`);
});

test('assertReadableSideBySideLayout rejects overly wide desktop Before/After stitching unless --allow-wide is set', () => {
  const desktopPair = computeSideBySideLayout({
    leftWidth: 1280,
    leftHeight: 800,
    rightWidth: 1280,
    rightHeight: 800,
    panelHeight: 1200,
  });
  assert.equal(desktopPair.canvasWidth, 3984);
  assert.throws(
    () => assertReadableSideBySideLayout(desktopPair),
    /too wide for readable PR playback.*separate Before and After MP4/i,
  );
  // Even at smaller height, two landscape 16:10 panels exceed the 2.2:1 aspect limit
  const shrunkDesktopPair = computeSideBySideLayout({
    leftWidth: 1280,
    leftHeight: 800,
    rightWidth: 1280,
    rightHeight: 800,
    panelHeight: 720,
  });
  assert.throws(
    () => assertReadableSideBySideLayout(shrunkDesktopPair),
    /too wide for readable PR playback/i,
  );
  assert.doesNotThrow(() => assertReadableSideBySideLayout(desktopPair, { allowWide: true }));

  // Narrow portrait mobile Before/After stays well within readable width & aspect bounds
  const mobilePair = computeSideBySideLayout({
    leftWidth: 500,
    leftHeight: 900,
    rightWidth: 500,
    rightHeight: 900,
    panelHeight: 900,
  });
  assert.doesNotThrow(() => assertReadableSideBySideLayout(mobilePair));
});

test('CLI rejects overly wide desktop side-by-side inputs without --allow-wide', () => {
  const wideA = join(directory, 'wide-a.mkv');
  const wideB = join(directory, 'wide-b.mkv');
  for (const [p, color] of [[wideA, '0x1e293b'], [wideB, '0x111827']]) {
    run(ffmpegBin, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', `color=c=${color}:s=1280x800:r=60:d=0.2`,
      '-c:v', 'libx264rgb', '-crf', '0', p,
    ]);
  }
  const rejected = spawnSync(process.execPath, [
    composer, '--left', wideA, '--right', wideB,
    '--mp4', join(directory, 'rejected.mp4'), '--overwrite',
  ], { encoding: 'utf8' });
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /too wide for readable PR playback/i);
});
