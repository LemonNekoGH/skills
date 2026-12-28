#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const help = `Recording presentation for agent-browser (Node.js, no dependencies).

Usage:
  present.mjs init --out FILE [--cursor PNG] [--size 32]
                  [--hotspot-x 0] [--hotspot-y 0] [--label-position top|bottom]
  present.mjs inject --session NAME [--cursor PNG] [--size 32]
                  [--hotspot-x 0] [--hotspot-y 0] [--label-position top|bottom]
  present.mjs hide --session NAME
  present.mjs show --session NAME
  present.mjs mark --text "1/3 · Open settings"
  present.mjs step --session NAME --text "Current action"
                  [--index 1 --total 5] [--hold-ms 1000] [--label-position top|bottom]
  present.mjs speed --session NAME (--factor 4 | --clear)
  present.mjs move  --session NAME (--selector "@e3" | --x N --y N) [--no-scroll]
  present.mjs click --session NAME (--selector "@e3" | --x N --y N) [--no-scroll]
  present.mjs hover --session NAME (--selector "button" | --x N --y N) [--no-scroll]
  present.mjs press --session NAME (--selector "@e3" | --x N --y N)
                  [--hold-ms 1000] [--no-scroll]
  present.mjs drag  --session NAME (--from-selector S | --from-x N --from-y N)
                  (--to-selector S | --to-x N --to-y N) [--no-scroll]
  present.mjs type  --session NAME (--selector "@e3" | --x N --y N)
                  --text "value" [--delay-ms 150] [--clear] [--no-scroll]
  present.mjs scroll --session NAME [--selector "@e3"] [--x N --y N] [--keep-pointer]
                  [--delta-x=N] [--delta-y=N] [--duration-ms 700]

init writes a script for agent-browser --init-script FILE on a fresh session.
inject installs the same overlay directly into an already-connected session
(such as agent-browser connect <cdp-port> for Electron or headed Chrome).
hide / show toggle the overlay and cursor-hiding stylesheet so clean static
screenshots can be taken in the same browser session.

