#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_FFMPEG_FALLBACKS } from './render-recording.mjs';

const GITHUB_PR_ATTACHMENT_LIMIT_BYTES = 10 * 1024 * 1024;

const help = `One-command recording verification (ffprobe + ffmpeg + optional agent-browser receipt).

Usage:
  verify.mjs --video FILE [--receipt FILE] [--cadence] [--limit 600] [--expected-fps 60]
  verify.mjs FILE [--receipt FILE] [--cadence] [--limit 600] [--expected-fps 60]

Checks:
  - a video stream exists and reports codec, profile, level, dimensions, pixel format, SAR, and rate;
  - warns when sample_aspect_ratio (SAR) is non-square (present and not 1:1 / 0:1 / N/A);
  - warns on browser-unfriendly H.264 level (> 5.2), abnormal r_frame_rate (> 240 fps on MP4),
    or MP4 delivery files exceeding GitHub's 10 MiB PR attachment limit;
  - inspects a sampled frame for an unexpected asymmetric full-height uniform blank
    right margin (such as when a window's minimum width or --window-size exceeds
    the rendered viewport, e.g. Chromium's 500px minimum window width);
  - the whole file decodes without errors;
  - with --expected-fps N, warns if avg_frame_rate drops noticeably below N;
  - with --receipt, an agent-browser stop receipt has frames and capturedFrames;
  - with --cadence, summarizes frame timestamp deltas and warns on non-monotonic
    (negative) or collapsed zero-delta timestamps. Treat this as informational:
    muxer timestamps are not independent proof that the application painted new
    frames at the target rate.

Prints a JSON report. Exits nonzero only on hard failures (missing stream or a
failed full decode). Quality, geometry, and cadence limits are reported as warnings.
`;

function numberOption(value, name, minimum, maximum) {
  const number = Number(value);
  if (value === undefined || String(value).trim() === ''
      || !Number.isFinite(number) || number < minimum || number > maximum) {
    throw new Error(`${name} must be between ${minimum} and ${maximum}`);
  }
  return number;
}

function resolveSiblingFfprobe(ffmpegBin, explicitFfprobe) {
  if (explicitFfprobe) return explicitFfprobe;
  if (ffmpegBin.includes('/') || ffmpegBin.includes('\\')) {
    const probeName = ffmpegBin.toLowerCase().endsWith('.exe') ? 'ffprobe.exe' : 'ffprobe';
    const sibling = join(dirname(ffmpegBin), probeName);
    if (existsSync(sibling)) return sibling;
  }
  return 'ffprobe';
}

export function resolveVerifyBinaries({
  ffmpeg,
  ffprobe,
  env = process.env,
  fallbackPaths = DEFAULT_FFMPEG_FALLBACKS,
} = {}) {
  const explicitFfmpeg = (ffmpeg ?? env.FFMPEG_BIN ?? '').trim();
  const explicitFfprobe = (ffprobe ?? env.FFPROBE_BIN ?? '').trim();
  if (explicitFfmpeg) {
    return {
      ffmpeg: explicitFfmpeg,
      ffprobe: resolveSiblingFfprobe(explicitFfmpeg, explicitFfprobe),
    };
  }
  const pathCheck = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', env });
  if (!pathCheck.error && pathCheck.status === 0) {
    return {
      ffmpeg: 'ffmpeg',
      ffprobe: explicitFfprobe || 'ffprobe',
    };
  }
  for (const candidate of fallbackPaths) {
    if (existsSync(candidate)) {
      return {
        ffmpeg: candidate,
        ffprobe: resolveSiblingFfprobe(candidate, explicitFfprobe),
      };
    }
  }
  return {
    ffmpeg: 'ffmpeg',
    ffprobe: explicitFfprobe || 'ffprobe',
  };
}

function run(command, args) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function probe(ffprobeBin, video) {
  const output = run(ffprobeBin, ['-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,profile,level,width,height,pix_fmt,sample_aspect_ratio,r_frame_rate,avg_frame_rate,nb_frames,duration',
    '-of', 'json', video]);
  const stream = JSON.parse(output).streams?.[0];
  if (!stream) throw new Error('No video stream found.');
  let duration = Number(stream.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    const formatOutput = run(ffprobeBin, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', video]);
    duration = Number(JSON.parse(formatOutput).format?.duration);
  }
  return { ...stream, duration: Number.isFinite(duration) ? duration : null };
}

export function parseRational(value) {
  if (!value || typeof value !== 'string') return null;
  const parts = value.split('/').map(Number);
  if (parts.length === 1 && Number.isFinite(parts[0]) && parts[0] > 0) return parts[0];
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && parts[1] > 0) {
    return parts[0] / parts[1];
  }
  return null;
}

