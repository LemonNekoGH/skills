import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  desEncryptBlock,
  parseVncUrl,
  vncDesEncryptChallenge,
} from '../.apm/skills/screen-recording/scripts/tart-vnc-record.mjs';

const recorder = fileURLToPath(new URL('../.apm/skills/screen-recording/scripts/tart-vnc-record.mjs', import.meta.url));
const verifyScript = fileURLToPath(new URL('../.apm/skills/screen-recording/scripts/verify.mjs', import.meta.url));
let directory;

before(() => {
  directory = mkdtempSync(join(tmpdir(), 'screen-recording-vnc-test-'));
});

after(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

test('desEncryptBlock matches FIPS 46-3 known-answer vector', () => {
  const key = Buffer.from('133457799bbcdff1', 'hex');
  const pt = Buffer.from('0123456789abcdef', 'hex');
  const ct = desEncryptBlock(pt, key);
  assert.equal(ct.toString('hex'), '85e813540f0ab405');
});

test('vncDesEncryptChallenge encrypts 16-byte challenge with bit-reversed password key', () => {
  const challenge = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const resp = vncDesEncryptChallenge('secret', challenge);
  assert.equal(resp.length, 16);
  // Deterministic and distinct for the two 8-byte blocks
  assert.notEqual(resp.subarray(0, 8).toString('hex'), resp.subarray(8, 16).toString('hex'));
  assert.deepEqual(resp, vncDesEncryptChallenge('secret', challenge));
});

test('parseVncUrl parses host, port, and password safely', () => {
  assert.deepEqual(parseVncUrl('vnc://:avocado-pass@127.0.0.1:63269'), {
    host: '127.0.0.1',
    port: 63269,
    password: 'avocado-pass',
  });
  assert.deepEqual(parseVncUrl('vnc://127.0.0.1'), {
    host: '127.0.0.1',
    port: 5900,
    password: '',
  });
});

test('tart-vnc-record.mjs authenticates against RFB 3.8 server and produces verified 60fps MP4', async () => {
  const password = 'testpass';
  const challenge = Buffer.from('0102030405060708090a0b0c0d0e0f10', 'hex');
  const expectedResp = vncDesEncryptChallenge(password, challenge);
  const width = 64;
  const height = 48;

  // Build a non-solid colorful RGBX frame (dark top half, light bottom half)
  const frameRgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const off = (y * width + x) * 4;
      frameRgba[off] = y < 24 ? 30 : 220;
      frameRgba[off + 1] = x * 3;
      frameRgba[off + 2] = y < 24 ? 120 : 80;
      frameRgba[off + 3] = 0;
    }
  }

  let authMatched = false;
  let sawDesktopSizeEncoding = false;

  const server = createServer(socket => {
    socket.on('error', () => {});
    let stage = 'version';
    let buf = Buffer.alloc(0);
    socket.write('RFB 003.008\n');

    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (true) {
        if (stage === 'version') {
          if (buf.length < 12) return;
          buf = buf.subarray(12);
          // Offer VNC Auth (2)
          socket.write(Buffer.from([1, 2]));
          stage = 'secChoice';
        } else if (stage === 'secChoice') {
          if (buf.length < 1) return;
          assert.equal(buf[0], 2);
          buf = buf.subarray(1);
          socket.write(challenge);
          stage = 'authResp';
        } else if (stage === 'authResp') {
          if (buf.length < 16) return;
          const resp = buf.subarray(0, 16);
          buf = buf.subarray(16);
          authMatched = resp.equals(expectedResp);
          socket.write(Buffer.from([0, 0, 0, authMatched ? 0 : 1]));
          stage = 'clientInit';
        } else if (stage === 'clientInit') {
          if (buf.length < 1) return;
          buf = buf.subarray(1);
          const init = Buffer.alloc(24 + 4, 0);
          init.writeUInt16BE(width, 0);
          init.writeUInt16BE(height, 2);
          init.writeUInt32BE(4, 20);
          init.write('mock', 24, 'ascii');
          socket.write(init);
          stage = 'messages';
        } else if (stage === 'messages') {
          if (buf.length < 1) return;
          const type = buf[0];
          if (type === 0) {
            if (buf.length < 20) return;
            buf = buf.subarray(20);
          } else if (type === 2) {
            if (buf.length < 4) return;
            const count = buf.readUInt16BE(2);
            if (buf.length < 4 + count * 4) return;
            for (let i = 0; i < count; i += 1) {
              if (buf.readInt32BE(4 + i * 4) === -223) sawDesktopSizeEncoding = true;
            }
            buf = buf.subarray(4 + count * 4);
          } else if (type === 3) {
            if (buf.length < 10) return;
            buf = buf.subarray(10);
            const hdr = Buffer.alloc(16, 0);
            hdr[0] = 0; // FramebufferUpdate
            hdr.writeUInt16BE(1, 2); // 1 rect
            hdr.writeUInt16BE(0, 4);
            hdr.writeUInt16BE(0, 6);
            hdr.writeUInt16BE(width, 8);
            hdr.writeUInt16BE(height, 10);
            hdr.writeInt32BE(0, 12); // Raw encoding
            socket.write(Buffer.concat([hdr, frameRgba]));
          } else {
            return;
          }
        }
      }
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const outMp4 = join(directory, 'tart-mock.mp4');

  try {
    const stdout = await new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [
        recorder,
        '--url', `vnc://:${password}@127.0.0.1:${port}`,
        '--output', outMp4,
        '--fps', '60',
        '--duration', '0.25',
        '--overwrite',
      ], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      proc.stdout.on('data', d => { out += d; });
      proc.stderr.on('data', d => { err += d; });
      proc.on('error', reject);
      proc.on('close', code => {
        if (code === 0) resolve(out);
        else reject(new Error(`tart-vnc-record exited ${code}: ${err}`));
      });
    });

    assert.equal(authMatched, true);
    assert.equal(sawDesktopSizeEncoding, true);
    assert.equal(existsSync(outMp4), true);
    const lines = stdout.trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines[0].event, 'recording_started');
    assert.equal(lines[0].width, width);
    assert.equal(lines[0].height, height);
    assert.equal(lines.at(-1).event, 'recording_stopped');
    assert.ok(lines.at(-1).framesWritten >= 15);

    const verifyJson = await new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [verifyScript, outMp4, '--cadence', '--expected-fps', '60'], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      let err = '';
      proc.stdout.on('data', d => { out += d; });
      proc.stderr.on('data', d => { err += d; });
      proc.on('error', reject);
      proc.on('close', code => (code === 0 ? resolve(out) : reject(new Error(err))));
    });
    const report = JSON.parse(verifyJson);
    assert.equal(report.decode.ok, true);
    assert.equal(report.stream.sample_aspect_ratio, '1:1');
    assert.deepEqual(report.warnings, []);
  } finally {
    server.close();
  }
});

