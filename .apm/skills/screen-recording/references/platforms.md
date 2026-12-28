# Platform control and capture

## Inspect auv first for non-browser interfaces

Check the installed CLI and available tools before choosing an adapter:

```sh
auv --version
auv doctor --json
auv devices list --json
auv plugin list
auv invoke --help
auv invoke input.moveMouse --help
auv invoke input.clickPoint --help
```

In auv 0.0.20, native drivers target macOS, Windows, and Linux. Android and iOS native support is pending.
Use auv to operate an interactive emulator or mirroring window when that host path works.
If it cannot perform the required action, use an available platform controller and record why.
Browser interaction still uses agent-browser, including browser flows displayed on a desktop.
For Electron renderers, launch with a remote debugging port and use
agent-browser's Electron workflow. This also enables the live presentation and
eased container scrolling from `scripts/present.mjs`; pass the visible
scroll-container selector because CDP wheel events can be ineffective in an
Electron target. Keep auv for native chrome such as menus or dialogs that CDP
cannot reach.

`--device-id` selects an auv desktop daemon, not an Android serial or iOS UDID.
Inspect `display.list`, `window.list`, captures, or UI information before input. For example:

```sh
auv --device-id "$host_id" invoke display.list --json
auv --device-id "$host_id" invoke window.list --json
auv --device-id "$host_id" invoke display.capture --json --no-overlay
auv --device-id "$host_id" invoke input.moveMouse "$x" "$y" --json --no-overlay
auv --device-id "$host_id" invoke input.clickPoint "$x" "$y" \
  --relative-to screen --button left --json --no-overlay
```

For unattended or background desktop automation where focus stealing or
interactive foreground gates must be avoided, prefer
`auv --input-policy background-only` when the target driver supports it.

These move coordinates are logical screen coordinates. Respect the capture's scale and origin before converting pixels to input coordinates.
Recheck a target that moves during an approach. Assert that input reached the intended application.

`input.moveMouse` has no duration flag in this version. Do not invent one.
It also has no scroll operation. Do not simulate polished scrolling with a
single Page Down key. For Electron, use the agent-browser path above. For other
native apps, use a controller that exposes repeated wheel events and distribute
the total delta with cubic ease-in-out over 450-1200 ms at about 60 updates per
second. If no such controller is available, avoid staging a fake scroll and
report the control limitation.
For smooth live motion, use supported timed intermediate moves through an available runner/API and measure the result.
Otherwise, reserve the calculated pre-click interval and render the presentation cursor from its recorded timeline afterward.
`overlay.cursor` and `overlay.status` are presentation APIs, not input; availability and easing differ by backend. Check their current help before use.
Auv run artifacts are traces, results, and screenshots; they are not a continuous video recorder.

## Select a platform path

