#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { createConnection } from 'node:net';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveFfmpeg } from './render-recording.mjs';

const help = `Host-side RFB 3.8 VNC-to-FFmpeg recorder for unattended macOS Tart VMs
(tart run --vnc-experimental), with zero external dependencies.

Usage:
  node tart-vnc-record.mjs --url "vnc://:PASSWORD@127.0.0.1:PORT"
       --output OUT.mkv [--fps 60] [--duration SECONDS] [--crf 18]
       [--ffmpeg PATH] [--overwrite | -y]

Features:
  - Pure-JS RFC 6143 VNC DES authentication (immune to Node/OpenSSL 3
    ERR_OSSL_EVP_UNSUPPORTED on des-ecb, no --openssl-legacy-provider needed);
  - Negotiates Raw (0) + DesktopSize (-223) pseudo-encoding;
  - Drift-compensated constant-rate RGB24 frame pump piped to FFmpeg
    (lossless libx264rgb for .mkv, or GitHub-PR-ready H.264 High@L5.1 bt709
    yuv420p +faststart for .mp4);
  - Prints JSON {"event":"recording_started","width":...,"height":...,"t0_epoch_ms":...}
    on first frame so callers can align post-composited timelines precisely;
  - Stops cleanly on --duration, SIGINT, or SIGTERM and flushes FFmpeg.
`;

// Standard FIPS 46-3 DES tables for pure-JS VNC RFC 6143 authentication.
const IP = [
  58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
  62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
  57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
  61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7,
];
const FP = [
  40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
  38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
  36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
  34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25,
];
const E = [
  32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9,
  8, 9, 10, 11, 12, 13, 12, 13, 14, 15, 16, 17,
  16, 17, 18, 19, 20, 21, 20, 21, 22, 23, 24, 25,
  24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1,
];
const P = [
  16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
  2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25,
];
const PC1 = [
  57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18,
  10, 2, 59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36,
  63, 55, 47, 39, 31, 23, 15, 7, 62, 54, 46, 38, 30, 22,
  14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 28, 20, 12, 4,
];
const PC2 = [
  14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4,
  26, 8, 16, 7, 27, 20, 13, 2, 41, 52, 31, 37, 47, 55, 30, 40,
  51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32,
];
const SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
const SBOX = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11],
];

function bytesToBits(buf) {
  const bits = new Uint8Array(buf.length * 8);
  for (let i = 0; i < buf.length; i += 1) {
    for (let b = 0; b < 8; b += 1) {
      bits[i * 8 + b] = (buf[i] >> (7 - b)) & 1;
    }
  }
  return bits;
}

function bitsToBytes(bits) {
  const out = Buffer.alloc(bits.length / 8);
  for (let i = 0; i < out.length; i += 1) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) val = (val << 1) | bits[i * 8 + b];
    out[i] = val;
  }
  return out;
}

function permute(bits, table) {
  const out = new Uint8Array(table.length);
  for (let i = 0; i < table.length; i += 1) out[i] = bits[table[i] - 1];
  return out;
}

function leftShift(bits, n) {
  const out = new Uint8Array(bits.length);
  for (let i = 0; i < bits.length; i += 1) out[i] = bits[(i + n) % bits.length];
  return out;
}

function generateSubkeys(key8) {
  const kBits = permute(bytesToBits(key8), PC1);
  let C = kBits.subarray(0, 28);
  let D = kBits.subarray(28, 56);
  const subkeys = [];
  for (let r = 0; r < 16; r += 1) {
    C = leftShift(C, SHIFTS[r]);
    D = leftShift(D, SHIFTS[r]);
    const cd = new Uint8Array(56);
    cd.set(C, 0);
    cd.set(D, 28);
    subkeys.push(permute(cd, PC2));
  }
  return subkeys;
}

