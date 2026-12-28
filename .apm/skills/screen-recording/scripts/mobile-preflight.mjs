#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const help = `Inspect booted iOS Simulators, connected Android devices/emulators,
HarmonyOS/OpenHarmony (hdc) targets, display metrics, unlock state
(RUNNING_LOCKED / PIN lock), active adb reverse tunnels, and stale recorder
locks in one call before starting a mobile capture.

Usage:
  node mobile-preflight.mjs [--android-serial SERIAL] [--ios-udid UDID] [--ohos-target TARGET]

Outputs a single JSON report. Read-only: never modifies device state or
bypasses lock screens.
`;

function tryRun(command, args) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error) {
    return { ok: false, stdout: '', stderr: result.error.message };
  }
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? '',
    stderr: (result.stderr ?? '').trim(),
  };
}

export function parseAndroidDevices(output) {
  const devices = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('List of devices') || line.startsWith('*')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const [serial, state, ...rest] = parts;
    const attrs = {};
    for (const token of rest) {
      const idx = token.indexOf(':');
      if (idx > 0) attrs[token.slice(0, idx)] = token.slice(idx + 1);
    }
    devices.push({ serial, state, ...attrs });
  }
  return devices;
}

export function parseAdbReverse(output) {
  const rules = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      rules.push({ remote: parts[1], local: parts[2] });
    }
  }
  return rules;
}

export function parseAndroidDisplayMetrics(sizeOutput, densityOutput) {
  const sizeMatches = [...sizeOutput.matchAll(/(Override|Physical) size:\s*(\d+)x(\d+)/gi)];
  const overrideSize = sizeMatches.find(m => m[1].toLowerCase() === 'override');
  const physicalSize = sizeMatches.find(m => m[1].toLowerCase() === 'physical');
  const activeSize = overrideSize ?? physicalSize;
  const densityMatches = [...densityOutput.matchAll(/(Override|Physical) density:\s*(\d+)/gi)];
  const overrideDensity = densityMatches.find(m => m[1].toLowerCase() === 'override');
  const physicalDensity = densityMatches.find(m => m[1].toLowerCase() === 'physical');
  const density = overrideDensity
    ? Number(overrideDensity[2])
    : physicalDensity
      ? Number(physicalDensity[2])
      : null;
  return {
    width: activeSize ? Number(activeSize[2]) : null,
    height: activeSize ? Number(activeSize[3]) : null,
    density,
    logicalScale: density ? Math.round((density / 160) * 1000) / 1000 : null,
  };
}

export function parseAndroidUserState(dumpsysUserOutput, dumpsysLockSettingsOutput = '') {
  const stateMatch = /State:\s*(RUNNING_UNLOCKED|RUNNING_LOCKED|BOOTING|STOPPING|SHUTDOWN)/i.exec(dumpsysUserOutput);
  const credMatch = /CredentialType:\s*(\S+)/i.exec(dumpsysLockSettingsOutput);
  const userState = stateMatch ? stateMatch[1].toUpperCase() : 'UNKNOWN';
  const credentialType = credMatch ? credMatch[1] : null;
  const locked = userState === 'RUNNING_LOCKED';
  return {
    userState,
    locked,
    credentialType,
    recommendation: locked
      ? 'Device user 0 is RUNNING_LOCKED (do not bypass a user PIN/password; use a clean unlocked test AVD instead).'
      : null,
  };
}

export function parseBootedIosSimulators(simctlJsonOutput) {
  let parsed;
  try {
    parsed = JSON.parse(simctlJsonOutput);
  } catch {
    return [];
  }
  const booted = [];
  for (const [runtime, devices] of Object.entries(parsed.devices ?? {})) {
    if (!Array.isArray(devices)) continue;
    for (const dev of devices) {
      if (dev.state === 'Booted') {
        booted.push({
          udid: dev.udid,
          name: dev.name,
          runtime: runtime.replace(/^com\.apple\.CoreSimulator\.SimRuntime\./, ''),
          state: dev.state,
        });
      }
    }
  }
  return booted;
}

export function parseOhosTargets(output) {
  const targets = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === '[Empty]' || /^fail/i.test(line)) continue;
    const parts = line.split(/\s+/);
    const id = parts[0];
    const transport = id.includes(':') ? 'tcp-emulator' : 'usb';
    targets.push({ target: id, transport, raw: line });
  }
  return targets;
}

function findHdcBinary() {
  const explicit = (process.env.HDC_BIN ?? '').trim();
  if (explicit && existsSync(explicit)) return explicit;
  const check = tryRun('hdc', ['-v']);
  if (check.ok) return 'hdc';
  const home = homedir();
  const roots = [
    join(home, 'ohos-sdk'),
    join(home, 'Library', 'OpenHarmony', 'Sdk'),
    join(home, 'Library', 'Huawei', 'Sdk'),
    '/Applications/DevEco-Studio.app/Contents/sdk',
  ];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const direct = join(root, 'toolchains', 'hdc');
    if (existsSync(direct)) return direct;
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        for (const sub of [
          join(root, entry.name, 'toolchains', 'hdc'),
          join(root, entry.name, 'openharmony', 'toolchains', 'hdc'),
          join(root, entry.name, 'hms', 'toolchains', 'hdc'),
        ]) {
          if (existsSync(sub)) return sub;
        }
      }
    } catch {
      // Ignore unreadable directories.
    }
  }
  return null;
}

function inspectAndroid(filterSerial) {
  const listRes = tryRun('adb', ['devices', '-l']);
  if (!listRes.ok) {
    return { available: false, error: listRes.stderr || 'adb unavailable', devices: [] };
  }
  const rawDevices = parseAndroidDevices(listRes.stdout)
    .filter(d => !filterSerial || d.serial === filterSerial);

  const devices = rawDevices.map(dev => {
    if (dev.state !== 'device') {
      return { ...dev, ready: false };
    }
    const sizeRes = tryRun('adb', ['-s', dev.serial, 'shell', 'wm', 'size']);
    const densityRes = tryRun('adb', ['-s', dev.serial, 'shell', 'wm', 'density']);
    const userRes = tryRun('adb', ['-s', dev.serial, 'shell', 'dumpsys', 'user']);
    const lockRes = tryRun('adb', ['-s', dev.serial, 'shell', 'dumpsys', 'lock_settings']);
    const bootRes = tryRun('adb', ['-s', dev.serial, 'shell', 'getprop', 'sys.boot_completed']);
    const reverseRes = tryRun('adb', ['-s', dev.serial, 'reverse', '--list']);
    const display = parseAndroidDisplayMetrics(sizeRes.stdout, densityRes.stdout);
    const lock = parseAndroidUserState(userRes.stdout, lockRes.stdout);
    const reverseTunnels = reverseRes.ok ? parseAdbReverse(reverseRes.stdout) : [];
    const bootCompleted = bootRes.stdout.trim() === '1';
    return {
      ...dev,
      bootCompleted,
      ready: bootCompleted && !lock.locked,
      display,
      lock,
      reverseTunnels,
      scrcpyNote: reverseTunnels.length > 0
        ? 'Active adb reverse tunnels detected; pass --force-adb-forward to scrcpy to avoid tunnel collisions.'
        : null,
    };
  });

  const avdRes = tryRun('emulator', ['-list-avds']);
  const avds = avdRes.ok
    ? avdRes.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    : [];

  return { available: true, avds, devices };
}

function inspectIos(filterUdid) {
  if (process.platform !== 'darwin') {
    return { available: false, devices: [] };
  }
  const simRes = tryRun('xcrun', ['simctl', 'list', 'devices', 'booted', '-j']);
  if (!simRes.ok) {
    return { available: false, error: simRes.stderr || 'xcrun simctl unavailable', devices: [] };
  }
  const devices = parseBootedIosSimulators(simRes.stdout)
    .filter(d => !filterUdid || d.udid === filterUdid);
  return { available: true, devices };
}

function inspectOhos(filterTarget) {
  const hdcBin = findHdcBinary();
  if (!hdcBin) {
    return { available: false, hdc: null, targets: [] };
  }
  const res = tryRun(hdcBin, ['list', 'targets']);
  if (!res.ok) {
    return { available: false, hdc: hdcBin, error: res.stderr || 'hdc list targets failed', targets: [] };
  }
  const targets = parseOhosTargets(res.stdout)
    .filter(t => !filterTarget || t.target === filterTarget);
  return { available: true, hdc: hdcBin, targets };
}

function inspectStaleRecorders() {
  if (process.platform === 'win32') return [];
  const ps = tryRun('ps', ['-axo', 'pid=,command=']);
  if (!ps.ok) return [];
  const matches = [];
  for (const line of ps.stdout.split(/\r?\n/)) {
    if (/(simctl\s+io\s+.*\brecordVideo\b|\bscrcpy\b.*--record|tart-vnc-record\.mjs)/.test(line)) {
      matches.push(line.trim());
    }
  }
  return matches;
}

function main() {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
      'android-serial': { type: 'string' },
      'ios-udid': { type: 'string' },
      'ohos-target': { type: 'string' },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }

  const report = {
    platform: process.platform,
    ios: inspectIos(values['ios-udid']),
    android: inspectAndroid(values['android-serial']),
    ohos: inspectOhos(values['ohos-target']),
    activeRecorders: inspectStaleRecorders(),
  };
  console.log(JSON.stringify(report, null, 2));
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
