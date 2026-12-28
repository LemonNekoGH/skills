import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseAdbReverse,
  parseAndroidDevices,
  parseAndroidDisplayMetrics,
  parseAndroidUserState,
  parseBootedIosSimulators,
  parseOhosTargets,
} from '../.apm/skills/screen-recording/scripts/mobile-preflight.mjs';

test('parseAndroidDevices extracts serial, state, and metadata attributes', () => {
  const output = [
    'List of devices attached',
    'emulator-5554          device product:sdk_gphone64_arm64 model:sdk_gphone64_arm64 device:emu64a transport_id:1',
    'R5CX1234567            unauthorized transport_id:2',
    '',
  ].join('\n');
  assert.deepEqual(parseAndroidDevices(output), [
    {
      serial: 'emulator-5554',
      state: 'device',
      product: 'sdk_gphone64_arm64',
      model: 'sdk_gphone64_arm64',
      device: 'emu64a',
      transport_id: '1',
    },
    {
      serial: 'R5CX1234567',
      state: 'unauthorized',
      transport_id: '2',
    },
  ]);
});

test('parseAndroidDisplayMetrics prefers override density and computes logicalScale', () => {
  assert.deepEqual(
    parseAndroidDisplayMetrics('Physical size: 1080x2400\n', 'Physical density: 420\n'),
    { width: 1080, height: 2400, density: 420, logicalScale: 2.625 },
  );
  assert.deepEqual(
    parseAndroidDisplayMetrics('Physical size: 1080x2400\nOverride size: 720x1600\n', 'Physical density: 420\nOverride density: 320\n'),
    { width: 720, height: 1600, density: 320, logicalScale: 2 },
  );
});

test('parseAndroidUserState flags RUNNING_LOCKED PIN devices clearly', () => {
  const locked = parseAndroidUserState(
    'Users:\n  UserInfo{0:null:4c13} serialNo=0\n    State: RUNNING_LOCKED\n',
    '  User 0\n    CredentialType: PIN\n',
  );
  assert.equal(locked.userState, 'RUNNING_LOCKED');
  assert.equal(locked.locked, true);
  assert.equal(locked.credentialType, 'PIN');
  assert.match(locked.recommendation, /RUNNING_LOCKED/);

  const unlocked = parseAndroidUserState('    State: RUNNING_UNLOCKED\n', '');
  assert.equal(unlocked.userState, 'RUNNING_UNLOCKED');
  assert.equal(unlocked.locked, false);
  assert.equal(unlocked.recommendation, null);
});

test('parseBootedIosSimulators extracts booted devices with trimmed runtime names', () => {
  const json = JSON.stringify({
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-26-1': [
        { udid: 'AAA-111', name: 'iPhone 17', state: 'Booted' },
        { udid: 'BBB-222', name: 'iPhone Air', state: 'Shutdown' },
      ],
    },
  });
  assert.deepEqual(parseBootedIosSimulators(json), [
    { udid: 'AAA-111', name: 'iPhone 17', runtime: 'iOS-26-1', state: 'Booted' },
  ]);
});

test('parseAdbReverse parses active reverse tunnel rules', () => {
  const out = 'UsbFfs tcp:8443 tcp:18443\nhost-1 tcp:5175 tcp:5175\n';
  assert.deepEqual(parseAdbReverse(out), [
    { remote: 'tcp:8443', local: 'tcp:18443' },
    { remote: 'tcp:5175', local: 'tcp:5175' },
  ]);
});

test('parseOhosTargets distinguishes USB and TCP emulator hdc targets and ignores [Empty]', () => {
  assert.deepEqual(parseOhosTargets('[Empty]\n'), []);
  assert.deepEqual(parseOhosTargets('127.0.0.1:5555\n29Q0223906021061\n'), [
    { target: '127.0.0.1:5555', transport: 'tcp-emulator', raw: '127.0.0.1:5555' },
    { target: '29Q0223906021061', transport: 'usb', raw: '29Q0223906021061' },
  ]);
});