export function desEncryptBlock(block8, key8) {
  const subkeys = generateSubkeys(key8);
  const ip = permute(bytesToBits(block8), IP);
  let L = ip.subarray(0, 32);
  let R = ip.subarray(32, 64);
  for (let r = 0; r < 16; r += 1) {
    const exp = permute(R, E);
    const xored = new Uint8Array(48);
    for (let i = 0; i < 48; i += 1) xored[i] = exp[i] ^ subkeys[r][i];
    const sOut = new Uint8Array(32);
    for (let box = 0; box < 8; box += 1) {
      const off = box * 6;
      const row = (xored[off] << 1) | xored[off + 5];
      const col = (xored[off + 1] << 3) | (xored[off + 2] << 2) | (xored[off + 3] << 1) | xored[off + 4];
      const val = SBOX[box][row * 16 + col];
      sOut[box * 4] = (val >> 3) & 1;
      sOut[box * 4 + 1] = (val >> 2) & 1;
      sOut[box * 4 + 2] = (val >> 1) & 1;
      sOut[box * 4 + 3] = val & 1;
    }
    const f = permute(sOut, P);
    const nextR = new Uint8Array(32);
    for (let i = 0; i < 32; i += 1) nextR[i] = L[i] ^ f[i];
    L = R;
    R = nextR;
  }
  const preOut = new Uint8Array(64);
  preOut.set(R, 0);
  preOut.set(L, 32);
  return bitsToBytes(permute(preOut, FP));
}

function reverseByteBits(byte) {
  let out = 0;
  for (let i = 0; i < 8; i += 1) {
    out = (out << 1) | ((byte >> i) & 1);
  }
  return out;
}

export function vncDesEncryptChallenge(password, challenge16) {
  if (!Buffer.isBuffer(challenge16) || challenge16.length !== 16) {
    throw new Error('VNC challenge must be a 16-byte Buffer');
  }
  const key = Buffer.alloc(8, 0);
  const pwBuf = Buffer.from(password ?? '', 'latin1');
  for (let i = 0; i < Math.min(8, pwBuf.length); i += 1) {
    key[i] = reverseByteBits(pwBuf[i]);
  }
  return Buffer.concat([
    desEncryptBlock(challenge16.subarray(0, 8), key),
    desEncryptBlock(challenge16.subarray(8, 16), key),
  ]);
}

