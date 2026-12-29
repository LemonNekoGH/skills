---
name: screen-recording
description: Media capture, presentation compositing, multi-panel assembly, and objective video verification toolbox across browsers, Electron, iOS, Android, HarmonyOS, macOS, Windows, and Linux. Use directly for standalone demo recordings, capture recipes, post-compositing (--top-bar labels, cursor/click overlays, N-panel side-by-side), and verify.mjs checks. For full reproduce → fix → cross-platform Before/After acceptance (with automatic environment selection and timing analysis), use $e2e-acceptance instead (which delegates capture/compositing to this skill).
---

# Screen Recording Toolbox

Capture real UI interactions cleanly at **60 fps** (or the highest rate the
target actually supports), composite unobtrusive presentation overlays, assemble
multi-window or multi-device side-by-side comparisons, and verify output quality
objectively.

> For full **Before / After reproduction, platform environment routing (T1–T4),
> PR delivery conventions, and timing analysis**, start from **`$e2e-acceptance`**
> (which invokes this toolbox automatically). Use `$screen-recording` directly
> when you only need recording, compositing, or verification tools.

## Core principles

1. **Choose controller and official recorder independently (never reinvent wheels)**:
   use `agent-browser` for browser/Electron DOM interaction and prefer `auv` for
   native desktop control inside isolated VMs; always prefer each platform's
   official high-fps isolated/device recorder (`agent-browser` CDP screencast,
   `xcrun simctl io recordVideo`, `scrcpy --no-window` / `adb emu screenrecord`,
   Windows.Graphics.Capture / OBS inside Windows VMs, OBS / `ximagesrc` / `x11grab`
   inside Linux X11 containers, and `tart run --vnc-experimental` for macOS Tart VMs).
2. **Never use `&` + `kill -INT` in non-interactive shells**: POSIX
   non-interactive shells ignore `SIGINT` (`SIG_IGN`) on `&` background jobs,
   causing `kill -INT $PID && wait` to hang indefinitely. Launch recorders via
   Node/Python `child_process.spawn`, pass explicit time limits (`scrcpy --time-limit`,
   `tart-vnc-record.mjs --duration`), or write `q` to FFmpeg stdin.
3. **Keep raw captures clean and post-composite step labels outside the UI**:
   prefer unlabeled raw captures plus `scripts/render-recording.mjs --top-bar <px>`
   so step banners never obscure top toolbars/tabs and copy/language fixes take
   seconds without re-recording.
4. **Keep takes short**: aim for well under 20 s; speed up unavoidable waits
   with `scripts/speed.mjs` (`×N` marker + disclosure line) instead of sitting
   through long idle waits.
5. **Zero personal host display capture (privacy by isolation)**: never capture
   the user's live personal host desktop, Dock, Menu Bar, notifications, or local
   GUI windows via host `avfoundation`, host `screencapture`, or host
   `ScreenCaptureKit`—and never rely on cropping or `boxblur` redaction to hide
   personal host apps. Capture only isolated renderers/framebuffers: headless
   `agent-browser` viewports, device-native simulator framebuffers (`xcrun simctl
   io recordVideo`, `scrcpy --no-window`), or clean ephemeral `rc` VMs/containers
   (macOS Tart, Windows Hyper-V, Linux X11). Never mirror a user's personal
   unlocked phone without explicit confirmation.

## Choose the tier

- **PR / Demo** *(default)*: clean unlabeled capture, post-composited
  `--top-bar` step labels into a **60 fps CFR H.264 `yuv420p` `High@L5.1`
  `bt709` `+faststart` MP4** (`< 10 MiB`), verified with `scripts/verify.mjs`
  plus key-frame visual inspection.
- **Evidence** *(forensic proof, device cadence quirks)*: preflight the
  recorder, preserve a lossless RGB `.mkv` master when available, and inspect
  motion/click frames per [Capture quality](references/capture-quality.md).

## Workflows and bundled tools