Selector targets skip scrollintoview automatically when already fully visible
in the viewport (or when --no-scroll is passed), preserving framing from
present.mjs scroll. scroll --selector also accepts --x/--y or --keep-pointer so
container-animated scrolling does not park the cursor on top of a revealed row.
`;

function numberOption(value, name, minimum, maximum) {
  const number = Number(value);
  if (value === undefined || String(value).trim() === ''
      || !Number.isFinite(number) || number < minimum || number > maximum) {
    throw new Error(`${name} must be between ${minimum} and ${maximum}`);
  }
  return number;
}

function browser(session, args, input) {
  const response = spawnSync('agent-browser', ['--session', session, '--json', ...args], {
    input,
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 8 * 1024 * 1024,
    shell: false,
  });
  if (response.error) {
    if (response.error.code === 'ETIMEDOUT') {
      throw new Error(
        `agent-browser timed out after 30s (session="${session}", cmd="${args.slice(0, 2).join(' ')}"). `
        + 'Check for a hung or orphaned agent-browser daemon process and close/restart the session.',
      );
    }
    throw response.error;
  }
  if (response.status !== 0) {
    throw new Error(response.stderr.trim() || response.stdout.trim() || 'agent-browser failed');
  }
  const result = JSON.parse(response.stdout);
  if (!result.success) throw new Error(result.error || 'agent-browser failed');
  return result.data;
}

function evaluate(session, expression) {
  return browser(session, ['eval', '--stdin'], expression).result;
}

function overlayState(session) {
  return evaluate(session, `(() => {
    if (!window.__recordingPresentation) throw new Error('Recording overlay missing; launch with --init-script or run present.mjs inject --session NAME.');
    return { ...window.__recordingPresentation.position(), width: innerWidth, height: innerHeight };
  })()`);
}

function validBox(box) {
  if (!box || !['x', 'y', 'width', 'height'].every(key => Number.isFinite(box[key]))
      || box.width <= 0 || box.height <= 0) {
    throw new Error('The target has no visible bounding box; inspect the page again.');
  }
  return box;
}

function isBoxInViewport(box, state) {
  return box.x >= 0 && box.y >= 0
    && box.x + box.width <= state.width
    && box.y + box.height <= state.height;
}

function selectorTarget(session, selector, { scrollIntoView = true, viewportState = null } = {}) {
  let box = null;
  if (scrollIntoView) {
    let alreadyVisible = false;
    if (viewportState) {
      try {
        const probeBox = browser(session, ['get', 'box', selector]);
        if (probeBox && probeBox.width > 0 && probeBox.height > 0 && isBoxInViewport(probeBox, viewportState)) {
          box = probeBox;
          alreadyVisible = true;
        }
      } catch {
        // Fall through to scrollintoview.
      }
    }
    if (!alreadyVisible) {
      browser(session, ['scrollintoview', selector]);
    }
  }
  if (!box) {
    box = validBox(browser(session, ['get', 'box', selector]));
  }
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), box };
}

function recheckSelector(session, selector, target) {
  const after = validBox(browser(session, ['get', 'box', selector]));
  const { x, y, box } = target;
  const moved = ['x', 'y', 'width', 'height'].some(key => Math.abs(box[key] - after[key]) > 1);
  if (moved || x < after.x || y < after.y || x >= after.x + after.width || y >= after.y + after.height) {
    throw new Error('The target moved during the approach. Inspect the page and retry with a fresh selector.');
  }
  if (!browser(session, ['is', 'enabled', selector]).enabled) {
    throw new Error('The target is disabled; no click was sent.');
  }
}

/**
 * Rejects a press point whose topmost element is outside the target box. Page scripts
 * cannot resolve snapshot refs, so the target is matched by its box: a cover with exactly
 * the target's box is not detected.
 */
function checkUnobstructed(session, x, y, box) {
  const result = evaluate(session, `(() => {
    const box = ${JSON.stringify(box)};
    const top = document.elementFromPoint(${x}, ${y});
    for (let element = top; element; element = element.parentElement) {
      const rect = element.getBoundingClientRect();
      if (['x', 'y', 'width', 'height'].every(key => Math.abs(rect[key] - box[key]) <= 1)) return { covered: false };
    }
    return {
      covered: true,
      top: top ? { tag: top.tagName.toLowerCase(), id: top.id || null, cls: String(top.className || '').slice(0, 80) } : null,
    };
  })()`);
  if (result?.covered) {
    const detail = result.top ? ` (obstructed by <${result.top.tag}${result.top.id ? `#${result.top.id}` : ''}>)` : '';
    throw new Error(`Another element covers the target${detail}; no press was sent.`);
  }
}

/** Sends one character as a real keystroke; non-ASCII text has no key, so it is inserted. */
function typeCharacter(session, character) {
  if (character === '\n') return browser(session, ['press', 'Enter']);
  if (character === '\t') return browser(session, ['press', 'Tab']);
  if (/^[\x20-\x7e]$/.test(character)) return browser(session, ['press', character]);
  return browser(session, ['keyboard', 'inserttext', character]);
}

function approach(session, state, x, y) {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) {
    throw new Error(`The target (${x}, ${y}) is outside the ${state.width}x${state.height} viewport.`);
  }
  const distance = Math.hypot(x - state.x, y - state.y);
  const duration = Math.round(Math.min(1200, Math.max(240, 120 + 25 * Math.sqrt(distance))));
  const steps = Math.min(240, Math.ceil(duration * 60 / 1000));
  browser(session, ['mouse', 'move', String(x), String(y), '--human',
    '--duration', String(duration), '--steps', String(steps)]);
  return { distance: Math.round(distance), duration, steps };
}

async function buildOverlayScript(values) {
  const size = numberOption(values.size, '--size', 1, 512);
  const hotspotX = numberOption(values['hotspot-x'], '--hotspot-x', 0, 512);
  const hotspotY = numberOption(values['hotspot-y'], '--hotspot-y', 0, 512);
  const labelPosition = values['label-position'] ?? 'top';
  if (!['top', 'bottom'].includes(labelPosition)) {
    throw new Error('--label-position must be top or bottom');
  }
  const png = await readFile(values.cursor || new URL('../assets/cursor.png', import.meta.url));
  if (png.length < 24 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('--cursor must be a PNG image');
  }
  const height = size * png.readUInt32BE(20) / png.readUInt32BE(16);
  if (hotspotX > size || hotspotY > height) throw new Error('The hotspot must lie inside the displayed cursor.');
  const template = await readFile(new URL('../assets/overlay.js', import.meta.url), 'utf8');
  const config = {
    cursor: `data:image/png;base64,${png.toString('base64')}`,
    size,
    hotspotX,
    hotspotY,
    labelPosition,
  };
  return template.replace('__PRESENTATION_CONFIG__', JSON.stringify(config));
}

// Runs entirely in the page: no process or CDP roundtrip between frames.
function animateContainerScroll(selector, box, deltaX, deltaY, duration) {
  let element;
  if (/^@?e\d+$/.test(selector)) {
    for (let candidate = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      candidate; candidate = candidate.parentElement) {
      const rect = candidate.getBoundingClientRect();
      if (['x', 'y', 'width', 'height'].every(key => Math.abs(rect[key] - box[key]) <= 1)
        && (candidate.scrollHeight > candidate.clientHeight || candidate.scrollWidth > candidate.clientWidth)) {
        if (element) throw new Error('Scroll target is ambiguous; use a CSS selector for the intended container.');
        element = candidate;
      }
    }
  } else {
    element = document.querySelector(selector);
  }
  if (!element) throw new Error('Scroll container missing; inspect the page and use a fresh selector.');
  const startX = element.scrollLeft;
  const startY = element.scrollTop;
  const start = performance.now();
  let steps = 0;
  let events = 0;
  return new Promise((resolve, reject) => {
    let frame;
    const timeout = setTimeout(() => {
      cancelAnimationFrame(frame);
      reject(new Error('Scroll animation stalled; keep the target tab visible.'));
    }, duration + 5000);
    function tick(now) {
      if (!element.isConnected) {
        clearTimeout(timeout);
        reject(new Error('Scroll container was removed during the animation.'));
        return;
      }
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      const beforeX = element.scrollLeft;
      const beforeY = element.scrollTop;
      element.scrollTo({ left: startX + deltaX * eased, top: startY + deltaY * eased, behavior: 'instant' });
      steps++;
      if (element.scrollLeft !== beforeX || element.scrollTop !== beforeY) events++;
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        clearTimeout(timeout);
        resolve({ duration: Math.round(performance.now() - start), steps, events,
          deltaX: element.scrollLeft - startX, deltaY: element.scrollTop - startY });
      }
    }
    frame = requestAnimationFrame(tick);
  });
}

async function smoothScroll(session, selector, target, deltaX, deltaY, duration) {
  if (selector) {
    return evaluate(session, `(${animateContainerScroll.toString()})(${[
      selector, target.box, deltaX, deltaY, duration,
    ].map(value => JSON.stringify(value)).join(',')})`);
  }
  const stream = browser(session, ['stream', 'status']);
  if (!stream.enabled || !stream.connected || !stream.port) {
    throw new Error('Wheel scrolling requires an active agent-browser stream; run stream enable for this session.');
  }
  const socket = new WebSocket(`ws://127.0.0.1:${stream.port}/?pacing=ack&maxFps=1`);
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out connecting to the agent-browser stream.')), 5000);
      socket.addEventListener('open', () => { clearTimeout(timeout); resolve(); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('Could not connect to the agent-browser stream.')); }, { once: true });
    });
    const start = performance.now();
    let sentX = 0;
    let sentY = 0;
    let steps = 0;
    let events = 0;
    for (;;) {
      const elapsed = performance.now() - start;
      const progress = Math.min(1, elapsed / duration);
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      const nextX = Math.round(deltaX * eased);
      const nextY = Math.round(deltaY * eased);
      if (socket.readyState !== WebSocket.OPEN) throw new Error('Agent-browser stream disconnected during scrolling.');
      if (nextX !== sentX || nextY !== sentY) {
        socket.send(JSON.stringify({ type: 'input_mouse', eventType: 'mouseWheel',
          x: target.x, y: target.y, deltaX: nextX - sentX, deltaY: nextY - sentY }));
        events++;
      }
      sentX = nextX;
      sentY = nextY;
      steps++;
      if (progress === 1) break;
      const nextTick = Math.min(duration, (Math.floor(elapsed / (1000 / 60)) + 1) * (1000 / 60));
      await sleep(Math.max(0, start + nextTick - performance.now()));
    }
    return { duration: Math.round(performance.now() - start), steps, events };
  } finally {
    socket.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      out: { type: 'string' },
      cursor: { type: 'string' },
      size: { type: 'string', default: '32' },
      'hotspot-x': { type: 'string', default: '0' },
      'hotspot-y': { type: 'string', default: '0' },
      'label-position': { type: 'string' },
      session: { type: 'string' },
      text: { type: 'string' },
      index: { type: 'string' },
      total: { type: 'string' },
      'hold-ms': { type: 'string', default: '1000' },
      'delay-ms': { type: 'string', default: '150' },
      clear: { type: 'boolean', default: false },
      factor: { type: 'string' },
      selector: { type: 'string' },
      'from-selector': { type: 'string' },
      'to-selector': { type: 'string' },
      'from-x': { type: 'string' },
      'from-y': { type: 'string' },
      'to-x': { type: 'string' },
      'to-y': { type: 'string' },
      'no-scroll': { type: 'boolean', default: false },
      'keep-pointer': { type: 'boolean', default: false },
      x: { type: 'string' },
      y: { type: 'string' },
      'delta-x': { type: 'string', default: '0' },
      'delta-y': { type: 'string', default: '0' },
      'duration-ms': { type: 'string' },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  const [command] = positionals;
  const validCommands = ['init', 'inject', 'hide', 'show', 'mark', 'step', 'speed', 'move', 'click', 'hover', 'press', 'drag', 'type', 'scroll'];
  if (positionals.length !== 1 || !validCommands.includes(command)) {
    throw new Error(`Choose ${validCommands.join(', ')}. See --help.`);
  }
  if (command === 'init') {
    if (!values.out) throw new Error('init requires --out FILE');
    const script = await buildOverlayScript(values);
    await writeFile(values.out, script);
    console.log(JSON.stringify({ initScript: values.out, labelPosition: values['label-position'] ?? 'top', at: Date.now() }));
    return;
  }
  if (command === 'mark') {
    if (values.text === undefined) throw new Error('mark requires --text');
    console.log(JSON.stringify({ mark: values.text, at: Date.now() }));
    return;
  }
  if (!values.session) throw new Error(`${command} requires --session NAME`);
  const session = values.session;

  if (command === 'inject') {
    const script = await buildOverlayScript(values);
    evaluate(session, script);
    console.log(JSON.stringify({ injected: true, session, labelPosition: values['label-position'] ?? 'top', at: Date.now() }));
    return;
  }

  const state = overlayState(session);

  if (command === 'hide' || command === 'show') {
    const visible = command === 'show';
    evaluate(session, `window.__recordingPresentation.visible(${visible})`);
    console.log(JSON.stringify({ visible, at: Date.now() }));
    return;
  }

  if (command === 'step') {
    if (values.text === undefined) throw new Error('step requires --text (use an empty value to hide it)');
    if (values['label-position']) {
      if (!['top', 'bottom'].includes(values['label-position'])) {
        throw new Error('--label-position must be top or bottom');
      }
      evaluate(session, `window.__recordingPresentation.labelPosition(${JSON.stringify(values['label-position'])})`);
    }
    let text = values.text;
    if (values.index !== undefined || values.total !== undefined) {
      const index = numberOption(values.index ?? '', '--index', 1, Number.MAX_SAFE_INTEGER);
      const total = numberOption(values.total ?? '', '--total', index, Number.MAX_SAFE_INTEGER);
      if (!Number.isInteger(index) || !Number.isInteger(total)) throw new Error('Step counts must be integers');
      if (text) text = `${index}/${total} · ${text}`;
    }
    evaluate(session, `window.__recordingPresentation.step(${JSON.stringify(text)})`);
    const at = Date.now();
    const holdMs = numberOption(values['hold-ms'], '--hold-ms', 0, 60000);
    if (holdMs > 0) await sleep(holdMs);
    console.log(JSON.stringify({ step: text, holdMs, at }));
    return;
  }
  if (command === 'speed') {
    if (values.clear === (values.factor !== undefined)) throw new Error('speed needs exactly one of --factor N or --clear');
    let text = '';
    if (!values.clear) {
      const factor = numberOption(values.factor, '--factor', 1.01, 16);
      text = `×${Number.isInteger(factor) ? factor : factor.toFixed(2).replace(/0+$/, '')}`;
    }
    evaluate(session, `window.__recordingPresentation.speed(${JSON.stringify(text)})`);
    console.log(JSON.stringify({ speed: text, at: Date.now() }));
    return;
  }
  if (!Number.isFinite(state.x) || !Number.isFinite(state.y)) {
    throw new Error('Pointer position is unknown after navigation. Anchor it with agent-browser --session NAME mouse move 24 24 before capture.');
  }

  if (command === 'drag') {
    const hasFromSel = values['from-selector'] !== undefined;
    const hasFromPt = values['from-x'] !== undefined || values['from-y'] !== undefined;
    const hasToSel = values['to-selector'] !== undefined;
    const hasToPt = values['to-x'] !== undefined || values['to-y'] !== undefined;
    if (hasFromSel === hasFromPt) throw new Error('drag needs exactly one of --from-selector or --from-x/--from-y');
    if (hasToSel === hasToPt) throw new Error('drag needs exactly one of --to-selector or --to-x/--to-y');
    const allowScroll = !values['no-scroll'];
    let fromTarget = hasFromSel
      ? selectorTarget(session, values['from-selector'], { scrollIntoView: allowScroll, viewportState: state })
      : {
          x: Math.round(numberOption(values['from-x'], '--from-x', 0, 100000)),
          y: Math.round(numberOption(values['from-y'], '--from-y', 0, 100000)),
        };
    const toTarget = hasToSel
      ? selectorTarget(session, values['to-selector'], { scrollIntoView: allowScroll, viewportState: state })
      : {
          x: Math.round(numberOption(values['to-x'], '--to-x', 0, 100000)),
          y: Math.round(numberOption(values['to-y'], '--to-y', 0, 100000)),
        };
    // Re-measure fromTarget if scrolling toTarget shifted the viewport.
    if (hasFromSel && hasToSel && allowScroll) {
      fromTarget = selectorTarget(session, values['from-selector'], { scrollIntoView: false });
    }
    const approachMotion = approach(session, state, fromTarget.x, fromTarget.y);
    if (hasFromSel) {
      recheckSelector(session, values['from-selector'], fromTarget);
      checkUnobstructed(session, fromTarget.x, fromTarget.y, fromTarget.box);
    }
    const at = Date.now();
    let dragMotion;
    browser(session, ['mouse', 'down']);
    try {
      dragMotion = approach(session, { ...state, x: fromTarget.x, y: fromTarget.y }, toTarget.x, toTarget.y);
    } finally {
      browser(session, ['mouse', 'up']);
    }
    console.log(JSON.stringify({
      action: 'drag',
      at,
      from: { x: fromTarget.x, y: fromTarget.y, selector: values['from-selector'] ?? null },
      to: { x: toTarget.x, y: toTarget.y, selector: values['to-selector'] ?? null },
      approach: approachMotion,
      drag: dragMotion,
    }));
    return;
  }

  const hasSelector = values.selector !== undefined;
  const hasPoint = values.x !== undefined || values.y !== undefined;
  if (command === 'scroll') {
    let containerTarget;
    let pointerTarget;
    let motion;
    if (hasSelector) {
      containerTarget = selectorTarget(session, values.selector, { scrollIntoView: false });
    }
    if (hasPoint) {
      if (values.x === undefined || values.y === undefined) throw new Error('coordinate targets need both --x and --y');
      pointerTarget = {
        x: Math.round(numberOption(values.x, '--x', 0, 100000)),
        y: Math.round(numberOption(values.y, '--y', 0, 100000)),
      };
      motion = approach(session, state, pointerTarget.x, pointerTarget.y);
    } else if (hasSelector && !values['keep-pointer']) {
      pointerTarget = containerTarget;
      motion = approach(session, state, containerTarget.x, containerTarget.y);
    }
    const deltaX = Number(values['delta-x']);
    const deltaY = Number(values['delta-y']);
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY) || (!deltaX && !deltaY)) {
      throw new Error('scroll needs a non-zero finite --delta-x or --delta-y');
    }
    const distance = Math.hypot(deltaX, deltaY);
    const defaultDuration = Math.round(Math.min(1200, Math.max(450, 300 + 14 * Math.sqrt(distance))));
    const duration = values['duration-ms'] === undefined
      ? defaultDuration
      : numberOption(values['duration-ms'], '--duration-ms', 120, 3000);
    const scrollTarget = hasSelector ? containerTarget : (pointerTarget ?? state);
    const at = Date.now();
    const scroll = await smoothScroll(session, values.selector, scrollTarget, deltaX, deltaY, duration);
    console.log(JSON.stringify({
      action: command,
      at,
      selector: values.selector ?? null,
      x: pointerTarget?.x ?? state.x,
      y: pointerTarget?.y ?? state.y,
      deltaX,
      deltaY,
      scroll,
      motion,
    }));
    return;
  }
  if (hasSelector === hasPoint) {
    throw new Error(`${command} needs exactly one of --selector or --x/--y`);
  }
  let selector = null;
  let target;
  if (hasSelector) {
    selector = values.selector;
    target = selectorTarget(session, selector, { scrollIntoView: !values['no-scroll'], viewportState: state });
    if (command === 'type') {
      const { box } = target;
      target.x = Math.round(box.x + box.width - Math.min(16, box.width / 4));
    }
  } else {
    if (values.x === undefined || values.y === undefined) throw new Error('coordinate targets need both --x and --y');
    target = {
      x: Math.round(numberOption(values.x, '--x', 0, 100000)),
      y: Math.round(numberOption(values.y, '--y', 0, 100000)),
    };
  }
  const holdMs = command === 'press'
    ? numberOption(values['hold-ms'], '--hold-ms', 100, 60000)
    : undefined;
  const typing = command === 'type' ? {
    characters: Array.from(values.text ?? ''),
    delayMs: numberOption(values['delay-ms'], '--delay-ms', 10, 1000),
  } : undefined;
  if (typing && values.text === undefined) throw new Error('type requires --text');
  if (typing && values.clear && !selector) throw new Error('--clear requires --selector');
  const motion = approach(session, state, target.x, target.y);
  if (selector) recheckSelector(session, selector, target);
  const at = Date.now();
  if (command === 'press') {
    if (selector) checkUnobstructed(session, target.x, target.y, target.box);
    browser(session, ['mouse', 'down']);
    try {
      await sleep(holdMs);
    } finally {
      browser(session, ['mouse', 'up']);
    }
  }
  if (command === 'type') {
    if (selector) checkUnobstructed(session, target.x, target.y, target.box);
    browser(session, ['mouse', 'down']);
    browser(session, ['mouse', 'up']);
    if (values.clear) browser(session, ['fill', selector, '']);
    const before = selector && !values.clear ? browser(session, ['get', 'value', selector]).value : '';
    const start = performance.now();
    const sent = [];
    for (const [index, character] of typing.characters.entries()) {
      const wait = start + index * typing.delayMs - performance.now();
      if (wait > 0) await sleep(wait);
      sent.push(performance.now());
      typeCharacter(session, character);
    }
    if (selector && browser(session, ['get', 'value', selector]).value !== before + typing.characters.join('')) {
      throw new Error('The field value does not match the typed text; inspect the page.');
    }
    const intervals = sent.slice(1).map((time, index) => time - sent[index]);
    typing.result = {
      characters: typing.characters.length,
      delayMs: typing.delayMs,
      meanIntervalMs: intervals.length ? Math.round(intervals.reduce((a, b) => a + b) / intervals.length) : 0,
      maxIntervalMs: intervals.length ? Math.round(Math.max(...intervals)) : 0,
    };
  }
  if (command === 'click') {
    if (selector) {
      browser(session, ['click', selector]);
    } else {
      browser(session, ['mouse', 'down']);
      browser(session, ['mouse', 'up']);
    }
  }
  console.log(JSON.stringify({
    action: command, at, selector, x: target.x, y: target.y, holdMs, ...typing?.result, ...motion,
  }));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
