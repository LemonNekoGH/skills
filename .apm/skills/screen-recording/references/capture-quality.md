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

## Isolated macOS & simulator capture (no personal host display capture)

**Never capture the user's live personal macOS display** with `ffmpeg -f avfoundation`,
host `screencapture`, or host `ScreenCaptureKit`—even with tight cropping or
background blur redaction. Always isolate the capture surface:

- **macOS desktop / Electron / OS UI (Dock, Menu Bar, dialogs, Finder):** run
  inside an isolated `rc` macOS Tart VM (`$rc-cross-os-lab`) and capture the VM
  framebuffer via `tart run --vnc-experimental` + bundled
  `scripts/tart-vnc-record.mjs`.
- **iOS Simulator:** capture the isolated simulator framebuffer directly with
  Apple's official `xcrun simctl io <udid> recordVideo --codec=hevc` (or
  `--codec=h264`), then normalize to 60 fps CFR with
  `render-recording.mjs --normalize` or `compose-side-by-side.mjs --normalize`.

### Safe non-interactive recorder lifecycle

**Never launch any recorder (`simctl`, `scrcpy`, `ffmpeg`, `tart-vnc-record.mjs`)
with shell `&` and stop it with `kill -INT` inside a non-interactive shell
(`zsh -lc` / `sh -c`)**: POSIX non-interactive shells set `SIGINT` to `SIG_IGN`
for background `&` jobs, causing `kill -INT "$pid" && wait "$pid"` to hang
indefinitely. Instead, pass an explicit time limit (`scrcpy --time-limit`,
`tart-vnc-record.mjs --duration`) or spawn from Node/Python
`child_process.spawn` (which restores default signal handling) and send `SIGINT`
(or write `q\n` to FFmpeg stdin):

```js
// Safe non-interactive recorder lifecycle in Node.js (never use shell `&` + `kill -INT`)
const rec = spawn('xcrun', ['simctl', 'io', udid, 'recordVideo', '--codec=hevc', outMov], { stdio: 'inherit' });
// Wait for "Recording started", run scripted actions...
rec.kill('SIGINT');
await new Promise(resolve => rec.once('close', resolve));
```

### Converting masters and VFR sources to GitHub-PR MP4

Keep the lossless master when needed (for example, `libx264rgb -crf 0 -preset ultrafast`
captured inside an isolated `rc` VM). Create a browser- and GitHub-PR-compatible
60 fps MP4 delivery copy (note: never use `-fps_mode passthrough` on `1/1000`
VFR sources like `scrcpy` or `simctl io recordVideo`, which can emit H.264
`High@L6.2` / `r_frame_rate=2000/1` that browsers refuse to play, and keep PR
MP4s under GitHub's **10 MiB** attachment limit using `-crf 18`, raising CRF to
`20–22` if needed):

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
For labels, crops, or joins, work from the raw/master capture and avoid repeated lossy exports.
Keep the original capture when the built-in recorder already contains all required labels and effects.

Sources: [libx264 and libx264rgb](https://ffmpeg.org/ffmpeg-codecs.html#libx264_002c-libx264rgb),
[simctl simulator recording](https://developer.apple.com/videos/play/wwdc2020/10647/).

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
If the headless page recorder misses motion and you need a native desktop
recorder, run the headed browser inside an isolated `rc` VM/container (never on
the user's personal host display) while retaining `agent-browser` input and the
live overlay.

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
