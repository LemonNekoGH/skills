# Capture quality and frame cadence

## Choose the source

Use the controller selected in SKILL.md and choose the recorder independently.
The default target is 60 fps at native resolution.

For desktops, prefer a recorder with a lossless RGB master. For device streams, select the highest supported encoder quality that retains the intended cadence. Preserve native dimensions and source timestamps.
Record a moving preflight: display refresh rate, device encoder, mirror stream, and recorder can each limit actual cadence.
See [Platform control and capture](platforms.md) for platform choices and source limitations.

### Browser recorder limits

The agent-browser 0.38.2 recorder takes an initial PNG screenshot, then receives PNG frames through Chrome's `Page.startScreencast`.
At each output tick, it encodes the latest received frame into YUV 4:2:0 video.
Without a new capture, it repeats the previous frame.
`--fps` sets the output rate. It does not guarantee that capture rate.
Its MP4 path uses `libx264` with the `ultrafast` preset and no explicit CRF option.
Its WebM path uses VP8 with CRF 18 and an 8 Mbps bitrate setting.
The CLI exposes no lossless or encoder-quality option.
These are version-specific facts: inspect the installed version before relying on them.
See the [tagged recorder source](https://github.com/vercel-labs/agent-browser/blob/v0.38.2/cli/src/native/recording.rs).

`AGENT_BROWSER_STREAM_QUALITY` controls streaming, not this recording path.
Changing a screenshot quality option does not change the recorder's PNG source.
Re-encoding an existing lossy recording cannot restore its lost detail.

When a recorder can capture the target losslessly, keep its RGB master:
preserve original dimensions and timestamps, and do not upscale, interpolate, or
reduce chroma. When the only page recorder is the built-in one, that output is
the correct source; keep it, report the encoder limit rather than calling it
lossless, and do not substitute a whole-display capture that adds unrelated
windows and chrome.
Do not replace the FFmpeg executable, add a shim, or patch agent-browser to override fixed encoder options.

## macOS native capture

Select the intended display and frame the target application before capture. For browsers, use a headed session and the presentation overlay.
For a window-specific capture, use an available ScreenCaptureKit recorder with a window filter.
AVFoundation captures a display, so arrange the view to exclude unrelated windows and notifications, and crop or redact before delivery when OS UI is in frame (see SKILL.md).

For a native window recording, macOS also provides `screencapture`.
Discover the intended window ID with `auv invoke window.list --json` before recording. When targeting an iOS Simulator window on Xcode 26+, note that `Simulator.app` has been renamed to `DeviceHub.app`. When no AUV daemon is available, query CoreGraphics directly:

```sh
swift -e '
import CoreGraphics
import Foundation
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
for w in list {
  let owner = w[kCGWindowOwnerName as String] as? String ?? ""
  let id = w[kCGWindowNumber as String] as? Int ?? 0
  let layer = w[kCGWindowLayer as String] as? Int ?? -1
  let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
  if owner.localizedCaseInsensitiveContains("chrom") && layer == 0 {
    print("ID=\(id) BOUNDS=\(b)")
  }
}
'
```

Remove any existing target `.mov` first (`screencapture -v` refuses to overwrite an existing file and exits with status 1). For a fixed-duration clip, pass `-V<seconds>`. **Never launch a recorder with shell `&` and stop it with `kill -INT` inside a non-interactive shell (`zsh -lc` / `sh -c`)**: POSIX non-interactive shells set `SIGINT` to `SIG_IGN` for background `&` jobs, causing `kill -INT "$pid" && wait "$pid"` to hang indefinitely. Instead, spawn the recorder from Node/Python `child_process.spawn` (which restores default signal handling) and send `SIGINT`, or pass a bounded duration (`-V<seconds>` / `-t <seconds>`):

```js
// Safe non-interactive recorder lifecycle in Node.js (never use shell `&` + `kill -INT`)
const rec = spawn('/usr/sbin/screencapture', ['-v', `-l${windowId}`, '-o', '-x', outMov], { stdio: 'inherit' });
// Run scripted actions...
rec.kill('SIGINT');
await new Promise(resolve => rec.once('close', resolve));
```

This records only the selected window without its shadow (`-o`) or capture sounds (`-x`). In practice, `screencapture -v` can still capture the real macOS system cursor into the recording; when you need guaranteed cursor exclusion (especially for iOS Simulator fluidity demos where `xcrun simctl io recordVideo` also tends to emit backwards PTS and stall at 0–2 fps), prefer `ffmpeg -f avfoundation -capture_cursor 0` paired with coordinate calibration and offline compositing via `render-recording.mjs`.
Keep agent-browser as the input controller and retain the live overlay when recording a browser window.
The command provides no frame-rate or encoder-quality setting. Check its actual stream and motion; do not call its output lossless.
Keep the original MOV file when you create a compatibility copy.

Enumerate devices instead of guessing an index:

```sh
ffmpeg -hide_banner -f avfoundation -list_devices true -i ''
```

This listing command can return a nonzero status after printing devices.
Set `screen_index` to the observed display index. Make a short preflight recording:

```sh
ffmpeg -hide_banner -nostdin \
  -f avfoundation -framerate 60 -pixel_format bgr0 \
  -capture_cursor 0 -capture_mouse_clicks 0 \
  -i "${screen_index}:none" \
  -vf "setpts=PTS-STARTPTS,setsar=1" \
  -an -c:v libx264rgb -crf 0 -preset ultrafast \
  -pix_fmt bgr0 -r 60 -fps_mode cfr \
  -t 5 "$recording_dir/preflight.mkv"
```

Always include `-vf setpts=PTS-STARTPTS` (and `-r 60 -fps_mode cfr` when feeding
`render-recording.mjs --expected-fps 60`): raw `avfoundation` streams otherwise
emit a huge uptime `start_time` and `1000k`/`30000/1` timebase that
`render-recording.mjs` rejects.
This is a preflight recipe, not a guarantee that each host supports its requested format and rate.
Inspect FFmpeg's input log for the actual pixel format, dimensions, and timestamps.
If the device substitutes a different pixel format (such as `uyvy422`), account for that conversion before calling the master lossless RGB.
Use the platform's existing screen-recording permission flow when required.

Run a continuously moving cursor or frame counter during preflight.
Verify its cadence before recording the full flow. Remove the five-second limit for the actual take.
Spawn FFmpeg from Node/Python (not shell `&` + `kill -INT`) and stop it cleanly by writing `q\n` to stdin (when stdin is piped) or sending `SIGINT` from `child_process.spawn`.

`ultrafast` reduces encoder load. With CRF 0, it changes compression efficiency rather than lossless reconstruction.
Keep the lossless master when needed. Create a browser- and GitHub-PR-compatible 60 fps MP4 delivery copy (note: never use `-fps_mode passthrough` on `1/1000` VFR sources like `scrcpy`, which emits H.264 `High@L6.2` / `r_frame_rate=2000/1` that browsers refuse to play, and keep PR MP4s under GitHub's **10 MiB** attachment limit using `-crf 18`, raising CRF to `20–22` if needed):

```sh
ffmpeg -y -i "$recording_dir/master.mkv" \
  -vf "setsar=1,scale=trunc(iw/2)*2:trunc(ih/2)*2" \
  -c:v libx264 -profile:v high -level:v 5.1 \
  -crf 18 -preset medium -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -r 60 -fps_mode cfr -movflags +faststart \
  "$recording_dir/delivery.mp4"
```

This delivery copy is lossy. Do not describe it as the lossless master.
For labels, crops, redactions, or joins, work from the master and avoid repeated lossy exports.
Keep the original capture when the built-in recorder already contains all required labels and effects.

Sources: [AVFoundation input](https://ffmpeg.org/ffmpeg-devices.html#avfoundation),
[libx264 and libx264rgb](https://ffmpeg.org/ffmpeg-codecs.html#libx264_002c-libx264rgb),
[ScreenCaptureKit capture](https://developer.apple.com/documentation/screencapturekit/capturing-screen-content-in-macos).

## Verify the actual output

One command confirms the stream and decodes the entire file:

```sh
node "$skill_dir/scripts/verify.mjs" --video "$video" [--receipt "$recording_dir/receipt.json"]
```

For the built-in recorder, `capturedFrames` counts received captures, including
the initial screenshot. `frames` counts encoded output frames, which can repeat
the latest capture. A low ratio can reflect static pauses or sparse capture
delivery. It does not establish that the application failed to paint.
See the [recorder implementation](https://github.com/vercel-labs/agent-browser/blob/v0.38.2/cli/src/native/recording.rs).

Compare a moving interval with the visible application before attributing
stutter to rendering. Scroll events and `requestAnimationFrame` callbacks show
input or animation progress; they do not prove captured visual updates.
If the page recorder misses motion, use an available native window recorder
while retaining agent-browser input and the live overlay.

Frame timestamp deltas (`ffprobe -show_frames ... best_effort_timestamp_time`)
are informational only: the muxer writes them, so they cannot prove that the
application painted at 60 fps. `verify.mjs --cadence` summarizes them; never
present them as native-cadence proof.

For evidence tier or suspected capture stutter, inspect sustained cursor movement at
original resolution. Extract frames without interpolation or rate conversion:

```sh
mkdir -p "$recording_dir/motion-frames"
ffmpeg -ss "$motion_start" -i "$video" -t 0.7 \
  -fps_mode passthrough "$recording_dir/motion-frames/%04d.png"
```

Track the cursor hotspot between consecutive frames, and inspect the click
effect for hotspot drift, duplicate pointers, and abrupt scale changes.
Delete temporary frame-extraction folders such as `motion-frames/` immediately
after inspection, while retaining the latest passing unlabeled raw capture and
event timeline JSON until PR merge or session archival for fast re-compositing.
For post-composited cursors, also inspect a continuously changing area of the
original application capture; overlay motion alone cannot prove source cadence.
Do not count compression noise, blinking carets, or unrelated animations as
cursor movement.

Never use output `-r 60`, an `fps` filter, or motion interpolation as proof of
native capture cadence.
