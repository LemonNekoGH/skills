#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveFfmpeg } from './render-recording.mjs';

const help = `Normalize VFR device captures to 60 fps CFR and composite two videos side-by-side
while preserving exact native aspect ratios (setsar=1, never stretching).

Usage (VFR -> CFR normalize):
  node compose-side-by-side.mjs --normalize
       --input RAW_VIDEO --output NORMALIZED.mkv
       --duration SECONDS [--trim-start 0] [--fps 60]
       [--ffmpeg PATH] [--overwrite | -y]

Usage (side-by-side assembly):
  node compose-side-by-side.mjs
       --left LEFT_VIDEO --right RIGHT_VIDEO --output SIDE_BY_SIDE.mkv
       [--left-label TEXT] [--right-label TEXT]
       [--panel-height 1200] [--top-bar 96] [--bottom-bar 60]
       [--padding 48] [--gap 48] [--border 2] [--fps 60]
       [--bg 0x0d1016] [--border-color 0x2a313c]
       [--font FILE] [--mp4 PR_READY.mp4] [--crf 18]
       [--ffmpeg PATH] [--overwrite | -y]

Why filter-graph trim instead of input -ss:
  On VFR device captures (scrcpy, simctl io recordVideo), putting -ss before -i
  seeks to the nearest keyframe, which can jump seconds past the target offset.
  --normalize expands to constant FPS first (with cloned final frame padding),
  then trims frame-accurately in the filter graph and resets PTS to 0.
`;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || `${command} failed (${result.signal ?? result.status})`);
  }
  return result.stdout;
}

function positiveNumber(value, name, minimum = 0) {
  const parsed = Number(value);
  if (value === undefined || String(value).trim() === '' || !Number.isFinite(parsed) || parsed < minimum) {
    throw new Error(`${name} must be a finite number >= ${minimum}`);
  }
  return parsed;
}

function even(value) {
  return Math.max(2, Math.round(value / 2) * 2);
}

export function computeSideBySideLayout({
  leftWidth,
  leftHeight,
  rightWidth,
  rightHeight,
  panelHeight = 1200,
  topBar = 96,
  bottomBar = 60,
  padding = 48,
  gap = 48,
  border = 2,
}) {
  const targetHeight = even(positiveNumber(panelHeight, '--panel-height', 16));
  const scaledLeftW = even(targetHeight * (leftWidth / leftHeight));
  const scaledRightW = even(targetHeight * (rightWidth / rightHeight));
  const b = Math.max(0, Math.round(positiveNumber(border, '--border', 0)));
  const pad = Math.max(0, Math.round(positiveNumber(padding, '--padding', 0)));
  const g = Math.max(0, Math.round(positiveNumber(gap, '--gap', 0)));
  const top = Math.max(0, Math.round(positiveNumber(topBar, '--top-bar', 0)));
  const bottom = Math.max(0, Math.round(positiveNumber(bottomBar, '--bottom-bar', 0)));

  const leftX = pad;
  const rightX = pad + scaledLeftW + g;
  const canvasWidth = even(pad + scaledLeftW + g + scaledRightW + pad);
  const canvasHeight = even(top + targetHeight + bottom);

  return {
    panelHeight: targetHeight,
    left: { width: scaledLeftW, height: targetHeight, x: leftX, y: top, paddedW: scaledLeftW + 2 * b, paddedH: targetHeight + 2 * b },
    right: { width: scaledRightW, height: targetHeight, x: rightX, y: top, paddedW: scaledRightW + 2 * b, paddedH: targetHeight + 2 * b },
    border: b,
    topBar: top,
    bottomBar: bottom,
    canvasWidth,
    canvasHeight,
  };
}

function probeVideoStream(ffprobeBin, path) {
  const raw = run(ffprobeBin, [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,codec_name,r_frame_rate,avg_frame_rate,duration',
    '-of', 'json', path,
  ]);
  const stream = JSON.parse(raw).streams?.[0];
  if (!stream || !stream.width || !stream.height) {
    throw new Error(`Could not determine video dimensions for ${path}`);
  }
  return stream;
}

