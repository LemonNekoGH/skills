#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const help = `Compile-once macOS helper for iOS Simulator Vision OCR, taps, right-clicks,
60 Hz eased drags, cursor parking, window activation, and window bounds discovery.

Usage:
  node ios-sim-touch.mjs ocr <image.png>
  node ios-sim-touch.mjs tap <screenX> <screenY>
  node ios-sim-touch.mjs long-press <screenX> <screenY> [durationMs]
  node ios-sim-touch.mjs right-click <screenX> <screenY>
  node ios-sim-touch.mjs drag <x1> <y1> <x2> <y2> <durationMs>
  node ios-sim-touch.mjs park <screenX> <screenY>
  node ios-sim-touch.mjs activate
  node ios-sim-touch.mjs windows

Compiles scripts/ios-sim-touch.swift once into a content-hashed binary in
os.tmpdir() so repeated OCR and touch calls run in <1 s instead of paying
Swift JIT startup (~20-25 s) on every invocation.
`;

function ensureBinary() {
  if (process.platform !== 'darwin') {
    throw new Error('ios-sim-touch.mjs requires macOS (CoreGraphics + Vision)');
  }
  const sourcePath = fileURLToPath(new URL('./ios-sim-touch.swift', import.meta.url));
  const hash = createHash('sha256').update(readFileSync(sourcePath)).digest('hex').slice(0, 12);
  const cacheDir = join(tmpdir(), 'screen-recording-cache');
  const binPath = join(cacheDir, `ios-sim-touch-${hash}`);
  if (existsSync(binPath)) return binPath;

  mkdirSync(cacheDir, { recursive: true });
  const build = spawnSync('swiftc', ['-O', sourcePath, '-o', binPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (build.error) throw build.error;
  if (build.status !== 0) {
    throw new Error(build.stderr?.trim() || `swiftc failed (${build.status})`);
  }
  return binPath;
}

function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help') || args.includes('-h')) {
    console.log(help);
    return;
  }
  const binPath = ensureBinary();
  const res = spawnSync(binPath, args, { stdio: 'inherit' });
  if (res.error) throw res.error;
  process.exitCode = res.status ?? 1;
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