test('tart-vnc-record.mjs handles initial DesktopSize (-223) before first Raw frame without black frames', async () => {
  const initW = 64;
  const initH = 48;
  const resizedW = 96;
  const resizedH = 64;

  const frameRgba = Buffer.alloc(resizedW * resizedH * 4);
  for (let y = 0; y < resizedH; y += 1) {
    for (let x = 0; x < resizedW; x += 1) {
      const off = (y * resizedW + x) * 4;
      frameRgba[off] = 40;
      frameRgba[off + 1] = y < 32 ? 200 : 80;
      frameRgba[off + 2] = 160;
      frameRgba[off + 3] = 0;
    }
  }

  let updateReqCount = 0;
  const server = createServer(socket => {
    socket.on('error', () => {});
    let stage = 'version';
    let buf = Buffer.alloc(0);
    socket.write('RFB 003.008\n');

    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (true) {
        if (stage === 'version') {
          if (buf.length < 12) return;
          buf = buf.subarray(12);
          socket.write(Buffer.from([1, 1])); // SecurityType None
          stage = 'secChoice';
        } else if (stage === 'secChoice') {
          if (buf.length < 1) return;
          buf = buf.subarray(1);
          socket.write(Buffer.from([0, 0, 0, 0]));
          stage = 'clientInit';
        } else if (stage === 'clientInit') {
          if (buf.length < 1) return;
          buf = buf.subarray(1);
          const init = Buffer.alloc(24 + 4, 0);
          init.writeUInt16BE(initW, 0);
          init.writeUInt16BE(initH, 2);
          init.writeUInt32BE(4, 20);
          init.write('mock', 24, 'ascii');
          socket.write(init);
          stage = 'messages';
        } else if (stage === 'messages') {
          if (buf.length < 1) return;
          const type = buf[0];
          if (type === 0) {
            if (buf.length < 20) return;
            buf = buf.subarray(20);
          } else if (type === 2) {
            if (buf.length < 4) return;
            const count = buf.readUInt16BE(2);
            if (buf.length < 4 + count * 4) return;
            buf = buf.subarray(4 + count * 4);
          } else if (type === 3) {
            if (buf.length < 10) return;
            const incremental = buf[1];
            buf = buf.subarray(10);
            updateReqCount += 1;
            if (updateReqCount === 1) {
              // First update sends ONLY DesktopSize (-223) pseudo-rect (common in Tart/AVF).
              const hdr = Buffer.alloc(16, 0);
              hdr[0] = 0;
              hdr.writeUInt16BE(1, 2);
              hdr.writeUInt16BE(0, 4);
              hdr.writeUInt16BE(0, 6);
              hdr.writeUInt16BE(resizedW, 8);
              hdr.writeUInt16BE(resizedH, 10);
              hdr.writeInt32BE(-223, 12);
              socket.write(hdr);
            } else {
              assert.equal(incremental, 0, 'Client should request non-incremental full frame after DesktopSize');
              const hdr = Buffer.alloc(16, 0);
              hdr[0] = 0;
              hdr.writeUInt16BE(1, 2);
              hdr.writeUInt16BE(0, 4);
              hdr.writeUInt16BE(0, 6);
              hdr.writeUInt16BE(resizedW, 8);
              hdr.writeUInt16BE(resizedH, 10);
              hdr.writeInt32BE(0, 12);
              socket.write(Buffer.concat([hdr, frameRgba]));
              // Only send one raw frame and hold open so pump drains duration cleanly
              stage = 'idle';
            }
          } else {
            return;
          }
        } else {
          return;
        }
      }
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const outMp4 = join(directory, 'tart-initial-resize.mp4');

  try {
    const stdout = await new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [
        recorder,
        '--url', `vnc://127.0.0.1:${port}`,
        '--output', outMp4,
        '--fps', '60',
        '--duration', '0.2',
        '--overwrite',
      ], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      proc.stdout.on('data', d => { out += d; });
      proc.stderr.on('data', d => { err += d; });
      proc.on('error', reject);
      proc.on('close', code => (code === 0 ? resolve(out) : reject(new Error(`exited ${code}: ${err}`))));
    });

    const lines = stdout.trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines[0].event, 'recording_started');
    assert.equal(lines[0].width, resizedW);
    assert.equal(lines[0].height, resizedH);
  } finally {
    server.close();
  }
});