function normalizeClip({ ffmpeg, input, output, duration, trimStart, fps, overwrite }) {
  if (extname(output).toLowerCase() !== '.mkv') {
    throw new Error('Use .mkv for the normalized lossless RGB intermediate');
  }
  if (!overwrite && existsSync(output)) {
    throw new Error('Output already exists; pass --overwrite (-y) or choose a new path');
  }
  const padDuration = Math.max(2, duration + trimStart + 2);
  const vf = `tpad=stop_mode=clone:stop_duration=${padDuration},fps=${fps},`
    + `trim=start=${trimStart}:duration=${duration},setpts=PTS-STARTPTS,setsar=1,format=rgb24`;
  run(ffmpeg, [
    '-hide_banner', '-loglevel', 'warning', overwrite ? '-y' : '-n',
    '-i', input,
    '-vf', vf,
    '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'ultrafast',
    '-r', String(fps), '-fps_mode', 'cfr',
    '-an',
    output,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
}

function encodePrMp4({ ffmpeg, input, output, fps, crf, overwrite }) {
  if (!overwrite && existsSync(output)) {
    throw new Error('MP4 output already exists; pass --overwrite (-y) or choose a new path');
  }
  run(ffmpeg, [
    '-hide_banner', '-loglevel', 'warning', overwrite ? '-y' : '-n',
    '-i', input,
    '-vf', 'setsar=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-crf', String(crf), '-preset', 'medium',
    '-r', String(fps), '-fps_mode', 'cfr',
    '-movflags', '+faststart',
    '-an',
    output,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
}

function assembleSideBySide({
  ffmpeg, ffprobe, left, right, output, mp4,
  leftLabel, rightLabel, panelHeight, topBar, bottomBar,
  padding, gap, border, fps, bg, borderColor, font, crf, overwrite,
}) {
  if (extname(output).toLowerCase() !== '.mkv') {
    throw new Error('Use .mkv for the lossless RGB side-by-side master');
  }
  if (!overwrite && existsSync(output)) {
    throw new Error('Output already exists; pass --overwrite (-y) or choose a new path');
  }
  const leftStream = probeVideoStream(ffprobe, left);
  const rightStream = probeVideoStream(ffprobe, right);
  const layout = computeSideBySideLayout({
    leftWidth: leftStream.width,
    leftHeight: leftStream.height,
    rightWidth: rightStream.width,
    rightHeight: rightStream.height,
    panelHeight,
    topBar,
    bottomBar,
    padding,
    gap,
    border,
  });

  const work = mkdtempSync(join(tmpdir(), 'recording-sbs-'));
  try {
    let fontOption = '';
    if (font) {
      copyFileSync(resolve(font), join(work, 'caption-font'));
      fontOption = 'fontfile=caption-font:';
    }
    const leftPad = layout.border > 0
      ? `,pad=${layout.left.paddedW}:${layout.left.paddedH}:${layout.border}:${layout.border}:color=${borderColor}`
      : '';
    const rightPad = layout.border > 0
      ? `,pad=${layout.right.paddedW}:${layout.right.paddedH}:${layout.border}:${layout.border}:color=${borderColor}`
      : '';

    const filters = [
      `[0:v]settb=1/${fps},setpts=N,scale=${layout.left.width}:${layout.left.height}:flags=lanczos,setsar=1${leftPad}[left]`,
      `[1:v]settb=1/${fps},setpts=N,scale=${layout.right.width}:${layout.right.height}:flags=lanczos,setsar=1${rightPad}[right]`,
      `color=c=${bg}:s=${layout.canvasWidth}x${layout.canvasHeight}:r=${fps}[bg]`,
      `[bg][left]overlay=x=${layout.left.x - layout.border}:y=${layout.left.y - layout.border}:shortest=1:format=rgb[s1]`,
      `[s1][right]overlay=x=${layout.right.x - layout.border}:y=${layout.right.y - layout.border}:shortest=1:format=rgb[s2]`,
    ];

    const captionDraws = [];
    const captionY = layout.topBar + layout.panelHeight + Math.max(12, Math.round((layout.bottomBar - 20) / 2));
    if (leftLabel) {
      writeFileSync(join(work, 'left-label.txt'), leftLabel, 'utf8');
      captionDraws.push(
        `drawtext=${fontOption}textfile=left-label.txt:expansion=none:fontsize=18:fontcolor=0xb8c2d0:`
        + `x=${layout.left.x}+(${layout.left.width}-text_w)/2:y=${captionY}`,
      );
    }
    if (rightLabel) {
      writeFileSync(join(work, 'right-label.txt'), rightLabel, 'utf8');
      captionDraws.push(
        `drawtext=${fontOption}textfile=right-label.txt:expansion=none:fontsize=18:fontcolor=0xb8c2d0:`
        + `x=${layout.right.x}+(${layout.right.width}-text_w)/2:y=${captionY}`,
      );
    }
    const post = captionDraws.length ? `${captionDraws.join(',')},` : '';
    filters.push(`[s2]${post}format=rgb24,setsar=1[out]`);

    run(ffmpeg, [
      '-hide_banner', '-loglevel', 'warning', overwrite ? '-y' : '-n',
      '-i', left,
      '-i', right,
      '-filter_complex', filters.join(';'),
      '-map', '[out]',
      '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'ultrafast',
      '-r', String(fps), '-fps_mode', 'cfr',
      '-an',
      output,
    ], { cwd: work, stdio: ['ignore', 'ignore', 'inherit'] });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  if (mp4) {
    encodePrMp4({ ffmpeg, input: output, output: mp4, fps, crf, overwrite });
  }
  return layout;
}

function main() {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
      normalize: { type: 'boolean', default: false },
      overwrite: { type: 'boolean', short: 'y', default: false },
      input: { type: 'string' },
      left: { type: 'string' },
      right: { type: 'string' },
      output: { type: 'string' },
      mp4: { type: 'string' },
      duration: { type: 'string' },
      'trim-start': { type: 'string', default: '0' },
      'left-label': { type: 'string' },
      'right-label': { type: 'string' },
      'panel-height': { type: 'string', default: '1200' },
      'top-bar': { type: 'string', default: '96' },
      'bottom-bar': { type: 'string', default: '60' },
      padding: { type: 'string', default: '48' },
      gap: { type: 'string', default: '48' },
      border: { type: 'string', default: '2' },
      fps: { type: 'string', default: '60' },
      bg: { type: 'string', default: '0x0d1016' },
      'border-color': { type: 'string', default: '0x2a313c' },
      font: { type: 'string' },
      crf: { type: 'string', default: '18' },
      ffmpeg: { type: 'string' },
    },
  });

  if (values.help) {
    console.log(help);
    return;
  }

  const { ffmpeg, ffprobe } = resolveFfmpeg({ ffmpeg: values.ffmpeg });
  const fps = positiveNumber(values.fps, '--fps', 1);

  if (values.normalize) {
    if (!values.input || !values.output || !values.duration) {
      throw new Error('--normalize requires --input, --output, and --duration');
    }
    const input = resolve(values.input);
    const output = resolve(values.output);
    const duration = positiveNumber(values.duration, '--duration', 0.05);
    const trimStart = positiveNumber(values['trim-start'], '--trim-start', 0);
    normalizeClip({ ffmpeg, input, output, duration, trimStart, fps, overwrite: values.overwrite });
    const stream = probeVideoStream(ffprobe, output);
    console.log(JSON.stringify({ mode: 'normalize', output, width: stream.width, height: stream.height, fps, duration, trimStart }));
    return;
  }

  if (!values.left || !values.right || !values.output) {
    throw new Error('Specify --left, --right, and --output (or pass --normalize). See --help.');
  }
  const output = resolve(values.output);
  const mp4 = values.mp4 ? resolve(values.mp4) : undefined;
  const layout = assembleSideBySide({
    ffmpeg,
    ffprobe,
    left: resolve(values.left),
    right: resolve(values.right),
    output,
    mp4,
    leftLabel: values['left-label'],
    rightLabel: values['right-label'],
    panelHeight: positiveNumber(values['panel-height'], '--panel-height', 16),
    topBar: positiveNumber(values['top-bar'], '--top-bar', 0),
    bottomBar: positiveNumber(values['bottom-bar'], '--bottom-bar', 0),
    padding: positiveNumber(values.padding, '--padding', 0),
    gap: positiveNumber(values.gap, '--gap', 0),
    border: positiveNumber(values.border, '--border', 0),
    fps,
    bg: values.bg,
    borderColor: values['border-color'],
    font: values.font,
    crf: positiveNumber(values.crf, '--crf', 0),
    overwrite: values.overwrite,
  });
  console.log(JSON.stringify({ mode: 'side-by-side', output, mp4: mp4 ?? null, fps, layout }));
}

function isEntrypoint() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isEntrypoint()) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