| Target | Computer use | Capture |
| --- | --- | --- |
| macOS | auv native driver | ScreenCaptureKit window/display recorder, or FFmpeg AVFoundation (`-vf setpts=PTS-STARTPTS`); lossless RGB master where available. For unattended macOS 15+ Tart VMs, capture from the host via `tart run --vnc-experimental` using bundled `scripts/tart-vnc-record.mjs` (pure-JS VNC DES auth, `DesktopSize -223`, drift-compensated CFR output) instead of guest-side `screencapture` (which triggers `tart-guest-agent` window-picker TCC prompts) |
| Windows | auv native driver; validate foreground/background input behavior | Windows.Graphics.Capture / DXGI `IDXGIOutput1::DuplicateOutput` (with `timeBeginPeriod(1)`) or OBS; avoid FFmpeg `gdigrab` for 60 fps motion (caps ~18–33 real fps) and `ddagrab` on Hyper-V GPU-P (`DuplicateOutput1` unsupported). Before full-desktop capture, hide `ConsoleWindowClass` and dismiss Windows Update dialogs (`Stop-Process -Name PickerHost,MusNotification*,UsoClient*`) |
| Linux Wayland | auv where the compositor is supported; current driver is incomplete and GNOME-first | ScreenCast portal/PipeWire recorder, such as OBS; verify negotiated cadence |
| Linux X11 | Current auv driver excludes X11; use an available desktop controller | OBS, GStreamer `ximagesrc`, or FFmpeg `x11grab`, with 60 fps input and native geometry |
| Android emulator | auv on the interactive emulator window; otherwise explicit-target ADB (`adb shell pm grant` for runtime permissions) or an available Android tool | Prefer hardware-accelerated emulator (`-cores 8 -memory 6144 -gpu host -no-snapshot-save`); use `scrcpy --time-limit` (pass `--force-adb-forward` when `adb reverse` is active), or switch to host-side `adb emu screenrecord` / host window capture if guest `c2.android.avc.encoder` drops active motion below target fps |
| Android physical device | auv on an interactive scrcpy window; otherwise explicit-target ADB or an available Android tool | scrcpy device stream (`--time-limit`, with `--force-adb-forward` if `adb reverse` is active); validate encoder quality and rate |
| iOS Simulator | auv on `DeviceHub.app` (renamed from `Simulator.app` in Xcode 26); `scripts/ios-sim-touch.mjs` (`ocr`/`tap`/`right-click`/`drag`/`activate`/`park`/`windows`) | Default to `ffmpeg -f avfoundation -capture_cursor 0 -vf setpts=PTS-STARTPTS` with coordinate calibration and post-compositing for smooth motion demos (`xcrun simctl io recordVideo` often stalls at 0–2 fps with backwards PTS) |
| iOS physical device | auv on verified interactive mirroring when supported; otherwise an authorized XCTest/XCUIAutomation/device tool | QuickTime device capture or authorized device recorder (`xcrun devicectl device capture screen-record` reports `"Screen Recording is not supported"` on many Wi-Fi paired devices). Never mirror a user's personal unlocked phone without explicit confirmation |
| HarmonyOS / OpenHarmony | `hdc -t <target> shell uitest uiInput` (or `uinput -M/-T`), `uitest dumpLayout`, `snapshot_display` | Emulators/devices lack built-in `screenrecorder` and NDK `OH_AVScreenCapture` can fail on emulators; capture the host `Emulator.app` window via `ffmpeg -f avfoundation -capture_cursor 0 -vf setpts=PTS-STARTPTS` (or compiled ScreenCaptureKit—never `swift -e`, which aborts with `CGS_REQUIRE_INIT`) cropped to the calibrated content rect |

Choose a recorder that preserves the selected content without unrelated windows.
When a flow requires real OS UI (such as a taskbar flyout, tray, permission prompt, or system settings), keep that surface in view and protect privacy through window arrangement, tight region capture or cropping, and local redaction (see SKILL.md).
Host overlays do not appear in device-local video; use the offline compositor for that source.
QuickTime's connected-device preview is a viewing/recording surface. Do not assume a click on it injects a phone touch.
If no real control path exists, report the limitation rather than stage clicks over a passive mirror.

### Android

Run the read-only preflight helper first to inspect connected devices, display
dimensions/density (`logicalScale`), active recorder locks, and whether user 0
is unlocked (`RUNNING_UNLOCKED` vs `RUNNING_LOCKED`):

```sh
node "$skill_dir/scripts/mobile-preflight.mjs"
```

- **Never debug a black `screencap` or try to bypass a PIN-locked AVD.** If an
  existing AVD boots into `RUNNING_LOCKED` (`CredentialType: PIN` / password),
  leave that AVD untouched and spin up a clean disposable AVD cloned from its
  `config.ini` (and delete the temporary AVD during cleanup).

Launch Android emulators with fixed hardware-accelerated defaults and a
read-only cold snapshot so disk images do not bloat and rendering/video codecs
stay off slow software paths:

```sh
emulator -avd "$avd" -cores 8 -memory 6144 -gpu host -no-snapshot-save
```

- **Prefer hardware encoding and decoding** (`-gpu host` plus hardware video
  encoders/decoders) to avoid software-decode/encode frame drops and UI stutter.
- **Pre-grant runtime permissions before capture** so unattended takes never
  block on Android permission popups:
  ```sh
  adb -s "$serial" shell pm grant "$package_id" android.permission.POST_NOTIFICATIONS
  ```
  Grant every runtime permission required by the flow before starting the
  recorder.