export function checkStreamCompatibility(stream, { videoPath = '', bytes = 0, expectedFps = null } = {}) {
  const warnings = [];
  if (stream.codec_name === 'h264' && Number.isFinite(Number(stream.level)) && Number(stream.level) > 52) {
    warnings.push(
      `H.264 level ${Number(stream.level) / 10} (raw level=${stream.level}) exceeds Level 5.2; `
      + 'browsers and hardware decoders may refuse playback. Re-encode with -profile:v high -level:v 5.1 -r 60 -fps_mode cfr.',
    );
  }
  const isMp4 = extname(videoPath).toLowerCase() === '.mp4';
  const rFps = parseRational(stream.r_frame_rate);
  if (isMp4 && rFps !== null && rFps > 240) {
    warnings.push(
      `Abnormal MP4 r_frame_rate (${stream.r_frame_rate} ≈ ${Math.round(rFps)} fps) suggests raw VFR timebase passthrough; `
      + 'normalize to CFR (-r 60 -fps_mode cfr) for reliable browser playback.',
    );
  }
  if (isMp4 && bytes > GITHUB_PR_ATTACHMENT_LIMIT_BYTES) {
    const mib = (bytes / (1024 * 1024)).toFixed(2);
    warnings.push(
      `MP4 size (${mib} MiB) exceeds GitHub's 10 MiB PR attachment limit; raise --crf (e.g. 18-22) or tighten framing.`,
    );
  }
  if (expectedFps !== null) {
    const avgFps = parseRational(stream.avg_frame_rate);
    const tolerance = Math.max(1, expectedFps * 0.05);
    if (avgFps === null || avgFps < expectedFps - tolerance) {
      warnings.push(
        `Average frame rate (${avgFps === null ? stream.avg_frame_rate : avgFps.toFixed(2)} fps) is below --expected-fps ${expectedFps}.`,
      );
    }
  }
  return warnings;
}

function countFrames(ffprobeBin, video) {
  const output = run(ffprobeBin, ['-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', video]);
  const count = Number(output.trim());
  return Number.isFinite(count) && count > 0 ? count : null;
}

function decode(ffmpegBin, video) {
  try {
    run(ffmpegBin, ['-v', 'error', '-i', video, '-f', 'null', '-']);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String(error.stderr || error.message || '').trim().slice(0, 2000) };
  }
}

export function checkSampleAspectRatio(sar) {
  if (sar == null) return null;
  const normalized = String(sar).trim();
  if (!normalized || normalized.toUpperCase() === 'N/A' || normalized === '0:1' || normalized === '0:0' || normalized === '1:1') {
    return null;
  }
  const match = /^(\d+):(\d+)$/.exec(normalized);
  if (match) {
    const num = Number(match[1]);
    const den = Number(match[2]);
    if (num === 0 || (num > 0 && num === den)) return null;
  }
  return `Non-square sample_aspect_ratio (${normalized}) detected; video playback may appear horizontally squished or vertically stretched. Normalize with setsar=1 or match capture viewport and --window-size dimensions.`;
}

export function parsePpmFrame(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 11) return null;
  let offset = 0;
  const tokens = [];
  while (tokens.length < 4 && offset < buffer.length) {
    while (offset < buffer.length && (buffer[offset] === 0x20 || buffer[offset] === 0x09 || buffer[offset] === 0x0a || buffer[offset] === 0x0d)) {
      offset += 1;
    }
    if (offset >= buffer.length) break;
    if (buffer[offset] === 0x23) {
      while (offset < buffer.length && buffer[offset] !== 0x0a) offset += 1;
      continue;
    }
    const start = offset;
    while (offset < buffer.length && buffer[offset] !== 0x20 && buffer[offset] !== 0x09 && buffer[offset] !== 0x0a && buffer[offset] !== 0x0d && buffer[offset] !== 0x23) {
      offset += 1;
    }
    tokens.push(buffer.subarray(start, offset).toString('ascii'));
  }
  if (tokens.length < 4 || tokens[0] !== 'P6') return null;
  const width = Number(tokens[1]);
  const height = Number(tokens[2]);
  const maxVal = Number(tokens[3]);
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0 || maxVal !== 255) {
    return null;
  }
  if (offset >= buffer.length) return null;
  offset += 1;
  const expectedBytes = width * height * 3;
  if (buffer.length - offset < expectedBytes) return null;
  return {
    width,
    height,
    data: buffer.subarray(offset, offset + expectedBytes),
  };
}

