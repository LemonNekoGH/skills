import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  analyzeFrameBorderGeometry,
  checkSampleAspectRatio,
  checkStreamCompatibility,
  formatAsymmetricRightBlankWarning,
  parseFrameTimestamps,
  parsePpmFrame,
  summarizeTimestampDeltas,
} from '../.apm/skills/screen-recording/scripts/verify.mjs';

const verifyScript = fileURLToPath(new URL('../.apm/skills/screen-recording/scripts/verify.mjs', import.meta.url));
let directory;

before(() => {
  directory = mkdtempSync(join(tmpdir(), 'screen-recording-verify-test-'));
});

after(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

function runVerify(video, extraArgs = []) {
  const res = spawnSync(process.execPath, [verifyScript, '--video', video, ...extraArgs], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  assert.ifError(res.error);
  assert.equal(res.status, 0, res.stderr);
  return JSON.parse(res.stdout);
}

function runFfmpeg(args) {
  const res = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    encoding: 'utf8',
  });
  assert.ifError(res.error);
  assert.equal(res.status, 0, res.stderr);
}

function makeSyntheticRgbFrame(width, height, fillPixel) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fillPixel(x, y);
      const offset = (y * width + x) * 3;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
    }
  }
  return data;
}

test('parseFrameTimestamps ignores trailing blank lines and SEI side-data suffixes', () => {
  const sample = [
    '0.000000,H.26[45] User Data Unregistered SEI message',
    '0.016667',
    '0.033333,side_data',
    '0.050000',
    '',
    '   ',
  ].join('\n');
  const times = parseFrameTimestamps(sample, 600);
  assert.deepEqual(times, [0, 0.016667, 0.033333, 0.05]);
  const summary = summarizeTimestampDeltas(times);
  assert.deepEqual(summary, {
    samples: 3,
    medianMs: 16.67,
    meanMs: 16.67,
    minMs: 16.67,
    maxMs: 16.67,
    over20ms: 0,
    nonMonotonicCount: 0,
    zeroDeltaCount: 0,
  });

  const broken = summarizeTimestampDeltas([0, 0.016667, 0.016667, 0.005, 0.03]);
  assert.equal(broken.nonMonotonicCount, 1);
  assert.equal(broken.zeroDeltaCount, 1);
});

test('checkStreamCompatibility flags H.264 level > 5.2, abnormal MP4 r_frame_rate, >10 MiB MP4, and low fps', () => {
  const warnings = checkStreamCompatibility(
    { codec_name: 'h264', level: 62, r_frame_rate: '2000/1', avg_frame_rate: '30/1' },
    { videoPath: '/tmp/out.mp4', bytes: 11 * 1024 * 1024, expectedFps: 60 },
  );
  assert.equal(warnings.length, 4);
  assert.match(warnings[0], /level 6\.2/i);
  assert.match(warnings[1], /r_frame_rate/i);
  assert.match(warnings[2], /10 MiB/i);
  assert.match(warnings[3], /expected-fps 60/i);

  // Clean 60fps MP4 under 10 MiB yields no warnings.
  assert.deepEqual(
    checkStreamCompatibility(
      { codec_name: 'h264', level: 51, r_frame_rate: '60/1', avg_frame_rate: '60/1' },
      { videoPath: '/tmp/ok.mp4', bytes: 2 * 1024 * 1024, expectedFps: 60 },
    ),
    [],
  );
});

test('checkSampleAspectRatio accepts square or unset SAR and warns on non-square SAR', () => {
  assert.equal(checkSampleAspectRatio(undefined), null);
  assert.equal(checkSampleAspectRatio(null), null);
  assert.equal(checkSampleAspectRatio(''), null);
  assert.equal(checkSampleAspectRatio('N/A'), null);
  assert.equal(checkSampleAspectRatio('0:1'), null);
  assert.equal(checkSampleAspectRatio('1:1'), null);
  assert.equal(checkSampleAspectRatio('2:2'), null);

  const warning = checkSampleAspectRatio('43:50');
  assert.ok(warning);
  assert.match(warning, /sample_aspect_ratio/i);
  assert.match(warning, /43:50/);
});