Select a serial from `adb devices -l`; use it consistently. Preserve native
dimensions by omitting scrcpy's size cap, enable periodic frame repeats on
mostly-static UI screens, and use `--time-limit` (which cleanly flushes the MKV
container and never hangs on non-interactive shell `SIGINT` `SIG_IGN`). Pass
`--force-adb-forward` whenever `mobile-preflight.mjs` reports active
`adb reverse` tunnels (otherwise `scrcpy` collides with existing reverse rules):

```sh
scrcpy --serial "$serial" --record="$recording_dir/raw.mkv" \
  --time-limit=25 --max-fps=60 --video-bit-rate=32M --no-audio \
  --video-codec-options=repeat-previous-frame-after:long=16666 \
  [--force-adb-forward]
```

- **Never launch `scrcpy` with shell `&` and stop it with `kill -INT` in a
  non-interactive shell (`zsh -lc`):** POSIX sets `SIGINT` to `SIG_IGN` for `&`
  jobs, causing `wait` to hang indefinitely. Use `--time-limit` or spawn from
  Node/Python `child_process.spawn`.
- **High-resolution emulator encoder bottleneck (`c2.android.avc.encoder`):** on
  `1080×2400` AVDs, `scrcpy` can fall back to guest CPU software AVC encoding
  and drop active motion to 14–19 fps (even with `-gpu host`). If
  `verify.mjs --cadence` or frame inspection shows active-motion frame drops,
  switch to host-side `adb emu screenrecord` or host window capture of the
  `-gpu host` emulator window cropped to the device viewport.
- **Normalize single-device VFR `scrcpy` captures before `render-recording.mjs`:**
  raw `scrcpy` MKVs frequently report `avg_frame_rate: "0/0"` or variable
  32–55 fps (and non-strictly-monotonic PTS). Run
  `compose-side-by-side.mjs --normalize --fps 60` before `render-recording.mjs`
  even for single-device recordings.
- **Concurrent sessions & `/dev/input` multi-touch:** if another session is
  already using `emulator-5554`, boot a dedicated disposable AVD on a separate
  port (e.g. `emulator-5556`) instead of sharing the emulator. Injecting raw
  `/dev/input/event*` multi-touch events on an emulator requires `adb root`
  first.

- **Do not block waiting for `"Recording started"` on piped `scrcpy` stdout:**
  `scrcpy` block-buffers stdout when redirected to a pipe and flushes it only at
  exit. Start `scrcpy`, wait ~1.2 s for `scrcpy-server` attach (and emit a
  harmless margin nudge if the initial screen is completely static), then align
  event timeline `t` values to the actual frame-change timestamps in the
  recorded file.
- **Align recording-start offset:** `scrcpy` takes a non-zero startup interval
  to push its server and emit frame 0. Do not align event timeline `t` values to
  process-launch wall time; align them to the recorded start offset (or a
  visible synchronization marker in frame 0 / early frames) so post-composited
  clicks and labels land on the exact target frames.
- **Never put `-ss` before `-i` when trimming VFR `scrcpy` recordings:** coarse
  keyframe seeking jumps seconds past the intended start. Normalize to constant
  60 fps first and trim inside the filter graph via
  `scripts/compose-side-by-side.mjs --normalize --trim-start <sec>`.
- 32 Mbps is a starting preflight value, not a universal highest-quality
  setting. Inspect the device encoder and raise quality as supported for the
  resolution while retaining cadence.
- `--max-fps=60` is a ceiling, not a guarantee. Retain device timestamps.
- Keep scrcpy control enabled if auv operates that window. Use `--no-control`
  only when a different tool supplies input.
- ADB screenrecord has no portable 60 fps switch and may impose duration or
  encoder limits; inspect device help.
- Read current UI bounds for ADB taps and verify their result. Save and restore
  any changed `show_touches` or `pointer_location` settings; avoid duplicate
  touch markers.

### iOS

Note that **Xcode 26 renamed `Simulator.app` to `DeviceHub.app`** (bundle ID
`com.apple.dt.Devices`, display name `Device Hub`); match `DeviceHub` /
`Device Hub` (as well as `Simulator` on older Xcode releases) when querying
window lists or targeting simulator windows. When calling `auv invoke
window.findText`, pass `--target app:com.apple.dt.Devices --title "<device>"`
(not `window:<id>`, which `window.findText` rejects).

