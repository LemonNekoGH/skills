#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { encodePrMp4, resolveDefaultFont, resolveFfmpeg } from './render-recording.mjs';

const help = `Normalize VFR device captures to 60 fps CFR and composite 2 or more videos
side-by-side while preserving exact native aspect ratios (setsar=1, never stretching).

Usage (VFR -> CFR normalize):
  node compose-side-by-side.mjs --normalize
       --input RAW_VIDEO --output NORMALIZED.mkv
       --duration SECONDS [--trim-start 0] [--fps 60]
       [--ffmpeg PATH] [--overwrite | -y]

Usage (2-panel side-by-side assembly):
  node compose-side-by-side.mjs
       --left LEFT_VIDEO --right RIGHT_VIDEO --output SIDE_BY_SIDE.mkv
       [--left-label TEXT] [--right-label TEXT] [layout options...]

Usage (N-panel side-by-side assembly, e.g. iOS + Android + HarmonyOS):
  node compose-side-by-side.mjs
       --panel P1.mkv --panel P2.mkv --panel P3.mkv
       [--panel-label "iOS"] [--panel-label "Android"] [--panel-label "HarmonyOS"]
       --output SIDE_BY_SIDE.mkv [--mp4 PR_READY.mp4]
       [--panel-height 1200] [--top-bar 96] [--bottom-bar 60]
       [--padding 48] [--gap 48] [--border 2] [--fps 60]
       [--max-width 2560] [--max-aspect 2.2] [--allow-wide]
       [--bg 0x0d1016] [--border-color 0x2a313c]
       [--font FILE] [--crf 18] [--ffmpeg PATH] [--overwrite | -y]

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

export function computePanelRowLayout({
  panels,
  panelHeight = 1200,
  topBar = 96,
  bottomBar = 60,
  padding = 48,
  gap = 48,
  border = 2,
}) {
  if (!Array.isArray(panels) || panels.length < 2) {
    throw new Error('At least 2 panels are required for side-by-side layout');
  }
  const targetHeight = even(positiveNumber(panelHeight, '--panel-height', 16));
  const b = Math.max(0, Math.round(positiveNumber(border, '--border', 0)));
  const pad = Math.max(0, Math.round(positiveNumber(padding, '--padding', 0)));
  const g = Math.max(0, Math.round(positiveNumber(gap, '--gap', 0)));
  const top = Math.max(0, Math.round(positiveNumber(topBar, '--top-bar', 0)));
  const bottom = Math.max(0, Math.round(positiveNumber(bottomBar, '--bottom-bar', 0)));

  let cursorX = pad;
  const placed = panels.map((panel, idx) => {
    const scaledW = even(targetHeight * (panel.width / panel.height));
    const entry = {
      index: idx,
      width: scaledW,
      height: targetHeight,
      x: cursorX,
      y: top,
      paddedW: scaledW + 2 * b,
      paddedH: targetHeight + 2 * b,
    };
    cursorX += scaledW + (idx < panels.length - 1 ? g : 0);
    return entry;
  });

  const canvasWidth = even(cursorX + pad);
  const canvasHeight = even(top + targetHeight + bottom);

  return {
    panelHeight: targetHeight,
    panels: placed,
    border: b,
    topBar: top,
    bottomBar: bottom,
    canvasWidth,
    canvasHeight,
    aspectRatio: Math.round((canvasWidth / canvasHeight) * 100) / 100,
  };
}

export const DEFAULT_MAX_SIDE_BY_SIDE_WIDTH = 2560;
export const DEFAULT_MAX_SIDE_BY_SIDE_ASPECT = 2.2;

export function assertReadableSideBySideLayout(
  layout,
  {
    maxWidth = DEFAULT_MAX_SIDE_BY_SIDE_WIDTH,
    maxAspect = DEFAULT_MAX_SIDE_BY_SIDE_ASPECT,
    allowWide = false,
  } = {},
) {
  if (allowWide) return;
  const aspect = layout.canvasWidth / layout.canvasHeight;
  const tooWide = layout.canvasWidth > maxWidth;
  const tooUltraWide = layout.canvasWidth > 1280 && aspect > maxAspect;
  if (tooWide || tooUltraWide) {
    throw new Error(
      `Side-by-side canvas ${layout.canvasWidth}x${layout.canvasHeight} `
      + `(aspect ${aspect.toFixed(2)}:1) is too wide for readable PR playback `
      + `(limits: width <= ${maxWidth}px, aspect <= ${maxAspect}:1). `
      + 'Deliver separate Before and After MP4 files instead of stitching wide panels horizontally, '
      + 'or pass --allow-wide only when simultaneous cross-device lockstep is genuinely required.',
    );
  }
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
  const row = computePanelRowLayout({
    panels: [
      { width: leftWidth, height: leftHeight },
      { width: rightWidth, height: rightHeight },
    ],
    panelHeight,
    topBar,
    bottomBar,
    padding,
    gap,
    border,
  });
  return {
    panelHeight: row.panelHeight,
    left: {
      width: row.panels[0].width,
      height: row.panels[0].height,
      x: row.panels[0].x,
      y: row.panels[0].y,
      paddedW: row.panels[0].paddedW,
      paddedH: row.panels[0].paddedH,
    },
    right: {
      width: row.panels[1].width,
      height: row.panels[1].height,
      x: row.panels[1].x,
      y: row.panels[1].y,
      paddedW: row.panels[1].paddedW,
      paddedH: row.panels[1].paddedH,
    },
    border: row.border,
    topBar: row.topBar,
    bottomBar: row.bottomBar,
    canvasWidth: row.canvasWidth,
    canvasHeight: row.canvasHeight,
  };
}

function probeVideoStream(ffprobeBin, path) {
  const raw = run(ffprobeBin, [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,codec_name,r_frame_rate,avg_frame_rate,duration:format=duration',
    '-of', 'json', path,
  ]);
  const parsed = JSON.parse(raw);
  const stream = parsed.streams?.[0];
  if (!stream || !stream.width || !stream.height) {
    throw new Error(`Could not determine video dimensions for ${path}`);
  }
  const duration = Number(stream.duration ?? parsed.format?.duration);
  return { ...stream, duration: Number.isFinite(duration) && duration > 0 ? duration : null };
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

function assemblePanels({
  ffmpeg, ffprobe, panelInputs, panelLabels, output, mp4,
  panelHeight, topBar, bottomBar,
  padding, gap, border, fps, bg, borderColor, font, crf, overwrite,
  maxWidth = DEFAULT_MAX_SIDE_BY_SIDE_WIDTH,
  maxAspect = DEFAULT_MAX_SIDE_BY_SIDE_ASPECT,
  allowWide = false,
}) {
  if (output && extname(output).toLowerCase() !== '.mkv') {
    throw new Error('Use .mkv for the lossless RGB side-by-side master');
  }
  if (output && !overwrite && existsSync(output)) {
    throw new Error('Output already exists; pass --overwrite (-y) or choose a new path');
  }
  if (mp4 && !overwrite && existsSync(mp4)) {
    throw new Error('MP4 output already exists; pass --overwrite (-y) or choose a new path');
  }

  const streams = panelInputs.map(path => probeVideoStream(ffprobe, path));
  const layout = computePanelRowLayout({
    panels: streams.map(s => ({ width: s.width, height: s.height })),
    panelHeight,
    topBar,
    bottomBar,
    padding,
    gap,
    border,
  });
  assertReadableSideBySideLayout(layout, { maxWidth, maxAspect, allowWide });

  const work = mkdtempSync(join(tmpdir(), 'recording-sbs-'));
  const masterTarget = output ?? join(work, 'temp-sbs.mkv');
  try {
    const labelSample = panelLabels.filter(Boolean).join('\n');
    const resolvedFont = labelSample ? resolveDefaultFont(font, labelSample) : null;
    let fontOption = '';
    if (resolvedFont) {
      copyFileSync(resolvedFont, join(work, 'caption-font'));
      fontOption = 'fontfile=caption-font:';
    }

    const filters = [];
    for (let i = 0; i < layout.panels.length; i += 1) {
      const p = layout.panels[i];
      const padExpr = layout.border > 0
        ? `,pad=${p.paddedW}:${p.paddedH}:${layout.border}:${layout.border}:color=${borderColor}`
        : '';
      filters.push(`[${i}:v]settb=1/${fps},setpts=N,scale=${p.width}:${p.height}:flags=lanczos,setsar=1${padExpr}[p${i}]`);
    }
    filters.push(`color=c=${bg}:s=${layout.canvasWidth}x${layout.canvasHeight}:r=${fps}[s0]`);

    for (let i = 0; i < layout.panels.length; i += 1) {
      const p = layout.panels[i];
      filters.push(
        `[s${i}][p${i}]overlay=x=${p.x - layout.border}:y=${p.y - layout.border}:shortest=1:format=rgb[s${i + 1}]`,
      );
    }

    const captionDraws = [];
    const captionY = layout.topBar + layout.panelHeight + Math.max(12, Math.round((layout.bottomBar - 20) / 2));
    for (let i = 0; i < layout.panels.length; i += 1) {
      const text = panelLabels[i];
      if (!text) continue;
      const p = layout.panels[i];
      const file = `panel-label-${i}.txt`;
      writeFileSync(join(work, file), text, 'utf8');
      captionDraws.push(
        `drawtext=${fontOption}textfile=${file}:expansion=none:fontsize=18:fontcolor=0xb8c2d0:`
        + `x=${p.x}+(${p.width}-text_w)/2:y=${captionY}`,
      );
    }
    const post = captionDraws.length ? `${captionDraws.join(',')},` : '';
    filters.push(`[s${layout.panels.length}]${post}format=rgb24,setsar=1[out]`);

    const ffmpegArgs = ['-hide_banner', '-loglevel', 'warning', (overwrite || !output) ? '-y' : '-n'];
    for (const input of panelInputs) ffmpegArgs.push('-i', input);
    ffmpegArgs.push(
      '-filter_complex', filters.join(';'),
      '-map', '[out]',
      '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'ultrafast',
      '-r', String(fps), '-fps_mode', 'cfr',
      '-an',
      masterTarget,
    );
    run(ffmpeg, ffmpegArgs, { cwd: work, stdio: ['ignore', 'ignore', 'inherit'] });

    if (mp4) {
      encodePrMp4({ ffmpeg, input: masterTarget, output: mp4, fps, crf, overwrite });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  return layout.panels.length === 2
    ? {
        ...layout,
        left: layout.panels[0],
        right: layout.panels[1],
      }
    : layout;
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
      panel: { type: 'string', multiple: true },
      'panel-label': { type: 'string', multiple: true },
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
      'max-width': { type: 'string', default: String(DEFAULT_MAX_SIDE_BY_SIDE_WIDTH) },
      'max-aspect': { type: 'string', default: String(DEFAULT_MAX_SIDE_BY_SIDE_ASPECT) },
      'allow-wide': { type: 'boolean', default: false },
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
    if (!values.input || !values.output) {
      throw new Error('--normalize requires --input and --output');
    }
    const input = resolve(values.input);
    const output = resolve(values.output);
    const trimStart = positiveNumber(values['trim-start'], '--trim-start', 0);
    let duration;
    if (values.duration !== undefined) {
      duration = positiveNumber(values.duration, '--duration', 0.05);
    } else {
      const probed = probeVideoStream(ffprobe, input);
      if (probed.duration === null || probed.duration <= trimStart) {
        throw new Error('Could not auto-detect input duration; pass --duration SECONDS explicitly');
      }
      duration = Math.round((probed.duration - trimStart) * 1000) / 1000;
    }
    normalizeClip({ ffmpeg, input, output, duration, trimStart, fps, overwrite: values.overwrite });
    const stream = probeVideoStream(ffprobe, output);
    console.log(JSON.stringify({ mode: 'normalize', output, width: stream.width, height: stream.height, fps, duration, trimStart }));
    return;
  }

  let panelInputs;
  let panelLabels;
  if (values.panel?.length) {
    if (values.left || values.right) {
      throw new Error('Use either --panel (repeatable) or --left/--right, not both');
    }
    if (values.panel.length < 2) {
      throw new Error('Specify at least two --panel inputs');
    }
    panelInputs = values.panel.map(p => resolve(p));
    panelLabels = values['panel-label'] ?? [];
  } else if (values.left && values.right) {
    panelInputs = [resolve(values.left), resolve(values.right)];
    panelLabels = [values['left-label'], values['right-label']];
  } else {
    throw new Error('Specify --panel FILE (2+) or --left and --right (or pass --normalize). See --help.');
  }

  if (!values.output && !values.mp4) {
    throw new Error('Specify --output FILE.mkv and/or --mp4 FILE.mp4');
  }

  const output = values.output ? resolve(values.output) : null;
  const mp4 = values.mp4 ? resolve(values.mp4) : null;
  const layout = assemblePanels({
    ffmpeg,
    ffprobe,
    panelInputs,
    panelLabels,
    output,
    mp4,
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
    maxWidth: positiveNumber(values['max-width'], '--max-width', 64),
    maxAspect: positiveNumber(values['max-aspect'], '--max-aspect', 0.5),
    allowWide: values['allow-wide'],
    overwrite: values.overwrite,
  });
  console.log(JSON.stringify({ mode: 'side-by-side', output, mp4, fps, layout }));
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