test('parsePpmFrame decodes binary P6 frames including comment lines', () => {
  const header = Buffer.from('P6\n# test comment\n2 1\n255\n', 'ascii');
  const pixels = Buffer.from([10, 20, 30, 40, 50, 60]);
  const parsed = parsePpmFrame(Buffer.concat([header, pixels]));
  assert.ok(parsed);
  assert.equal(parsed.width, 2);
  assert.equal(parsed.height, 1);
  assert.deepEqual([...parsed.data], [10, 20, 30, 40, 50, 60]);
});

test('analyzeFrameBorderGeometry distinguishes full-width, asymmetric right-blank, centered, and solid frames', () => {
  const width = 500;
  const height = 80;

  // Clean full-width UI (dark header + body across all columns).
  const fullWidth = makeSyntheticRgbFrame(width, height, (x, y) => (y < 20 ? [24, 34, 52] : [245, 245, 248]));
  const fullAnalysis = analyzeFrameBorderGeometry(fullWidth, width, height);
  assert.equal(fullAnalysis.isSolidFrame, false);
  assert.equal(fullAnalysis.asymmetricRightBlank, false);
  assert.equal(fullAnalysis.contentRightEdgeRatio, 1);
  assert.equal(formatAsymmetricRightBlankWarning(fullAnalysis), null);

  // Asymmetric right blank strip simulating 430/500 macOS Chromium squeeze (14% blank right).
  const squeezed = makeSyntheticRgbFrame(430, height, (x, y) => {
    if (x >= 370) return [255, 255, 255];
    return y < 20 ? [24, 34, 52] : [230, 236, 244];
  });
  const squeezedAnalysis = analyzeFrameBorderGeometry(squeezed, 430, height);
  assert.equal(squeezedAnalysis.isSolidFrame, false);
  assert.equal(squeezedAnalysis.asymmetricRightBlank, true);
  assert.equal(squeezedAnalysis.leftBlankCols, 0);
  assert.equal(squeezedAnalysis.rightBlankCols, 60);
  assert.ok(Math.abs(squeezedAnalysis.contentRightEdgeRatio - (370 / 430)) < 0.001);
  const squeezeWarning = formatAsymmetricRightBlankWarning(squeezedAnalysis);
  assert.ok(squeezeWarning);
  assert.match(squeezeWarning, /0\.860/);
  assert.match(squeezeWarning, /500px/i);
  assert.match(squeezeWarning, /--window-size/);

  // Symmetrically centered layout (15% uniform margin on both sides).
  const centered = makeSyntheticRgbFrame(width, height, (x, y) => {
    if (x < 75 || x >= 425) return [255, 255, 255];
    return y < 20 ? [24, 34, 52] : [230, 236, 244];
  });
  const centeredAnalysis = analyzeFrameBorderGeometry(centered, width, height);
  assert.equal(centeredAnalysis.isSolidFrame, false);
  assert.equal(centeredAnalysis.asymmetricRightBlank, false);
  assert.equal(formatAsymmetricRightBlankWarning(centeredAnalysis), null);

  // Solid-color frame.
  const solid = makeSyntheticRgbFrame(width, height, () => [255, 255, 255]);
  const solidAnalysis = analyzeFrameBorderGeometry(solid, width, height);
  assert.equal(solidAnalysis.isSolidFrame, true);
  assert.equal(solidAnalysis.asymmetricRightBlank, false);
  assert.equal(formatAsymmetricRightBlankWarning(solidAnalysis), null);
});

test('verify.mjs --cadence reports monotonic deltas on solid clips without geometry false positives', () => {
  const clip = join(directory, 'short-60fps.mp4');
  runFfmpeg([
    '-f', 'lavfi', '-i', 'color=c=black:s=160x96:r=60:d=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', clip,
  ]);

  const report = runVerify(clip, ['--cadence']);
  assert.equal(report.decode.ok, true);
  assert.equal(report.frames, 60);
  assert.equal(report.cadence.samples, 59);
  assert.equal(report.cadence.minMs, 16.67);
  assert.equal(report.cadence.maxMs, 16.67);
  assert.equal(report.cadence.meanMs, 16.67);
  assert.equal(report.cadence.over20ms, 0);
  assert.equal(report.geometry.isSolidFrame, true);
  assert.equal(report.geometry.asymmetricRightBlank, false);
  assert.deepEqual(report.warnings, []);
});