For fast native-pixel OCR, window discovery/activation, cursor parking,
secondary-clicks, and smooth 60 Hz cubic ease-in-out drags on iOS Simulator,
use the cached compile-once helper (compiles once into `os.tmpdir()` so repeat
calls run in `<1 s` instead of ~24 s Swift JIT startup):

```sh
node "$skill_dir/scripts/ios-sim-touch.mjs" windows
node "$skill_dir/scripts/ios-sim-touch.mjs" activate
node "$skill_dir/scripts/ios-sim-touch.mjs" park 10 500
node "$skill_dir/scripts/ios-sim-touch.mjs" ocr "$recording_dir/shot.png"
node "$skill_dir/scripts/ios-sim-touch.mjs" tap "$screen_x" "$screen_y"
node "$skill_dir/scripts/ios-sim-touch.mjs" right-click "$screen_x" "$screen_y"
node "$skill_dir/scripts/ios-sim-touch.mjs" drag "$x1" "$y1" "$x2" "$y2" 600
```

- **iPadOS Trackpad / Secondary-Click flows (Xcode 26+):** the pointer-capture
  menu moved to `Device → Simulate Trackpad or Mouse` (only visible when an iPad
  Simulator window is focused/active). Use `ios-sim-touch.mjs activate` followed
  by `right-click` after enabling that mode.
- **Re-focus after host-stealing interactions:** if the iOS app interacts with
  the local Mac (such as a remote-desktop viewer pointed back at the same Mac),
  run `ios-sim-touch.mjs activate` before the next Simulator tap so macOS does
  not swallow the first tap on window activation.

For smooth motion demonstrations on iOS Simulator, **default to host display
capture via `ffmpeg -f avfoundation -capture_cursor 0`** paired with
window/content coordinate calibration and offline post-compositing
(`scripts/render-recording.mjs`):

- **Avoid `xcrun simctl io recordVideo` for high-motion demos:** under rapid
  animations it frequently emits backwards/non-monotonic PTS timestamps and
  stalls to 0–2 fps, and exposes no frame-rate option.
- **Avoid `screencapture -v` when compositing a custom cursor:** it can capture
  the real macOS system cursor into the recording.
- Capture a lossless RGB stream with `ffmpeg -f avfoundation -capture_cursor 0`
  (see [Capture quality](capture-quality.md)), crop tightly to the calibrated
  simulator content rect, and composite cursor/click/label overlays with
  `render-recording.mjs`.

Only fall back to `xcrun simctl io recordVideo` when host AVFoundation capture
is unavailable (or when an isolated framebuffer capture without macOS chrome is
specifically required), and verify frame timestamps and motion cadence before
keeping it:

```sh
xcrun simctl io help
xcrun simctl io "$udid" recordVideo --codec=hevc "$recording_dir/raw.mov"
```

Wait for its `Recording started` confirmation on stderr and **always finalize
with `SIGINT` from Node/Python `child_process.spawn` (never `SIGKILL`, and never
shell `&` + `kill -INT`)**—force-killing `simctl` leaves CoreSimulator's
`SimStreamProcessorService` holding a `Resource busy` recording lock until the
simulator is shut down and rebooted. Note also that `simctl io recordVideo` can
omit frames and compress `pts_time` across static/black-screen gaps, causing
wall-clock `events.json` timestamps after the gap to drift late.
For a physical device, confirm trust, mirroring interactivity, and any existing
test-runner setup. Select the device explicitly. Never mirror a user's personal
unlocked physical iPhone (for example via `DeviceHub.app`) without explicit
confirmation—prefer iOS Simulator unless a hardware-only behavior requires a
clean test device.
Device-native capture can remain variable-rate or lossy; do not claim lossless
source quality after re-encoding it.

### HarmonyOS / OpenHarmony (`hdc` + `uitest`)

Run `node "$skill_dir/scripts/mobile-preflight.mjs"` first to locate `hdc`
(checks `HDC_BIN`, `PATH`, and common `~/ohos-sdk` / DevEco SDK toolchains) and
list connected USB or `127.0.0.1:5555` emulator targets:

- **Input & layout inspection:** use `hdc -t "$target" shell uitest uiInput click <x> <y>`
  (or `swipe` / `uinput -M` / `uinput -T`), `uitest dumpLayout` for UI bounds,
  and `snapshot_display` for reference screenshots.