function columnAverageRgb(data, width, height, x) {
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  const stride = width * 3;
  for (let y = 0; y < height; y += 1) {
    const offset = y * stride + x * 3;
    sumR += data[offset];
    sumG += data[offset + 1];
    sumB += data[offset + 2];
  }
  return [
    Math.round(sumR / height),
    Math.round(sumG / height),
    Math.round(sumB / height),
  ];
}

function isUniformColumn(data, width, height, x, refR, refG, refB, tolerance) {
  const stride = width * 3;
  for (let y = 0; y < height; y += 1) {
    const offset = y * stride + x * 3;
    if (
      Math.abs(data[offset] - refR) > tolerance
      || Math.abs(data[offset + 1] - refG) > tolerance
      || Math.abs(data[offset + 2] - refB) > tolerance
    ) {
      return false;
    }
  }
  return true;
}

export function analyzeFrameBorderGeometry(data, width, height, {
  tolerance = 8,
  minRightBlankRatio = 0.05,
  maxLeftBlankRatio = 0.05,
  minAsymmetryDelta = 0.05,
  maxLeftToRightRatio = 0.35,
  minContentWidthRatio = 0.4,
} = {}) {
  if (!data || width < 20 || height < 20 || data.length < width * height * 3) {
    return null;
  }
  const round4 = value => Math.round(value * 10000) / 10000;

  const rightRef = columnAverageRgb(data, width, height, width - 1);
  let rightBlankCols = 0;
  for (let x = width - 1; x >= 0; x -= 1) {
    if (!isUniformColumn(data, width, height, x, rightRef[0], rightRef[1], rightRef[2], tolerance)) {
      break;
    }
    rightBlankCols += 1;
  }

  const leftRef = columnAverageRgb(data, width, height, 0);
  let leftBlankCols = 0;
  for (let x = 0; x < width; x += 1) {
    if (!isUniformColumn(data, width, height, x, leftRef[0], leftRef[1], leftRef[2], tolerance)) {
      break;
    }
    leftBlankCols += 1;
  }

  const isSolidFrame = rightBlankCols >= width || leftBlankCols >= width;
  const leftBlankRatio = leftBlankCols / width;
  const rightBlankRatio = rightBlankCols / width;
  const contentRightEdgeRatio = Math.max(0, (width - rightBlankCols) / width);
  const contentWidthRatio = Math.max(0, (width - leftBlankCols - rightBlankCols) / width);

  const asymmetricRightBlank = !isSolidFrame
    && contentWidthRatio >= minContentWidthRatio
    && rightBlankRatio >= minRightBlankRatio
    && leftBlankRatio <= maxLeftBlankRatio
    && (rightBlankRatio - leftBlankRatio) >= minAsymmetryDelta
    && leftBlankRatio <= rightBlankRatio * maxLeftToRightRatio;

  return {
    width,
    height,
    leftBlankCols,
    rightBlankCols,
    leftBlankRatio: round4(leftBlankRatio),
    rightBlankRatio: round4(rightBlankRatio),
    contentRightEdgeRatio: round4(contentRightEdgeRatio),
    contentWidthRatio: round4(contentWidthRatio),
    isSolidFrame,
    asymmetricRightBlank,
  };
}