test('tart-vnc-record.mjs fails cleanly instead of hanging on mid-recording DesktopSize resize', async () => {
  const width = 64;
  const height = 48;
  const frameRgba = Buffer.alloc(width * height * 4, 100);
  let updates = 0;

  const server = createServer(socket => {
    socket.on('error', () => {});
    let stage = 'version';
    let buf = Buffer.alloc(0);
    socket.write('RFB 003.008\n');

    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (true) {
        if (stage === 'version') {
          if (buf.length < 12) return;
          buf = buf.subarray(12);
          socket.write(Buffer.from([1, 1]));
          stage = 'secChoice';
        } else if (stage === 'secChoice') {
          if (buf.length < 1) return;
          buf = buf.subarray(1);
          socket.write(Buffer.from([0, 0, 0, 0]));
          stage = 'clientInit';
        } else if (stage === 'clientInit') {
          if (buf.length < 1) return;
          buf = buf.subarray(1);
          const init = Buffer.alloc(24 + 4, 0);
          init.writeUInt16BE(width, 0);
          init.writeUInt16BE(height, 2);
          init.writeUInt32BE(4, 20);
          init.write('mock', 24, 'ascii');
          socket.write(init);
          stage = 'messages';
        } else if (stage === 'messages') {
          if (buf.length < 1) return;
          const type = buf[0];
          if (type === 0) {
            if (buf.length < 20) return;
            buf = buf.subarray(20);
          } else if (type === 2) {
            if (buf.length < 4) return;
            const count = buf.readUInt16BE(2);
            if (buf.length < 4 + count * 4) return;
            buf = buf.subarray(4 + count * 4);
          } else if (type === 3) {
            if (buf.length < 10) return;
            buf = buf.subarray(10);
            updates += 1;
            const hdr = Buffer.alloc(16, 0);
            hdr[0] = 0;
            hdr.writeUInt16BE(1, 2);
            hdr.writeUInt16BE(0, 4);
            hdr.writeUInt16BE(0, 6);
            if (updates === 1) {
              hdr.writeUInt16BE(width, 8);
              hdr.writeUInt16BE(height, 10);
              hdr.writeInt32BE(0, 12);
              socket.write(Buffer.concat([hdr, frameRgba]));
            } else {
              // Mid-recording resize to 80x60
              hdr.writeUInt16BE(80, 8);
              hdr.writeUInt16BE(60, 10);
              hdr.writeInt32BE(-223, 12);
              socket.write(hdr);
              stage = 'idle';
            }
          } else {
            return;
          }
        } else {
          return;
        }
      }
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const outMp4 = join(directory, 'tart-mid-resize.mp4');

  try {
    const res = await new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [
        recorder,
        '--url', `vnc://127.0.0.1:${port}`,
        '--output', outMp4,
        '--fps', '60',
        '--duration', '5',
        '--overwrite',
      ], { stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      proc.stderr.on('data', d => { err += d; });
      proc.on('error', reject);
      proc.on('close', code => resolve({ code, err }));
    });
    assert.notEqual(res.code, 0);
    assert.match(res.err, /resized mid-recording from 64x48 to 80x60/i);
  } finally {
    server.close();
  }
});
