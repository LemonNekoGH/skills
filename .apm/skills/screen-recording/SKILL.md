---
name: screen-recording
description: Record UI acceptance tests and walkthroughs across browsers, Android and iOS simulators or physical devices, and macOS, Windows, and Linux. Use for polished recordings with a custom cursor, eased movement, click effects, and visible action labels.
---

# Screen Recording

Record real interactions at **60 fps**, native resolution, and the best quality
the target actually supports. Use **agent-browser for browser interaction**; for
other interfaces **prefer auv for computer use**. Choose the recorder
independently from the controller.

## Autonomous execution

Once the user gives an explicit recording instruction, run the full pipeline
**100% autonomously end-to-end**—environment setup, capture, post-compositing,
verification, and delivery—without pausing mid-run to ask for confirmation
(pause to discuss only when the user is asking about or planning a recording
approach).

- **Never pause in an ephemeral `rc` VM or emulator waiting for a human to click
  an OS permission popup.** The user does not know which temporary VM or
  emulator the agent started and cannot see its screen.
- Resolve permissions proactively through golden-image pre-authorization,
  `adb shell pm grant` for Android runtime permissions, and non-interactive
  capture/control paths such as `tart run --vnc-experimental`,
  `auv --input-policy background-only`, and `--use-mock-keychain`.
- **Self-evolving loop:** If an ephemeral `rc` VM or emulator hits a runtime
  permission popup that genuinely cannot be handled automatically through
  supported non-interactive paths, do not skip or fudge around it—bake that
  authorization into the corresponding golden base image and update the
  corresponding skill.

## Choose the tier

Pick the smallest tier that answers the question. Do not spend evidence-tier
effort on a demo-tier question.

- **Demo** (default for walkthroughs and "show me it works"): one continuous
  take with the live overlay, then a single-pass check with
  `scripts/verify.mjs`. Do not preflight every segment and do not frame-by-frame
  audit a UI demo.
- **Evidence** (acceptance tests, bug evidence, device quirks, anything that
  will be quoted as proof): preflight the recorder, keep a lossless master when
  a page-capturing lossless recorder is available, and inspect motion and click
  frames as described in [Capture quality](references/capture-quality.md).

## Keep takes short

A recording shows a result; it should not outlast the job. Aim for well under
20 s.

- Prefer demonstration work that finishes in a few seconds. If a demo is
  yours to write, make the job short.
- **Never block a take on a long-running job.** Show the behavior (progress,
  responsiveness, state change), then stop or cancel. State what you did not
  wait for instead of sitting through a 15 s computation.
- **Speed up waits instead of cutting them.** When the result needs a short
  wait that you cannot avoid (a service starting, a clock syncing), record it
  in real time, then play only that segment faster with `scripts/speed.mjs`:
  a 12 s wait at `×4` plays in 3 s. Mark the segment with a `×N` tag: browser
  takes show it live beside the step label (`present.mjs speed`), and other
  recordings use the marker that `speed.mjs` draws. Repeat the script's
  `disclosure` line when you deliver. Speed up the
  wait, not the user's actions, and keep the original take. Evidence tier
  delivers the real-time take; a sped-up copy may accompany it. A cut is
  acceptable when you describe it. Never fake a passing assertion by speeding
  up the result.
- One take is usually enough. Re-take only for a real defect (unreadable label,
  missed click), not for polish.

## Choose the workflow

- Browsers and Electron renderers: [Browser workflow](references/browser.md).
  Live overlay plus agent-browser input and the built-in recorder. Keep the
  target viewport width at or above the host window's minimum width and matched
  to `--window-size` so window-level screencasts do not squeeze horizontally—for
  Chromium (`agent-browser`), which enforces a 500 px minimum window width
  (verified on macOS even in headless mode, and applicable to headed or
  `--headless=new` windows on Windows/Linux), use `width >= 500` (for example
  `--args "--force-device-scale-factor=2,--window-size=500,900"` +
  `set viewport 500 900`) for unstretched 60 fps mobile-breakpoint takes; if
  `< 500` px is strictly required, use native simulator/device capture or omit
  `--force-device-scale-factor=2` (accepting ~18 fps screenshot capture).
- Native apps, simulators, and physical devices:
  [Platform control and capture](references/platforms.md). Run
  `scripts/mobile-preflight.mjs` before Android/iOS takes to inspect unlock
  state (`RUNNING_LOCKED`), display metrics, and stale recorder locks. On macOS,
  use `scripts/ios-sim-touch.mjs` for cached sub-second Vision OCR and 60 Hz
  eased Simulator drags. Prefer hardware rendering/encoding/decoding on Android
  emulators and non-interactive capture paths that avoid OS permission prompts.
- Post-composited presentation without a live browser overlay:
  [Presentation and event timing](references/presentation.md) plus
  `scripts/render-recording.mjs` and `scripts/compose-side-by-side.mjs`
  (frame-accurate VFR → 60 fps CFR normalization and aspect-ratio-preserving
  side-by-side assembly with `setsar=1`).

