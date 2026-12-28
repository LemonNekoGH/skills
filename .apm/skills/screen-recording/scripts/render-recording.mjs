#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const DEFAULT_FFMPEG_FALLBACKS = [
  '/run/current-system/sw/bin/ffmpeg',
  join(homedir(), '.nix-profile', 'bin', 'ffmpeg'),
  '/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg',
  '/usr/local/opt/ffmpeg-full/bin/ffmpeg',
  '/opt/local/bin/ffmpeg',
];

export const LATIN_FONT_CANDIDATES = [
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  '/System/Library/Fonts/SFNS.ttf',
  '/System/Library/Fonts/Helvetica.ttc',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  'C:\\Windows\\Fonts\\arialbd.ttf',
  'C:\\Windows\\Fonts\\segoeui.ttf',
];

export const CJK_FONT_CANDIDATES = [
  '/System/Library/Fonts/Hiragino Sans GB.ttc',
  '/System/Library/Fonts/STHeiti Medium.ttc',
  '/System/Library/Fonts/PingFang.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc',
  'C:\\Windows\\Fonts\\msyhbd.ttc',
];

const REQUIRED_FILTERS = ['drawtext', 'ass'];
const REQUIRED_ENCODERS = ['libx264rgb'];

const help = `Add presentation overlays to a recording without changing its cadence.

Usage:
  node render-recording.mjs VIDEO TIMELINE OUTPUT.mkv
       [--cursor PNG] [--font FILE] [--cursor-size 32]
       [--hotspot-x 0] [--hotspot-y 0] [--expected-fps 60]
       [--top-bar 0] [--bg 0x0d1016] [--label-position top|bottom]
       [--mp4 PR_READY.mp4] [--crf 18]
       [--ffmpeg PATH] [--overwrite | -y]

Named flag aliases are also supported:
  node render-recording.mjs --input VIDEO --timeline TIMELINE
       [--output OUTPUT.mkv] [--mp4 PR_READY.mp4] [options...]

Requires Node.js and FFmpeg/ffprobe with drawtext, ass, and libx264rgb.
FFmpeg resolution checks --ffmpeg / FFMPEG_BIN first, then every ffmpeg on PATH
(in PATH order, so a secondary Nix/full build behind a stripped Homebrew binary
is discovered automatically), and falls back to /run/current-system/sw/bin/ffmpeg,
~/.nix-profile/bin/ffmpeg, /opt/homebrew/opt/ffmpeg-full/bin/ffmpeg, and
/usr/local/opt/ffmpeg-full/bin/ffmpeg (pairing with sibling ffprobe unless
FFPROBE_BIN is set).

--top-bar PX pads an external caption bar above the source video (offsetting
click rings and cursor coordinates by +PX) so step labels never cover top UI.
Step text wraps automatically to fit narrow viewports. When --font is omitted,
a platform font is auto-resolved to avoid Fontconfig errors.
--mp4 exports a GitHub-PR-ready H.264 yuv420p High@L5.1 bt709 +faststart MP4
(and can be used without --output when a lossless MKV master is not required).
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

function inspectFfmpeg(ffmpegBin, env) {
  const filters = spawnSync(ffmpegBin, ['-hide_banner', '-filters'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  });
  if (filters.error) {
    return { ok: false, reason: filters.error.code === 'ENOENT' ? 'not found' : filters.error.message };
  }
  if (filters.status !== 0) {
    return { ok: false, reason: filters.stderr?.trim() || `exited ${filters.status}` };
  }
  const encoders = spawnSync(ffmpegBin, ['-hide_banner', '-encoders'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  });
  if (encoders.error) {
    return { ok: false, reason: encoders.error.code === 'ENOENT' ? 'not found' : encoders.error.message };
  }
  if (encoders.status !== 0) {
    return { ok: false, reason: encoders.stderr?.trim() || `exited ${encoders.status}` };
  }
  const missing = [];
  for (const filter of REQUIRED_FILTERS) {
    if (!new RegExp(`^\\s*[.A-Z]+\\s+${filter}\\s+`, 'm').test(filters.stdout)) {
      missing.push(`filter:${filter}`);
    }
  }
  for (const encoder of REQUIRED_ENCODERS) {
    if (!new RegExp(`^\\s*[.A-Z]+\\s+${encoder}\\s+`, 'm').test(encoders.stdout)) {
      missing.push(`encoder:${encoder}`);
    }
  }
  if (missing.length) {
    return { ok: false, reason: `missing ${missing.join(', ')}` };
  }
  return { ok: true };
}

function resolveFfprobeFor(ffmpegBin, explicitFfprobe) {
  if (explicitFfprobe) return explicitFfprobe;
  if (ffmpegBin.includes('/') || ffmpegBin.includes('\\')) {
    const probeName = ffmpegBin.toLowerCase().endsWith('.exe') ? 'ffprobe.exe' : 'ffprobe';
    const sibling = join(dirname(ffmpegBin), probeName);
    if (existsSync(sibling)) return sibling;
  }
  return 'ffprobe';
}

function collectPathFfmpegs(env) {
  const pathVar = env?.PATH ?? env?.Path ?? '';
  if (!pathVar) return [];
  const names = process.platform === 'win32' ? ['ffmpeg.exe', 'ffmpeg'] : ['ffmpeg'];
  const found = [];
  const seen = new Set();
  for (const dir of pathVar.split(delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = join(dir, name);
      if (!seen.has(candidate) && existsSync(candidate)) {
        seen.add(candidate);
        found.push(candidate);
      }
    }
  }
  return found;
}

export function resolveFfmpeg({
  ffmpeg,
  ffprobe,
  env = process.env,
  fallbackPaths = DEFAULT_FFMPEG_FALLBACKS,
} = {}) {
  const explicitFfmpeg = (ffmpeg ?? env.FFMPEG_BIN ?? '').trim();
  const explicitFfprobe = (ffprobe ?? env.FFPROBE_BIN ?? '').trim();
  if (explicitFfmpeg) {
    const check = inspectFfmpeg(explicitFfmpeg, env);
    if (!check.ok) {
      throw new Error(
        `Configured FFmpeg (${explicitFfmpeg}) cannot render overlays (${check.reason}). `
        + 'Required: drawtext, ass, and libx264rgb. On macOS, install ffmpeg-full '
        + '(brew install ffmpeg-full) or point --ffmpeg / FFMPEG_BIN at a full build.',
      );
    }
    return {
      ffmpeg: explicitFfmpeg,
      ffprobe: resolveFfprobeFor(explicitFfmpeg, explicitFfprobe),
    };
  }

  const pathCandidates = collectPathFfmpegs(env);
  const candidates = [];
  const seen = new Set();
  for (const item of [...(pathCandidates.length ? pathCandidates : ['ffmpeg']), ...fallbackPaths]) {
    if (!seen.has(item)) {
      seen.add(item);
      candidates.push(item);
    }
  }

  const checked = [];
  for (const candidate of candidates) {
    if (candidate !== 'ffmpeg' && !existsSync(candidate)) {
      checked.push(`${candidate} (not found)`);
      continue;
    }
    const check = inspectFfmpeg(candidate, env);
    if (check.ok) {
      return {
        ffmpeg: candidate,
        ffprobe: resolveFfprobeFor(candidate, explicitFfprobe),
      };
    }
    checked.push(`${candidate} (${check.reason})`);
  }

  throw new Error(
    `No FFmpeg binary with drawtext, ass, and libx264rgb found (checked: ${checked.join('; ')}). `
    + 'Install a full FFmpeg build (on macOS: brew install ffmpeg-full, which provides '
    + '/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg or /usr/local/opt/ffmpeg-full/bin/ffmpeg) '
    + 'or override with --ffmpeg PATH or FFMPEG_BIN / FFPROBE_BIN.',
  );
}

export function resolveDefaultFont(explicitFont, sampleText = '', {
  latinCandidates = LATIN_FONT_CANDIDATES,
  cjkCandidates = CJK_FONT_CANDIDATES,
} = {}) {
  if (explicitFont) return resolve(explicitFont);
  const needsCjk = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/.test(sampleText);
  const ordered = needsCjk
    ? [...cjkCandidates, ...latinCandidates]
    : [...latinCandidates, ...cjkCandidates];
  return ordered.find(candidate => existsSync(candidate)) ?? null;
}

function charWidthUnits(ch) {
  const code = ch.codePointAt(0) ?? 0;
  if (code > 0x2e7f) return 1.02;
  if ('iIl1.,:;\'|! '.includes(ch)) return 0.38;
  if ('mwMW@#%&'.includes(ch)) return 0.82;
  return 0.58;
}

export function wrapLabelText(text, maxWidthPx, fontSize) {
  if (!text || !Number.isFinite(maxWidthPx) || !Number.isFinite(fontSize) || maxWidthPx <= 0 || fontSize <= 0) {
    return text;
  }
  const maxUnits = Math.max(4, maxWidthPx / fontSize);
  const outLines = [];
  for (const rawLine of String(text).split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      outLines.push('');
      continue;
    }
    let current = '';
    let currentUnits = 0;
    // Tokenize into spaces, CJK single chars, or Latin word chunks.
    const tokens = trimmed.match(/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]|\s+|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/g) || [trimmed];
    for (const token of tokens) {
      const tokenUnits = [...token].reduce((sum, ch) => sum + charWidthUnits(ch), 0);
      if (current && currentUnits + tokenUnits > maxUnits) {
        outLines.push(current.trimEnd());
        const nextToken = token.trimStart();
        if (!nextToken) {
          current = '';
          currentUnits = 0;
          continue;
        }
        // Hard-break an overlong single Latin token if it alone exceeds maxUnits.
        if (tokenUnits > maxUnits && nextToken.length > 1) {
          current = '';
          currentUnits = 0;
          for (const ch of nextToken) {
            const w = charWidthUnits(ch);
            if (current && currentUnits + w > maxUnits) {
              outLines.push(current);
              current = ch;
              currentUnits = w;
            } else {
              current += ch;
              currentUnits += w;
            }
          }
          continue;
        }
        current = nextToken;
        currentUnits = [...nextToken].reduce((sum, ch) => sum + charWidthUnits(ch), 0);
      } else {
        if (!current && /^\s+$/.test(token)) continue;
        current += token;
        currentUnits += tokenUnits;
      }
    }
    if (current.trimEnd()) outLines.push(current.trimEnd());
  }
  return outLines.join('\n');
}

export function encodePrMp4({
  ffmpeg,
  input,
  output,
  fps = 60,
  crf = 18,
  overwrite = false,
  preserveAudio = false,
}) {
  if (!overwrite && existsSync(output)) {
    throw new Error('MP4 output already exists; pass --overwrite (-y) or choose a new path');
  }
  const args = [
    '-hide_banner', '-loglevel', 'warning', overwrite ? '-y' : '-n',
    '-i', input,
    '-vf', 'setsar=1,scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-profile:v', 'high', '-level:v', '5.1',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-crf', String(crf), '-preset', 'medium',
    '-r', String(fps), '-fps_mode', 'cfr',
    '-movflags', '+faststart',
  ];
  if (preserveAudio) {
    args.push('-map', '0:v:0', '-map', '0:a?', '-c:a', 'aac', '-b:a', '128k');
  } else {
    args.push('-an');
  }
  args.push(output);
  run(ffmpeg, args, { stdio: ['ignore', 'ignore', 'inherit'] });
}

function probe(ffprobeBin, path) {
  return JSON.parse(run(ffprobeBin, [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', path,
  ]));
}

function finite(value, name, minimum = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum) {
    throw new Error(`${name} must be a finite number >= ${minimum}`);
  }
  return value;
}

function numberOption(value, name, minimum = 0) {
  if (value.trim() === '') throw new Error(`${name} must be a number`);
  return finite(Number(value), name, minimum);
}

function point(value, name, width, height) {
  if (!Array.isArray(value) || value.length !== 2) throw new Error(`${name} must be [x, y]`);
  const [x, y] = value.map(component => finite(component, name));
  if (x >= width || y >= height) throw new Error(`${name} lies outside the source video`);
  return [x, y];
}

function samePoint(first, second) {
  return first !== null && first[0] === second[0] && first[1] === second[1];
}

function number(value) {
  return Number(value.toFixed(6)).toString();
}

function segmentExpression(move, axis) {
  const from = number(move.from[axis]);
  const delta = number(move.to[axis] - move.from[axis]);
  const start = number(move.t);
  const duration = number(move.duration_ms / 1000);
  const p = `((t-${start})/${duration})`;
  const eased = `if(lt(${p},0.5),4*pow(${p},3),1-pow(-2*${p}+2,3)/2)`;
  return `${from}+(${delta})*(${eased})`;
}

function positionExpression(moves, initial, axis) {
  let expression = number(initial[axis]);
  for (const move of moves) {
    const start = number(move.t);
    const end = number(move.end);
    const segment = segmentExpression(move, axis);
    const target = number(move.to[axis]);
    expression = `if(lt(t,${start}),${expression},if(lt(t,${end}),${segment},${target}))`;
  }
  return expression;
}

function scaleExpression(clicks) {
  let expression = '1';
  for (const click of clicks) {
    const t = number(click.t);
    const d = `(t-${t})`;
    const active = `if(lt(${d},0.0814),1-0.14*(${d}/0.0814),`
      + `if(lt(${d},0.2516),0.86+0.195*((${d}-0.0814)/0.1702),`
      + `1.055-0.055*((${d}-0.2516)/0.1184)))`;
    expression = `if(gte(t,${t})*lt(t,${number(click.t + 0.37)}),${active},${expression})`;
  }
  return expression;
}

function assTime(seconds) {
  const centiseconds = Math.max(0, Math.round(seconds * 100));
  const cs = centiseconds % 100;
  const totalSeconds = Math.floor(centiseconds / 100);
  const s = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const m = totalMinutes % 60;
  const h = Math.floor(totalMinutes / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function circleDrawing(radius) {
  const r = number(radius);
  const k = number(radius * 0.5522847498);
  return `m 0 -${r} b ${k} -${r} ${r} -${k} ${r} 0 `
    + `b ${r} ${k} ${k} ${r} 0 ${r} `
    + `b -${k} ${r} -${r} ${k} -${r} 0 `
    + `b -${r} -${k} -${k} -${r} 0 -${r}`;
}

function writeRings(path, clicks, width, height, logicalScale, duration, yOffset = 0) {
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Ring,Sans,20,&H00FFFFFF,&H00FFFFFF,&H00359BFF,&H00000000,0,0,0,0,100,100,0,0,1,3,0,5,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const drawing = circleDrawing(21 * logicalScale);
  const lines = [header];
  for (const click of clicks) {
    const [x, y] = click.at;
    const tags = `\\an5\\pos(${x},${y + yOffset})\\bord${3 * logicalScale}\\shad0`
      + '\\1a&HFF&\\3c&H359BFF&\\fscx35\\fscy35'
      + '\\t(0,650,0.4,\\fscx145\\fscy145)\\fad(0,650)\\p1';
    const end = Math.min(duration, click.t + 0.65);
    lines.push(`Dialogue: 0,${assTime(click.t)},${assTime(end)},Ring,,0,0,0,,{${tags}}${drawing}\n`);
  }
  writeFileSync(path, lines.join(''), 'utf8');
}

function validateTimeline(data, width, height, duration) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Timeline must be an object');
  }
  const logicalScale = finite(data.logical_scale === undefined ? 1 : data.logical_scale, 'logical_scale', 0.01);
  if (!Array.isArray(data.events)) throw new Error('events must be an array');
  const moves = [];
  const clicks = [];
  const steps = [];
  let previousTime = -1;
  for (const raw of data.events) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Each event must be an object');
    }
    const event = { ...raw, t: finite(raw.t, 'event.t') };
    if (event.t < previousTime || event.t >= duration) {
      throw new Error('Events must be in chronological order and inside the clip');
    }
    previousTime = event.t;
    if (event.type === 'move') {
      event.from = point(event.from, 'move.from', width, height);
      event.to = point(event.to, 'move.to', width, height);
      event.end = event.t + finite(event.duration_ms, 'move.duration_ms', 1) / 1000;
      if (event.end > duration) throw new Error('A recorded movement extends past the clip');
      const previous = moves.at(-1);
      if (previous && event.t < previous.end) throw new Error('Recorded movements must not overlap');
      if (previous && !samePoint(event.from, previous.to)) {
        throw new Error('Consecutive movements must share their endpoint');
      }
      const distance = Math.hypot(event.to[0] - event.from[0], event.to[1] - event.from[1]) / logicalScale;
      const recommended = Math.round(Math.min(1200, Math.max(240, 120 + 25 * Math.sqrt(distance))));
      console.log(JSON.stringify({
        move_t: event.t, recorded_duration_ms: event.duration_ms, recommended_duration_ms: recommended,
      }));
      moves.push(event);
      continue;
    }
    if (event.type === 'click') {
      event.at = point(event.at, 'click.at', width, height);
      clicks.push(event);
      continue;
    }
    if (event.type === 'step') {
      if (typeof event.text !== 'string' || event.text.includes('\0')) {
        throw new Error('step.text must be text without NUL characters');
      }
      steps.push(event);
      continue;
    }
    throw new Error(`Unknown event type: ${event.type}`);
  }
  let initial = null;
  if (data.initial_pointer != null) {
    initial = point(data.initial_pointer, 'initial_pointer', width, height);
  } else if (moves.length) {
    initial = moves[0].from;
  } else if (clicks.length) {
    throw new Error('Click-only timelines require initial_pointer: [x, y]');
  }
  if (moves.length && !samePoint(initial, moves[0].from)) {
    throw new Error('initial_pointer must match the first move.from');
  }
  for (const click of clicks) {
    let position = initial;
    for (const move of moves) {
      if (move.t > click.t) break;
      if (click.t < move.end) throw new Error('A click occurs before the recorded movement finishes');
      position = move.to;
    }
    if (!samePoint(position, click.at)) throw new Error('A click does not match the current pointer position');
  }
  return { logicalScale, initial, moves, clicks, steps };
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      overwrite: { type: 'boolean', short: 'y', default: false },
      input: { type: 'string' },
      timeline: { type: 'string' },
      output: { type: 'string' },
      mp4: { type: 'string' },
      crf: { type: 'string', default: '18' },
      ffmpeg: { type: 'string' },
      cursor: { type: 'string' },
      font: { type: 'string' },
      'cursor-size': { type: 'string', default: '32' },
      'hotspot-x': { type: 'string', default: '0' },
      'hotspot-y': { type: 'string', default: '0' },
      'expected-fps': { type: 'string', default: '60' },
      'top-bar': { type: 'string', default: '0' },
      bg: { type: 'string', default: '0x0d1016' },
      'label-position': { type: 'string', default: 'top' },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }

  let rawVideo = values.input;
  let rawTimeline = values.timeline;
  let rawOutput = values.output;
  if (positionals.length === 3 && !rawVideo && !rawTimeline && !rawOutput) {
    [rawVideo, rawTimeline, rawOutput] = positionals;
  } else if (positionals.length > 0) {
    throw new Error('Specify VIDEO TIMELINE OUTPUT.mkv or use --input/--timeline/--output/--mp4. See --help.');
  }
  if (!rawVideo || !rawTimeline || (!rawOutput && !values.mp4)) {
    throw new Error('Specify VIDEO TIMELINE OUTPUT.mkv (or --input, --timeline, and --output or --mp4). See --help.');
  }

  const video = resolve(rawVideo);
  const timeline = resolve(rawTimeline);
  const output = rawOutput ? resolve(rawOutput) : null;
  const mp4Output = values.mp4 ? resolve(values.mp4) : null;
  const cursor = values.cursor ? resolve(values.cursor) : fileURLToPath(new URL('../assets/cursor.png', import.meta.url));
  if (output && extname(output).toLowerCase() !== '.mkv') {
    throw new Error('Use .mkv for the lossless master (or pass --mp4 FILE for H.264 PR delivery)');
  }
  if (output && !values.overwrite && existsSync(output)) {
    throw new Error('Output already exists; pass --overwrite (-y) or choose a new path');
  }
  if (mp4Output && !values.overwrite && existsSync(mp4Output)) {
    throw new Error('MP4 output already exists; pass --overwrite (-y) or choose a new path');
  }
  const labelPosition = values['label-position'];
  if (!['top', 'bottom'].includes(labelPosition)) {
    throw new Error('--label-position must be top or bottom');
  }
  const expectedFps = numberOption(values['expected-fps'], '--expected-fps', 0.01);
  const cursorSize = numberOption(values['cursor-size'], '--cursor-size', 1);
  const hotspotX = numberOption(values['hotspot-x'], '--hotspot-x');
  const hotspotY = numberOption(values['hotspot-y'], '--hotspot-y');
  const rawTopBar = numberOption(values['top-bar'], '--top-bar', 0);
  const topBar = rawTopBar > 0 ? Math.max(2, Math.round(rawTopBar / 2) * 2) : 0;
  const crf = numberOption(values.crf, '--crf', 0);

  const { ffmpeg: ffmpegBin, ffprobe: ffprobeBin } = resolveFfmpeg({ ffmpeg: values.ffmpeg });
  const metadata = probe(ffprobeBin, video);
  const stream = metadata.streams.find(item => item.codec_type === 'video');
  if (!stream) throw new Error('Input has no video stream');
  const hasAudio = metadata.streams.some(item => item.codec_type === 'audio');
  if (Math.abs(Number(stream.start_time ?? 0)) > 0.000001) {
    throw new Error('Normalize video and audio timestamps to a zero video start upstream before rendering');
  }
  const formats = JSON.parse(run(ffprobeBin, ['-v', 'error', '-show_pixel_formats', '-of', 'json'])).pixel_formats;
  const pixelInfo = formats.find(item => item.name === stream.pix_fmt);
  if (!pixelInfo || (pixelInfo.components ?? []).some(component => component.bit_depth > 8)) {
    throw new Error('This RGB24 compositor supports only SDR sources with at most 8 bits per component');
  }
  if (['smpte2084', 'arib-std-b67'].includes(stream.color_transfer)) {
    throw new Error('HDR input requires an explicit upstream color workflow; this compositor supports SDR only');
  }
  if (stream.side_data_list?.some(side => Math.abs(Number(side.rotation ?? 0)) > 0.01)) {
    throw new Error('Normalize video rotation upstream before mapping timeline coordinates');
  }
  const [numerator, denominator] = stream.avg_frame_rate.split('/').map(Number);
  const fps = denominator ? numerator / denominator : 0;
  if (!Number.isFinite(fps) || Math.abs(fps - expectedFps) > 0.01) {
    throw new Error(`Source fps ${fps} differs from expected ${expectedFps}; pass the actual --expected-fps explicitly. Frames will not be resampled.`);
  }
  const duration = finite(Number(stream.duration ?? metadata.format?.duration), 'Clip duration');
  if (duration === 0) throw new Error('Cannot determine the clip duration');
  const { width, height } = stream;
  const canvasHeight = height + topBar;
  const { logicalScale, initial, moves, clicks, steps } = validateTimeline(
    JSON.parse(readFileSync(timeline, 'utf8')), width, height, duration,
  );
  const png = readFileSync(cursor);
  if (png.length < 24 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Cursor must be a PNG image');
  }
  const cursorWidth = png.readUInt32BE(16);
  const cursorHeight = png.readUInt32BE(20);
  if (!cursorWidth || !cursorHeight) throw new Error('Cursor PNG dimensions must be positive');
  const shownHeight = cursorSize * cursorHeight / cursorWidth;
  if (hotspotX >= cursorSize || hotspotY >= shownHeight) throw new Error('Hotspot must lie inside the displayed cursor');

  const work = mkdtempSync(join(tmpdir(), 'recording-presentation-'));
  const masterTarget = output ?? join(work, 'temp-master.mkv');
  try {
    writeRings(join(work, 'rings.ass'), clicks, width, canvasHeight, logicalScale, duration, topBar);
    const allStepText = steps.map(s => s.text).join('\n');
    const resolvedFont = steps.some(s => s.text)
      ? resolveDefaultFont(values.font, allStepText)
      : null;
    let fontOption = '';
    if (resolvedFont) {
      copyFileSync(resolvedFont, join(work, 'label-font'));
      fontOption = 'fontfile=label-font:';
    }
    const padFilter = topBar > 0 ? `,pad=iw:ih+${topBar}:0:${topBar}:color=${values.bg}` : '';
    const filters = [`[0:v:0]format=rgb24${padFilter},ass=filename=rings.ass`];
    const fontSize = Math.round(15 * logicalScale);
    const boxBorder = Math.round(10 * logicalScale);
    const maxLabelWidth = Math.max(80, width - Math.round(48 * logicalScale));
    for (const [index, step] of steps.entries()) {
      if (!step.text) continue;
      const end = steps[index + 1]?.t ?? duration;
      const wrapped = wrapLabelText(step.text, maxLabelWidth, fontSize);
      writeFileSync(join(work, `label-${index}.txt`), wrapped, 'utf8');
      const yExpr = topBar > 0
        ? `'max(4,(${topBar}-text_h)/2)'`
        : labelPosition === 'bottom'
          ? `'h-text_h-${Math.round(18 * logicalScale)}'`
          : String(Math.round(18 * logicalScale));
      filters.push(`,drawtext=${fontOption}textfile=label-${index}.txt:expansion=none:`
        + `fontsize=${fontSize}:fontcolor=white:text_align=center:`
        + `x=(w-text_w)/2:y=${yExpr}:`
        + `box=1:boxcolor=0x15191e@0.9:boxborderw=${boxBorder}:`
        + `enable='gte(t,${number(step.t)})*lt(t,${number(end)})'`);
    }
    const command = ['-hide_banner', '-loglevel', 'warning', (values.overwrite || !output) ? '-y' : '-n', '-i', video];
    if (initial === null) {
      filters.push('[presented]');
    } else {
      command.push('-loop', '1', '-framerate', stream.avg_frame_rate, '-i', cursor);
      const scale = scaleExpression(clicks);
      const x = positionExpression(moves, initial, 0);
      const y = positionExpression(moves, initial, 1);
      const yTopOffset = topBar > 0 ? `+${topBar}` : '';
      filters.push(`[base];[1:v]format=rgba,scale=w='max(1,round(${cursorSize}*(${scale})))':`
        + `h=-1:eval=frame,pad=w=${Math.ceil(cursorSize * 1.1)}:h=${Math.ceil(shownHeight * 1.1)}:`
        + 'x=0:y=0:color=black@0:eval=frame[cursor];'
        + `[base][cursor]overlay=x='(${x})-${hotspotX}*(${scale})':`
        + `y='(${y})${yTopOffset}-${hotspotY}*(${scale})':`
        + 'eval=frame:shortest=1:format=rgb[presented]');
    }
    command.push('-filter_complex', filters.join(''), '-map', '[presented]', '-map', '0:a?',
      '-c:v', 'libx264rgb', '-crf', '0', '-preset', output ? 'medium' : 'ultrafast',
      '-fps_mode', 'passthrough', '-c:a', 'copy', masterTarget);
    run(ffmpegBin, command, { cwd: work, stdio: ['ignore', 'ignore', 'inherit'] });

    if (mp4Output) {
      encodePrMp4({
        ffmpeg: ffmpegBin,
        input: masterTarget,
        output: mp4Output,
        fps: Math.round(fps) || 60,
        crf,
        overwrite: values.overwrite,
        preserveAudio: hasAudio,
      });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const finalPath = output ?? mp4Output;
  const encoded = probe(ffprobeBin, finalPath).streams.find(item => item.codec_type === 'video');
  console.log(JSON.stringify({
    output,
    mp4: mp4Output,
    source_fps: fps,
    output_average_fps: encoded.avg_frame_rate,
    width: encoded.width,
    height: encoded.height,
    top_bar: topBar,
    codec: output ? 'libx264rgb' : 'h264',
    crf: output ? 0 : crf,
    cadence: output ? 'passthrough' : 'cfr',
  }));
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
