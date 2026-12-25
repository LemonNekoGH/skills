import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseFrameTimestamps, summarizeTimestampDeltas } from '../.apm/skills/screen-recording/scripts/verify.mjs';

const verifyScript = fileURLToPath(new URL('../.apm/skills/screen-recording/scripts/verify.mjs', import.meta.url));
let directory;

before(() => {
  directory = mkdtempSync(join(tmpdir(), 'screen-recording-verify-test-'));
});

after(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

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
  });
});

test('verify.mjs --cadence reports monotonic deltas on clips shorter than --limit', () => {
  const clip = join(directory, 'short-60fps.mp4');
  const gen = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=black:s=160x96:r=60:d=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', clip,
  ], { encoding: 'utf8' });
  assert.ifError(gen.error);
  assert.equal(gen.status, 0, gen.stderr);

  const res = spawnSync(process.execPath, [verifyScript, '--video', clip, '--cadence'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  assert.ifError(res.error);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.decode.ok, true);
  assert.equal(report.frames, 60);
  assert.equal(report.cadence.samples, 59);
  assert.equal(report.cadence.minMs, 16.67);
  assert.equal(report.cadence.maxMs, 16.67);
  assert.equal(report.cadence.meanMs, 16.67);
  assert.equal(report.cadence.over20ms, 0);
});