The shared presentation uses the bundled cursor, distance-based eased movement,
an expanding click ring, a cursor shrink and rebound, a held state for long
presses, per-keystroke typing with a keycap beside the field (hidden for
passwords), and short action labels.
The bundled cursor is `assets/cursor.png`. Its logical size is 32 × 32 with
hotspot `(0, 0)`. The helpers resolve this asset relative to the skill directory.

## Prepare and record

1. Identify the flow and the one result that must be visible.
2. Select the exact browser session, host, simulator, or device. Record its
   geometry.
3. Plan short labels in the user's language. Label before the action; label a
   success only after checking it, and label a simulated failure explicitly.
4. Preflight once per recorder and host, not per take. Demo tier may skip it
   when the same recorder already worked in this session.
5. Perform real input. After each meaningful action, check the application
   state (logs, DOM, device state), not only the pixels.
6. Finalize gracefully and verify with `scripts/verify.mjs`.

Pointer travel time comes from distance:

`durationMs = clamp(120 + 25 × sqrt(distanceInLogicalPixels), 240, 1200)`

Use about 60 movement updates per second, finish the approach before the click,
and center the ring on the real input position. Keep labels clear of the
controls under test. Use one pointer/effect layer.

For scrolling, send repeated small scroll input with cubic ease-in-out rather
than one large wheel event or a Page Down jump. Use `present.mjs scroll` for
browser and Electron renderer takes. Pass a container selector for Electron.
The helper animates containers in the page and sends wheel input through one
persistent connection; never launch a CLI command for each animation frame.
Keep the pointer over the intended scroll region, let the motion settle before
the next action, and verify the final content position.

## OS UI and privacy

**Do not hide real OS interactions to avoid privacy concerns.** When a flow
depends on an OS surface (taskbar audio flyout, system settings, permission
prompt, tray, notification center), keep the real interaction in frame so the
demonstration stays authentic. Protect privacy in three layers instead:

1. **Arrange before capture.** Close unrelated background windows, enable Do Not
   Disturb / Focus mode so personal notifications do not appear, and use a clean
   test profile or account when possible.
2. **Crop tightly.** Capture or crop to a compact region covering the target
   window plus only the required OS interaction area (for example, the
   bottom-right audio flyout), rather than recording the full uncropped desktop
   with unrelated tray icons, desktop files, or other app tabs.
3. **Redact what cannot be cropped out.** When personal details still remain in
   frame (personal device names, Wi-Fi SSIDs, usernames or home paths, email
   addresses, private notifications), blur or mask those local regions before
   delivery or publication.

Review the finished take for leaked personal information before delivery, and
restore host settings such as Do Not Disturb afterward.

## Verify and deliver

Run the single-pass check:

```sh
node "$skill_dir/scripts/verify.mjs" \
  --video "$recording_dir/take.webm" \
  --receipt "$recording_dir/receipt.json"
```

It confirms the video stream, native dimensions, square `sample_aspect_ratio`
(warning on non-1:1 SAR or asymmetric full-height blank right margins from
narrow-viewport squeezing), a full decode, and the agent-browser
`capturedFrames` receipt. `--cadence` adds frame-timestamp deltas;
treat those as informational, because muxer timestamps are not independent
proof that the application painted at 60 fps. For a sped-up copy, check the
original take with its receipt and the copy without one; the receipt counts
only the original.

For demo tier, look at a few frames (intro, one click, any OS UI surface, and
the end state) for readability and privacy, then deliver. Escalate to
[Capture quality](references/capture-quality.md) only when the recording is
evidence, the target is a device, or cadence is genuinely in doubt.

Report the video, what passed, defects, the encoder/quality limit, and what you
did not test. Preserve the original capture; a compatibility transcode is a
lossy copy, so do not call it lossless. Keep presentation assets and recordings
outside application source. Do not modify application behavior to manufacture a
passing demo. Restore settings changed for the task and close only task-owned
sessions and recorders.

### Cleanup and raw-capture retention

Immediately after capture and verification pass:

1. **Leave zero idle resident memory.** Shut down every runtime process started
   for the take—VMs, emulators, local databases/servers/Coturn, headless Chrome,
   and Showcase servers—so nothing stays resident in memory while waiting for
   user review.
2. **Delete disposable scratch right away.** Remove failed or discarded takes,
   temporary frame-extraction debug PNGs (such as `motion-frames/`), and any
   temporary "Before" git worktrees.
3. **Keep the latest passing unlabeled raw capture and event timeline JSON.**
   Do **not** auto-delete the raw capture or its event timeline JSON after
   `verify.mjs` passes; keep them until the PR merges or the session is
   archived. If a step label uses the wrong language or needs copy, position, or
   timing-offset tweaks, you can re-composite in 5–15 seconds with
   `render-recording.mjs --overwrite` without relaunching the environment or
   re-recording.

Deliver the video, passed checks, defects, and relevant untested scope. When
attachments are requested in Lody, read and use the current Lody upload tool
description.