- **Browsers & Electron**: [Browser workflow](references/browser.md).
  `scripts/present.mjs` (`init`, `inject`, `hide`/`show`, `move`, `click`,
  `hover`, `press`, `drag`, `type`, `scroll` with smart visibility-aware
  `--no-scroll` and `--label-position`). Avoid narrow-viewport squeezing by
  keeping viewport width `>=` the host window minimum width and matched to
  `--window-size` (for Chromium/`agent-browser`: `width >= 500`, e.g.
  `--args "--force-device-scale-factor=2,--window-size=500,900"` +
  `set viewport 500 900`).
- **Native desktop & mobile (macOS, Windows, Linux, iOS, Android, HarmonyOS)**:
  [Platform control and capture](references/platforms.md).
  - `scripts/mobile-preflight.mjs`: read-only JSON preflight for iOS Simulators,
    Android devices/AVDs (`RUNNING_LOCKED`, display `logicalScale`, active
    `adb reverse` tunnels), HarmonyOS (`hdc list targets`), and stale recorders.
  - `scripts/ios-sim-touch.mjs` (+ `.swift`): compile-once macOS Vision OCR,
    `tap`, `long-press`, `right-click`, 60 Hz `drag`, `activate`, `park`, and
    `windows` bounds for driving iOS Simulator alongside `xcrun simctl io recordVideo`.
  - `scripts/tart-vnc-record.mjs`: pure-JS RFB 3.8 host recorder for
    `tart run --vnc-experimental` (no OpenSSL 3 `des-ecb` failure, `DesktopSize -223`,
    drift-compensated CFR output, `t0_epoch_ms` receipt).
- **Post-compositing & multi-panel assembly**:
  [Presentation and event timing](references/presentation.md).
  - `scripts/render-recording.mjs`: auto-discovers full FFmpeg across `PATH`,
    Nix (`/run/current-system/sw/bin/ffmpeg`), and Homebrew `ffmpeg-full`;
    supports `--top-bar <px>`, auto-wrapping, default platform font resolution,
    `--mp4` direct PR-ready MP4 export, `--overwrite`, and both positional and
    named (`--input`/`--timeline`/`--output`) arguments.
  - `scripts/compose-side-by-side.mjs`: frame-accurate VFR → 60 fps CFR
    `--normalize`, plus 2-panel (`--left`/`--right`) or **N-panel**
    (`--panel` / `--panel-label`) side-by-side assembly with `setsar=1`. Rejects
    overly wide canvases (`> 2560 px` or aspect `> 2.2:1`) by default so wide
    Before/After captures are delivered as separate readable MP4s (pass
    `--allow-wide` only for simultaneous cross-device lockstep).
  - `scripts/speed.mjs`: accelerates wait segments with `×N` markers.

The shared cursor asset is `assets/cursor.png` (`32×32` logical px, hotspot
`(0, 0)`). Pointer travel duration follows:

`durationMs = clamp(120 + 25 × sqrt(distanceInLogicalPixels), 240, 1200)`

## Verify

Run the single-pass verification check on every deliverable:

```sh
node "$skill_dir/scripts/verify.mjs" \
  --video "$recording_dir/after.mp4" \
  [--receipt "$recording_dir/receipt.json"] [--cadence] [--expected-fps 60]
```

`verify.mjs` confirms full decoding, stream dimensions/codec, square
`sample_aspect_ratio`, absence of asymmetric narrow-viewport blank right
margins, browser-safe H.264 level (`≤ 5.2`), normal `r_frame_rate`, `< 10 MiB`
MP4 size for GitHub PR attachments, and (with `--cadence`) monotonic non-zero
frame timestamp deltas. Visually inspect key frames (intro, click/action, any
OS UI, and end state) before delivering.

## Cleanup and raw-capture retention

Immediately after verification passes:

1. Shut down every recording/runtime process (leave zero idle resident memory).
2. Delete disposable scratch (failed takes, debug frame PNGs, temp worktrees).
3. Retain the latest passing unlabeled raw capture and `events.json` until PR
   merge or session archival so label/timing tweaks re-composite in seconds via
   `render-recording.mjs --overwrite`.