export function formatAsymmetricRightBlankWarning(geometry) {
  if (!geometry?.asymmetricRightBlank) return null;
  const hasCols = Number.isFinite(geometry.width) && geometry.width > 0
    && Number.isFinite(geometry.rightBlankCols) && Number.isFinite(geometry.leftBlankCols);
  const contentRightEdge = hasCols
    ? Math.max(0, (geometry.width - geometry.rightBlankCols) / geometry.width)
    : geometry.contentRightEdgeRatio;
  const rightBlank = hasCols
    ? geometry.rightBlankCols / geometry.width
    : geometry.rightBlankRatio;
  const leftBlank = hasCols
    ? geometry.leftBlankCols / geometry.width
    : geometry.leftBlankRatio;
  const contentPct = (contentRightEdge * 100).toFixed(1);
  const rightPct = (rightBlank * 100).toFixed(1);
  const leftPct = (leftBlank * 100).toFixed(1);
  const narrowNote = geometry.width < 500 ? ` on a narrow (${geometry.width}px < 500px) frame` : '';
  return (
    `Asymmetric full-height uniform blank right margin detected${narrowNote} `
    + `(content right-edge ratio ${contentRightEdge.toFixed(3)} / ${contentPct}%, `
    + `right blank ${rightPct}% vs left blank ${leftPct}%). `
    + 'This usually happens when the captured window is wider than the rendered viewport '
    + '(due to a window minimum-width constraint or mismatched window/viewport dimensions) '
    + 'and the recorder scales the wider frame down non-uniformly. '
    + 'Keep the target viewport at or above the window minimum width and matched to the window size '
    + '(for Chromium/agent-browser, which enforces a 500px minimum window width—verified on macOS '
    + 'even in headless mode and applicable to headed/--headless=new windows across OSes—use '
    + 'width >= 500 with matching --window-size, e.g. '
    + '--args "--force-device-scale-factor=2,--window-size=500,900" and set viewport 500 900).'
  );
}

function extractSampleFrame(ffmpegBin, video, timestampSeconds, estimatedBytes) {
  const args = ['-hide_banner', '-v', 'error'];
  if (timestampSeconds != null && Number.isFinite(timestampSeconds) && timestampSeconds > 0) {
    args.push('-ss', timestampSeconds.toFixed(3));
  }
  args.push('-i', video, '-frames:v', '1', '-c:v', 'ppm', '-f', 'image2pipe', 'pipe:1');
  const result = spawnSync(ffmpegBin, args, {
    maxBuffer: Math.max(64 * 1024 * 1024, estimatedBytes + 1024 * 1024),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error || result.status !== 0 || !Buffer.isBuffer(result.stdout) || result.stdout.length === 0) {
    return null;
  }
  return parsePpmFrame(result.stdout);
}

function inspectFrameGeometry(ffmpegBin, video, stream) {
  const width = Number(stream.width);
  const height = Number(stream.height);
  const estimatedBytes = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? width * height * 3
    : 0;
  const duration = stream.duration;
  const candidates = Number.isFinite(duration) && duration > 0.2
    ? [duration * 0.5, duration * 0.25, duration * 0.75]
    : [null];

  let fallbackSolid = null;
  for (const ts of candidates) {
    const frame = extractSampleFrame(ffmpegBin, video, ts, estimatedBytes);
    if (!frame) continue;
    const analysis = analyzeFrameBorderGeometry(frame.data, frame.width, frame.height);
    if (!analysis) continue;
    const result = {
      ...analysis,
      sampledAtSeconds: ts == null ? 0 : Math.round(ts * 1000) / 1000,
    };
    if (!analysis.isSolidFrame) return result;
    if (!fallbackSolid) fallbackSolid = result;
  }

  if (fallbackSolid) return fallbackSolid;
  if (candidates[0] !== null) {
    const frame = extractSampleFrame(ffmpegBin, video, null, estimatedBytes);
    if (frame) {
      const analysis = analyzeFrameBorderGeometry(frame.data, frame.width, frame.height);
      if (analysis) return { ...analysis, sampledAtSeconds: 0 };
    }
  }
  return null;
}

export function parseFrameTimestamps(output, limit) {
  const times = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const firstField = trimmed.split(',')[0].trim();
    if (!firstField) continue;
    const value = Number(firstField);
    if (Number.isFinite(value)) {
      times.push(value);
      if (times.length >= limit) break;
    }
  }
  return times;
}