test('verify.mjs emits no warnings on a clean full-width 500px mobile recording', () => {
  const clip = join(directory, 'clean-full-width-500.mp4');
  runFfmpeg([
    '-f', 'lavfi', '-i', 'testsrc2=s=500x300:r=30:d=0.5',
    '-vf', 'setsar=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
  ]);

  const report = runVerify(clip);
  assert.equal(report.decode.ok, true);
  assert.equal(report.stream.sample_aspect_ratio, '1:1');
  assert.equal(report.geometry.asymmetricRightBlank, false);
  assert.equal(report.geometry.contentRightEdgeRatio, 1);
  assert.deepEqual(report.warnings, []);
});

test('verify.mjs warns on asymmetric full-height right blank band simulating 430/500 squeeze', () => {
  const clip = join(directory, 'squeezed-430x300.mp4');
  runFfmpeg([
    '-f', 'lavfi', '-i', 'testsrc2=s=370x300:r=30:d=0.5',
    '-f', 'lavfi', '-i', 'color=c=white:s=60x300:r=30:d=0.5',
    '-filter_complex', '[0:v][1:v]hstack=inputs=2,setsar=1[v]',
    '-map', '[v]',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
  ]);

  const report = runVerify(clip);
  assert.equal(report.decode.ok, true);
  assert.equal(report.stream.width, 430);
  assert.equal(report.geometry.asymmetricRightBlank, true);
  assert.ok(
    report.geometry.contentRightEdgeRatio >= 0.85 && report.geometry.contentRightEdgeRatio <= 0.88,
    `unexpected contentRightEdgeRatio ${report.geometry.contentRightEdgeRatio}`,
  );
  assert.equal(report.warnings.length, 1);
  assert.match(report.warnings[0], /asymmetric full-height uniform blank right margin/i);
  assert.match(report.warnings[0], /content right-edge ratio/i);
  assert.match(report.warnings[0], /500px/i);
  assert.match(report.warnings[0], /--window-size/);
});

test('verify.mjs avoids false positives on symmetrically centered layouts', () => {
  const clip = join(directory, 'centered-500x300.mp4');
  runFfmpeg([
    '-f', 'lavfi', '-i', 'color=c=white:s=75x300:r=30:d=0.5',
    '-f', 'lavfi', '-i', 'testsrc2=s=350x300:r=30:d=0.5',
    '-f', 'lavfi', '-i', 'color=c=white:s=75x300:r=30:d=0.5',
    '-filter_complex', '[0:v][1:v][2:v]hstack=inputs=3,setsar=1[v]',
    '-map', '[v]',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
  ]);

  const report = runVerify(clip);
  assert.equal(report.decode.ok, true);
  assert.equal(report.geometry.isSolidFrame, false);
  assert.equal(report.geometry.asymmetricRightBlank, false);
  assert.deepEqual(report.warnings, []);
});

test('verify.mjs warns when video stream has non-1:1 sample_aspect_ratio', () => {
  const clip = join(directory, 'non-square-sar.mp4');
  runFfmpeg([
    '-f', 'lavfi', '-i', 'testsrc2=s=500x300:r=30:d=0.5',
    '-vf', 'setsar=43/50',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
  ]);

  const report = runVerify(clip);
  assert.equal(report.decode.ok, true);
  assert.equal(report.stream.sample_aspect_ratio, '43:50');
  assert.equal(report.geometry.asymmetricRightBlank, false);
  assert.equal(report.warnings.length, 1);
  assert.match(report.warnings[0], /non-square sample_aspect_ratio \(43:50\)/i);
});

test('verify.mjs accepts positional FILE argument and --expected-fps check', () => {
  const clip = join(directory, 'positional-30fps.mp4');
  runFfmpeg([
    '-f', 'lavfi', '-i', 'testsrc2=s=500x300:r=30:d=0.4',
    '-vf', 'setsar=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
  ]);
  const res = spawnSync(process.execPath, [verifyScript, clip, '--expected-fps', '60'], { encoding: 'utf8' });
  assert.ifError(res.error);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.decode.ok, true);
  assert.ok(report.warnings.some(w => /below --expected-fps 60/i.test(w)));
});