export function parseVncUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'vnc:') {
    throw new Error(`Expected vnc:// URL, got ${parsed.protocol}`);
  }
  const host = parsed.hostname || '127.0.0.1';
  const port = parsed.port ? Number(parsed.port) : 5900;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid VNC port in ${rawUrl}`);
  }
  return {
    host,
    port,
    password: decodeURIComponent(parsed.password || ''),
  };
}

class SocketReader {
  constructor(socket) {
    this.socket = socket;
    this.chunks = [];
    this.buffered = 0;
    this.waiter = null;
    this.closed = false;
    this.error = null;
    socket.on('data', chunk => {
      this.chunks.push(chunk);
      this.buffered += chunk.length;
      this.flush();
    });
    socket.on('error', err => {
      this.error = err;
      this.closed = true;
      this.flush();
    });
    socket.on('close', () => {
      this.closed = true;
      this.flush();
    });
  }

  flush() {
    if (!this.waiter) return;
    if (this.buffered >= this.waiter.need) {
      const { need, resolve } = this.waiter;
      this.waiter = null;
      resolve(this.take(need));
    } else if (this.closed) {
      const { reject } = this.waiter;
      this.waiter = null;
      reject(this.error || new Error('VNC connection closed unexpectedly'));
    }
  }

  take(need) {
    const out = Buffer.allocUnsafe(need);
    let copied = 0;
    while (copied < need) {
      const head = this.chunks[0];
      const n = Math.min(head.length, need - copied);
      head.copy(out, copied, 0, n);
      copied += n;
      this.buffered -= n;
      if (n === head.length) this.chunks.shift();
      else this.chunks[0] = head.subarray(n);
    }
    return out;
  }

  readExact(need) {
    if (this.buffered >= need) return Promise.resolve(this.take(need));
    if (this.closed) return Promise.reject(this.error || new Error('VNC connection closed'));
    return new Promise((resolve, reject) => {
      this.waiter = { need, resolve, reject };
    });
  }
}

function buildFfmpegArgs({ width, height, fps, output, crf, overwrite }) {
  const isMp4 = extname(output).toLowerCase() === '.mp4';
  const args = [
    '-hide_banner', '-loglevel', 'warning', overwrite ? '-y' : '-n',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24',
    '-s', `${width}x${height}`,
    '-r', String(fps),
    '-i', 'pipe:0',
  ];
  if (isMp4) {
    args.push(
      '-vf', 'setsar=1,scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-profile:v', 'high', '-level:v', '5.1',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-crf', String(crf), '-preset', 'medium',
      '-r', String(fps), '-fps_mode', 'cfr',
      '-movflags', '+faststart',
      '-an', output,
    );
  } else {
    args.push(
      '-vf', 'setsar=1',
      '-c:v', 'libx264rgb', '-crf', '0', '-preset', 'ultrafast',
      '-r', String(fps), '-fps_mode', 'cfr',
      '-an', output,
    );
  }
  return args;
}

async function recordVnc({ url, output, fps, durationSeconds, crf, ffmpegBin, overwrite }) {
  if (!overwrite && existsSync(output)) {
    throw new Error('Output already exists; pass --overwrite (-y) or choose a new path');
  }
  const { host, port, password } = parseVncUrl(url);
  const socket = createConnection({ host, port });
  await new Promise((resolveConn, rejectConn) => {
    socket.once('connect', resolveConn);
    socket.once('error', rejectConn);
  });
  const reader = new SocketReader(socket);

  // RFB handshake
  const serverVersion = (await reader.readExact(12)).toString('ascii');
  if (!serverVersion.startsWith('RFB ')) {
    throw new Error(`Unexpected RFB greeting: ${JSON.stringify(serverVersion)}`);
  }
  socket.write('RFB 003.008\n');

  const secCount = (await reader.readExact(1))[0];
  if (secCount === 0) {
    const reasonLen = (await reader.readExact(4)).readUInt32BE(0);
    const reason = (await reader.readExact(reasonLen)).toString('utf8');
    throw new Error(`VNC server rejected connection: ${reason}`);
  }
  const secTypes = [...await reader.readExact(secCount)];
  if (secTypes.includes(1) && !password) {
    socket.write(Buffer.from([1]));
  } else if (secTypes.includes(2)) {
    socket.write(Buffer.from([2]));
    const challenge = await reader.readExact(16);
    socket.write(vncDesEncryptChallenge(password, challenge));
  } else if (secTypes.includes(1)) {
    socket.write(Buffer.from([1]));
  } else {
    throw new Error(`Unsupported VNC security types: ${secTypes.join(', ')}`);
  }

  const authResult = (await reader.readExact(4)).readUInt32BE(0);
  if (authResult !== 0) {
    throw new Error(`VNC authentication failed (code=${authResult})`);
  }

  // ClientInit (shared = 1)
  socket.write(Buffer.from([1]));

  // ServerInit
  const serverInit = await reader.readExact(24);
  let width = serverInit.readUInt16BE(0);
  let height = serverInit.readUInt16BE(2);
  const nameLen = serverInit.readUInt32BE(20);
  await reader.readExact(nameLen);

  // SetPixelFormat: 32bpp RGBX little-endian (R at byte 0, G at byte 1, B at byte 2)
  const setPixelFormat = Buffer.alloc(20, 0);
  setPixelFormat[0] = 0;
  setPixelFormat[4] = 32; // bits-per-pixel
  setPixelFormat[5] = 24; // depth
  setPixelFormat[6] = 0;  // big-endian-flag = 0
  setPixelFormat[7] = 1;  // true-color-flag = 1
  setPixelFormat.writeUInt16BE(255, 8);  // red-max
  setPixelFormat.writeUInt16BE(255, 10); // green-max
  setPixelFormat.writeUInt16BE(255, 12); // blue-max
  setPixelFormat[14] = 0;  // red-shift
  setPixelFormat[15] = 8;  // green-shift
  setPixelFormat[16] = 16; // blue-shift
  socket.write(setPixelFormat);

  // SetEncodings: Raw (0) + DesktopSize (-223)
  const setEncodings = Buffer.alloc(12, 0);
  setEncodings[0] = 2;
  setEncodings.writeUInt16BE(2, 2);
  setEncodings.writeInt32BE(0, 4);
  setEncodings.writeInt32BE(-223, 8);
  socket.write(setEncodings);

  const requestUpdate = (incremental) => {
    const req = Buffer.alloc(10);
    req[0] = 3;
    req[1] = incremental ? 1 : 0;
    req.writeUInt16BE(0, 2);
    req.writeUInt16BE(0, 4);
    req.writeUInt16BE(width, 6);
    req.writeUInt16BE(height, 8);
    socket.write(req);
  };

  let fb = Buffer.alloc(width * height * 3, 0);
  let ffmpegProc = null;
  let ffmpegDone = null;
  let pumpTimer = null;
  let stopping = false;
  let fatalError = null;
  let framesWritten = 0;
  let startedEpochMs = null;
  let startHrNs = null;
  let targetWidth = width;
  let targetHeight = height;

  const stop = (err = null) => {
    if (err && !fatalError) fatalError = err;
    if (stopping) return;
    stopping = true;
    if (pumpTimer) clearTimeout(pumpTimer);
    socket.destroy();
    if (ffmpegProc && !ffmpegProc.stdin.destroyed) {
      ffmpegProc.stdin.end();
    }
  };

  const startEncoder = () => {
    targetWidth = width;
    targetHeight = height;
    startedEpochMs = Date.now();
    startHrNs = process.hrtime.bigint();
    const args = buildFfmpegArgs({ width: targetWidth, height: targetHeight, fps, output, crf, overwrite });
    ffmpegProc = spawn(ffmpegBin, args, { stdio: ['pipe', 'ignore', 'inherit'] });
    ffmpegProc.stdin.on('error', () => {});
    ffmpegDone = new Promise((resolveDone, rejectDone) => {
      ffmpegProc.once('error', rejectDone);
      ffmpegProc.once('close', code => {
        if (code === 0) resolveDone();
        else rejectDone(new Error(`ffmpeg exited with code ${code}`));
      });
    });
    console.log(JSON.stringify({
      event: 'recording_started',
      width: targetWidth,
      height: targetHeight,
      fps,
      t0_epoch_ms: startedEpochMs,
      output,
    }));

    const frameIntervalNs = BigInt(Math.round(1e9 / fps));
    const targetFrames = durationSeconds !== null ? Math.round(durationSeconds * fps) : null;
    const pump = () => {
      if (stopping || !ffmpegProc || ffmpegProc.stdin.destroyed) return;
      const elapsedNs = process.hrtime.bigint() - startHrNs;
      if (targetFrames !== null && framesWritten >= targetFrames) {
        stop();
        return;
      }
      if (!ffmpegProc.stdin.writableNeedDrain) {
        const dueFrames = Math.max(1, Number(elapsedNs / frameIntervalNs) + 1);
        const maxBatch = Math.min(dueFrames - framesWritten, 4);
        for (let i = 0; i < maxBatch; i += 1) {
          if (targetFrames !== null && framesWritten >= targetFrames) break;
          if (ffmpegProc.stdin.writableNeedDrain) break;
          ffmpegProc.stdin.write(Buffer.from(fb));
          framesWritten += 1;
        }
      }
      if (targetFrames !== null && framesWritten >= targetFrames) {
        stop();
        return;
      }
      const nextDueNs = BigInt(framesWritten) * frameIntervalNs;
      const waitMs = Math.max(1, Number((startHrNs + nextDueNs - process.hrtime.bigint()) / 1_000_000n));
      pumpTimer = setTimeout(pump, waitMs);
    };
    pump();
  };

  process.once('SIGINT', () => stop());
  process.once('SIGTERM', () => stop());

  requestUpdate(false);

  try {
    while (!stopping) {
      const msgType = (await reader.readExact(1))[0];
      if (msgType === 0) {
        await reader.readExact(1); // padding
        const rectCount = (await reader.readExact(2)).readUInt16BE(0);
        let sawRawRect = false;
        let sawDesktopSize = false;
        for (let r = 0; r < rectCount; r += 1) {
          const hdr = await reader.readExact(12);
          const rx = hdr.readUInt16BE(0);
          const ry = hdr.readUInt16BE(2);
          const rw = hdr.readUInt16BE(4);
          const rh = hdr.readUInt16BE(6);
          const enc = hdr.readInt32BE(8);
          if (enc === -223) {
            sawDesktopSize = true;
            if (ffmpegProc && (rw !== targetWidth || rh !== targetHeight)) {
              throw new Error(
                `VNC desktop resized mid-recording from ${targetWidth}x${targetHeight} to ${rw}x${rh}; `
                + 'set a fixed VM resolution before starting tart-vnc-record.mjs.',
              );
            }
            if (rw !== width || rh !== height) {
              width = rw;
              height = rh;
              fb = Buffer.alloc(width * height * 3, 0);
            }
            continue;
          }
          if (enc !== 0) {
            throw new Error(`Unexpected RFB encoding ${enc}`);
          }
          sawRawRect = true;
          const raw = await reader.readExact(rw * rh * 4);
          for (let row = 0; row < rh; row += 1) {
            const dstY = ry + row;
            if (dstY >= height) break;
            const srcRow = row * rw * 4;
            const dstRow = (dstY * width + rx) * 3;
            const cols = Math.min(rw, width - rx);
            for (let col = 0; col < cols; col += 1) {
              const s = srcRow + col * 4;
              const d = dstRow + col * 3;
              fb[d] = raw[s];
              fb[d + 1] = raw[s + 1];
              fb[d + 2] = raw[s + 2];
            }
          }
        }
        if (!ffmpegProc && sawRawRect) {
          startEncoder();
        }
        if (!stopping) {
          requestUpdate(!sawDesktopSize);
        }
      } else if (msgType === 1) {
        await reader.readExact(1);
        const count = (await reader.readExact(4)).readUInt16BE(2);
        await reader.readExact(count * 6);
      } else if (msgType === 2) {
        // Bell: no payload
      } else if (msgType === 3) {
        await reader.readExact(3);
        const len = (await reader.readExact(4)).readUInt32BE(0);
        await reader.readExact(len);
      } else {
        throw new Error(`Unsupported RFB server message type ${msgType}`);
      }
    }
  } catch (err) {
    if (!stopping) {
      stop(err);
    }
  }

  if (ffmpegDone) {
    try {
      await ffmpegDone;
    } catch (err) {
      if (!fatalError) fatalError = err;
    }
  }
  if (fatalError) throw fatalError;
  console.log(JSON.stringify({
    event: 'recording_stopped',
    output,
    width: targetWidth,
    height: targetHeight,
    fps,
    framesWritten,
    t0_epoch_ms: startedEpochMs,
  }));
}

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
      url: { type: 'string' },
      output: { type: 'string' },
      fps: { type: 'string', default: '60' },
      duration: { type: 'string' },
      crf: { type: 'string', default: '18' },
      ffmpeg: { type: 'string' },
      overwrite: { type: 'boolean', short: 'y', default: false },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  if (!values.url || !values.output) {
    throw new Error('--url and --output are required. See --help.');
  }
  const fps = Number(values.fps);
  if (!Number.isFinite(fps) || fps < 1 || fps > 120) throw new Error('--fps must be between 1 and 120');
  const durationSeconds = values.duration !== undefined ? Number(values.duration) : null;
  if (durationSeconds !== null && (!Number.isFinite(durationSeconds) || durationSeconds <= 0)) {
    throw new Error('--duration must be a positive number');
  }
  const crf = Number(values.crf);
  if (!Number.isFinite(crf) || crf < 0 || crf > 51) throw new Error('--crf must be between 0 and 51');
  const isMp4 = extname(values.output).toLowerCase() === '.mp4';
  const { ffmpeg: ffmpegBin } = resolveFfmpeg({
    ffmpeg: values.ffmpeg,
    requiredFilters: [],
    requiredEncoders: [isMp4 ? 'libx264' : 'libx264rgb'],
  });
  await recordVnc({
    url: values.url,
    output: resolve(values.output),
    fps,
    durationSeconds,
    crf,
    ffmpegBin,
    overwrite: values.overwrite,
  });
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
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