export function summarizeTimestampDeltas(times) {
  if (times.length < 3) return null;
  const deltas = [];
  for (let index = 1; index < times.length; index += 1) deltas.push((times[index] - times[index - 1]) * 1000);
  const sorted = [...deltas].sort((a, b) => a - b);
  const mean = deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
  const round = value => Math.round(value * 100) / 100;
  return {
    samples: deltas.length,
    medianMs: round(sorted[Math.floor(sorted.length / 2)]),
    meanMs: round(mean),
    minMs: round(sorted[0]),
    maxMs: round(sorted[sorted.length - 1]),
    over20ms: deltas.filter(delta => delta > 20).length,
    nonMonotonicCount: deltas.filter(delta => delta < 0).length,
    zeroDeltaCount: deltas.filter(delta => delta === 0).length,
  };
}

function summarizeCadence(ffprobeBin, video, limit) {
  const output = run(ffprobeBin, ['-v', 'error', '-select_streams', 'v:0', '-show_frames',
    '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'csv=p=0', video]);
  return summarizeTimestampDeltas(parseFrameTimestamps(output, limit));
}

function readReceipt(path) {
  const payload = JSON.parse(readFileSync(path, 'utf8'));
  return payload.data ?? payload;
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      video: { type: 'string' },
      receipt: { type: 'string' },
      cadence: { type: 'boolean' },
      limit: { type: 'string', default: '600' },
      'expected-fps': { type: 'string' },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  const videoPath = values.video ?? (positionals.length === 1 ? positionals[0] : null);
  if (!videoPath || (values.video && positionals.length > 0) || positionals.length > 1) {
    throw new Error('--video FILE (or a single positional FILE) is required');
  }
  const expectedFps = values['expected-fps'] !== undefined
    ? numberOption(values['expected-fps'], '--expected-fps', 1, 240)
    : null;
  const { ffmpeg: ffmpegBin, ffprobe: ffprobeBin } = resolveVerifyBinaries();
  const bytes = statSync(videoPath).size;
  const report = {
    video: videoPath,
    bytes,
    stream: probe(ffprobeBin, videoPath),
    warnings: [],
  };
  const declaredFrames = Number(report.stream.nb_frames);
  report.frames = Number.isFinite(declaredFrames) && declaredFrames > 0
    ? declaredFrames
    : countFrames(ffprobeBin, videoPath);
  report.decode = decode(ffmpegBin, videoPath);
  if (!report.decode.ok) report.warnings.push('The file did not decode cleanly.');
  if (report.frames === null) report.warnings.push('Could not determine the frame count.');

  const sarWarning = checkSampleAspectRatio(report.stream.sample_aspect_ratio);
  if (sarWarning) report.warnings.push(sarWarning);

  report.warnings.push(...checkStreamCompatibility(report.stream, { videoPath, bytes, expectedFps }));

  if (report.decode.ok) {
    const geometry = inspectFrameGeometry(ffmpegBin, videoPath, report.stream);
    if (geometry) {
      report.geometry = geometry;
      const borderWarning = formatAsymmetricRightBlankWarning(geometry);
      if (borderWarning) report.warnings.push(borderWarning);
    }
  }

  if (values.receipt) {
    const stored = readReceipt(values.receipt);
    report.receipt = { frames: stored.frames ?? null, capturedFrames: stored.capturedFrames ?? null };
    if (stored.capturedFrames === 0) report.warnings.push('capturedFrames is 0; the recorder captured no source frames.');
    if (stored.frames == null || stored.capturedFrames == null) {
      report.warnings.push('Receipt is missing frames or capturedFrames.');
    }
  }
  if (values.cadence) {
    report.cadence = summarizeCadence(ffprobeBin, videoPath, numberOption(values.limit, '--limit', 2, 100000));
    report.cadenceNote = 'Informational only: muxer timestamps are not independent proof that the application painted new frames at this rate.';
    if (!report.cadence) {
      report.warnings.push('Not enough frames to summarize cadence.');
    } else {
      if (report.cadence.nonMonotonicCount > 0) {
        report.warnings.push(
          `Detected ${report.cadence.nonMonotonicCount} non-monotonic (backwards) frame timestamp jump(s) (minMs=${report.cadence.minMs}); normalize VFR timestamps upstream.`,
        );
      }
      if (report.cadence.zeroDeltaCount > 0) {
        report.warnings.push(
          `Detected ${report.cadence.zeroDeltaCount} duplicate/zero-delta frame timestamp(s) out of ${report.cadence.samples} intervals.`,
        );
      }
    }
  }
  console.log(JSON.stringify(report, null, 2));
  if (!report.decode.ok) process.exitCode = 1;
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