- **Capture:** HarmonyOS emulators typically omit `screenrecorder` and reject
  NDK `OH_AVScreenCapture`. Capture the macOS `Emulator.app` window from the
  host via `ffmpeg -f avfoundation -capture_cursor 0 -vf setpts=PTS-STARTPTS`
  (use `ios-sim-touch.mjs windows` to inspect `Emulator` window bounds and
  backing scale, then crop to the inner LCD rect) and normalize VFR captures to
  60 fps CFR via `compose-side-by-side.mjs --normalize` before compositing.
  Never run ScreenCaptureKit from interpreted `swift -e` (aborts with
  `CGS_REQUIRE_INIT`); compile with `swiftc -O` if using ScreenCaptureKit.
- **Timing alignment:** `hdc shell uitest` / `uinput` dispatch incurs measurable
  startup lag; align post-composited `events.json` timestamps to observed UI
  transition frames rather than wall-clock dispatch time.
- **Signing on physical devices:** commercial HarmonyOS NEXT physical devices
  require valid AGC debug signatures; when unsigned/OpenHarmony `.p12` installs
  fail, fall back to the macOS HarmonyOS Emulator unless physical hardware is
  strictly required.

### macOS Tart VMs (`tart run --vnc-experimental`)

Use the bundled host-side RFB 3.8 recorder instead of writing ad-hoc VNC clients
or running guest-side `screencapture` (which triggers TCC window-picker popups):

```sh
node "$skill_dir/scripts/tart-vnc-record.mjs" \
  --url "vnc://:${vnc_password}@127.0.0.1:${vnc_port}" \
  --output "$recording_dir/macos-raw.mkv" --fps 60 --duration 20 --overwrite
```

It implements pure-JS VNC DES authentication (no OpenSSL 3 `des-ecb` errors),
negotiates `DesktopSize (-223)`, writes drift-compensated CFR frames, and prints
`{"event":"recording_started","t0_epoch_ms":...}` on frame 0 for timeline alignment.

### Windows desktop & Hyper-V GPU-P VMs

- **Pre-capture hygiene:** run capture driver scripts hidden/windowless, hide
  stray `ConsoleWindowClass` terminals, foreground the target app window, and
  dismiss Windows Update system modals before starting capture:
  ```powershell
  Stop-Process -Name "PickerHost","MusNotification*","UsoClient*" -Force -ErrorAction SilentlyContinue
  ```
- **60 fps capture on Hyper-V GPU-P:** FFmpeg `gdigrab` caps around 18–33 real
  fps on 1600×900 desktops (padding duplicates), and FFmpeg `ddagrab` uses
  `IDXGIOutput5::DuplicateOutput1` which fails on Hyper-V GPU-P. Prefer
  Windows.Graphics.Capture, OBS, or a `IDXGIOutput1::DuplicateOutput` capturer
  with `timeBeginPeriod(1)` piped to multi-threaded `libx264rgb` / `libx264`.

## Sources

- [auv README and platform status](https://github.com/moeru-ai/auv#readme)
- [auv Linux driver](https://github.com/moeru-ai/auv/tree/main/crates/auv-driver-linux) and [Windows driver](https://github.com/moeru-ai/auv/tree/main/crates/auv-driver-windows)
- [FFmpeg device inputs](https://ffmpeg.org/ffmpeg-devices.html)
- [Windows.Graphics.Capture](https://learn.microsoft.com/en-us/windows/apps/develop/media-authoring-processing/screen-capture)
- [Wayland ScreenCast portal](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.ScreenCast.html)
- [OBS encoder presets](https://obsproject.com/kb/recording-encoder-presets-guide)
- [scrcpy video options](https://github.com/Genymobile/scrcpy/blob/master/doc/video.md) and [recording timestamps](https://github.com/Genymobile/scrcpy/blob/master/doc/recording.md)
- [Android emulator recording](https://developer.android.com/studio/run/emulator-record-screen) and [ADB screenrecord](https://developer.android.com/tools/adb#screenrecord)
- [Simulator recording](https://developer.apple.com/videos/play/wwdc2020/10647/), [QuickTime device capture](https://support.apple.com/guide/quicktime-player/record-a-movie-qtp356b55534/mac), and [XCUIAutomation](https://developer.apple.com/documentation/XCUIAutomation)
