# Presentation and event timing

Use the live helper for browser recordings; this reference is the
post-composite path and browser recordings do not need it. For native/device
captures without a suitable live overlay, composite the same presentation with
`scripts/render-recording.mjs`.
The renderer uses the Node.js standard library and FFmpeg/ffprobe with `drawtext`, `ass`, and `libx264rgb`. It requires no npm packages.
It automatically probes `--ffmpeg` / `FFMPEG_BIN` first, then **every** `ffmpeg` executable along `PATH` (in `PATH` order, so Nix binaries like `/run/current-system/sw/bin/ffmpeg` behind a stripped Homebrew `ffmpeg` are found automatically), and falls back to `/run/current-system/sw/bin/ffmpeg`, `~/.nix-profile/bin/ffmpeg`, `/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg`, and `/usr/local/opt/ffmpeg-full/bin/ffmpeg` (paired with sibling `ffprobe`, or `FFPROBE_BIN` when set).
When `--font` is omitted, it auto-resolves a platform font (selecting CJK fonts when step text contains CJK glyphs, and crisp bold sans-serif fonts for English/ASCII labels) so `drawtext` never fails with Fontconfig errors.
It sends no input.
It keeps source cadence and copies source audio into a new lossless RGB-encoded MKV.
This preserves the decoded capture during compositing; it cannot restore detail lost by a device encoder.
The bundled compositor targets SDR, 8-bit recordings. Use a compatible high-bit-depth workflow for HDR sources instead of silently reducing them.

## Collect real events

Record the target, capture dimensions, input coordinate space, scale, crop origin, rotation, and capture-start synchronization marker.
Map each input position to source video pixels before writing the timeline.
For a mirrored device, account for the content rectangle and letterboxing; host window coordinates are not device coordinates.
Confirm the mapping at several observed targets, including near the edges.

Use a monotonic clock for local action intervals and align it to the recorder's presentation timestamps with a visible synchronization event.
For remote hosts, align clocks or correlate a marker in the captured frames. Auv trace timestamps use wall-clock time; do not assume they equal recorder time or the local tool-return time.
Log input dispatch and observed state changes separately. Align a click effect to the real press/tap frame, not the later tool completion receipt.

Before input, calculate travel duration using the formula in SKILL.md and allow that interval before clicking.
On a touch interface, show only a presentation cursor during the interval, then send the real tap at the target.
For post-composited pointer travel, record the actual reserved interval. Do not compress idle time or move the click backward to fit an ideal animation. To shorten a wait in a finished take, speed up that segment with `scripts/speed.mjs` (see SKILL.md), which marks it with `×N`.
When the actual cursor path itself matters, retain its measured path or use the live recording; the endpoint-based renderer is an illustrative presentation path.
Keep the unmodified capture and event log alongside the presentation output.

## Timeline format

All coordinates are source video pixels; `t` is seconds from the first video frame. Normalize rotation and timestamp origin before mapping events.
`logical_scale` is captured pixels per logical display unit, independent of the input-to-video coordinate transform.
For an Android recording at native resolution, derive it from the effective display density divided by 160; account for any capture scaling. For desktop/Simulator captures, use the observed backing scale and capture transform.
ADB tap coordinates can match scrcpy pixels on a high-density phone while `logical_scale` is still greater than 1. Use 1 only for a confirmed 1× presentation scale.
Events must be chronological. Moves cannot overlap or jump between endpoints. Clicks must occur after the approach and match its endpoint.

```json
{
  "logical_scale": 1,
  "initial_pointer": [24, 24],
  "events": [
    {"type": "step", "t": 0, "text": "打开设置"},
    {"type": "move", "t": 0.5, "duration_ms": 650, "from": [24, 24], "to": [400, 200]},
    {"type": "click", "t": 1.2, "at": [400, 200]},
    {"type": "step", "t": 1.8, "text": "已显示设置页面"}
  ]
}
```

This is a schema example, not an event log to reuse. Replace positions and timestamps with recorded values.
`duration_ms` is the actual recorded approach interval; the renderer prints a recommended duration for comparison but does not retime evidence.
`initial_pointer` defaults to the first move's origin; click-only timelines require it explicitly.
Each step persists until the next step or the end. An empty `text` clears the label.
Use short labels that fit the captured frame; if a top label covers a target, choose a live layout or reserve a suitable caption area before capture.

## Render and inspect

```sh
# Preferred PR acceptance pattern: external --top-bar (never covers app UI) + direct 60 fps PR MP4
node "$skill_dir/scripts/render-recording.mjs" \
  --input "$recording_dir/raw.mkv" \
  --timeline "$recording_dir/events.json" \
  --output "$recording_dir/master.mkv" \
  --top-bar 72 \
  --mp4 "$recording_dir/after.mp4" \
  --cursor-size 32 --hotspot-x 0 --hotspot-y 0 \
  [--font "$label_font"] [--overwrite]
```

- Both positional (`VIDEO TIMELINE OUTPUT.mkv`) and named (`--input`, `--timeline`, `--output`, `--mp4`) arguments are supported. Omit `--output` when you only need a GitHub-PR-ready 60 fps MP4 (`--mp4 FILE`) without keeping a permanent lossless master.
- Pass **`--normalize`** when rendering VFR or non-zero-`start_time` sources (such as `agent-browser` WebM/MP4 or raw `scrcpy` MKV) directly in one step: it normalizes to constant `--expected-fps` CFR at `t = 0` before compositing.
- **`--top-bar <px>`** pads a solid header bar (`--bg 0x0d1016`) above the source video without scaling, offsets click rings and cursor coordinates by `+topBar`, draws each wrapped line centered cleanly inside the bar, and auto-expands the bar height when 2×/3× `logical_scale` or wrapped lines require more vertical room so labels never overflow onto app UI. Without `--top-bar`, pass `--label-position bottom` if top UI would be obscured.
- Long step text automatically wraps on word/CJK boundaries to stay inside narrow portrait frames.
- By default, `render-recording.mjs` refuses to overwrite an existing output; pass `--overwrite` (or `-y`) to re-composite in place.
- Pass `--ffmpeg PATH` (or set `FFMPEG_BIN` / `FFPROBE_BIN`) to pin a specific FFmpeg/ffprobe binary.

Keep the latest passing unlabeled `raw.mkv` and `events.json` until the PR merges or the session is archived (do not auto-delete them after `verify.mjs` passes). If a label needs a language fix, wording tweak, or timing-offset adjustment, re-running `render-recording.mjs --overwrite` finishes in 5–15 seconds without restarting VMs, emulators, or servers.

Use mise-managed Node.js 20 or later where applicable.
Select an existing font with glyphs for the label language.
If Fontconfig selects a suitable font, `--font` is optional.
The cursor size and hotspot options use displayed video pixels. For a 2× capture, use size 64 and scale the hotspot accordingly; set `logical_scale` to 2 for labels, ring size, and duration calculations.
The packaged cursor hotspot remains `(0, 0)` at every scale.

The renderer defaults to `--expected-fps 60`. It rejects a different reported source average rather than resampling.
For a documented 59.94 fps or lower-rate fallback, pass the measured average explicitly and state that rate in delivery.
This metadata check does not prove true motion cadence or constant frame timing; inspect source and output frames using [Capture quality](capture-quality.md).
The renderer evaluates smooth motion at source frame times. It cannot make a 30 fps source genuinely 60 fps.

Inspect approach, press, ring expansion, and rebound frames for alignment. Verify labels, audio synchronization, frame count, timestamps, and full decoding.
Present the result as an annotated recording when effects were composited afterward.

## Normalize VFR captures & composite side-by-side

Device-native captures (`scrcpy`, `simctl io recordVideo`) are variable-frame-rate
and often have long keyframe intervals. Putting `-ss` before `-i` jumps to the
nearest keyframe instead of the requested offset. Use
`scripts/compose-side-by-side.mjs` (which shares `render-recording.mjs`'s
automatic `ffmpeg-full` resolution):

1. **Normalize each VFR capture to constant 60 fps with frame-accurate trim** (`--duration` is optional and auto-probed from input duration minus `--trim-start` when omitted):
   ```sh
   node "$skill_dir/scripts/compose-side-by-side.mjs" --normalize \
     --input "$recording_dir/android-raw.mkv" \
     --output "$recording_dir/android-60.mkv" \
     --trim-start 1.05 [--duration 13.6] --fps 60 --overwrite
   ```
2. **Render per-device pointers and click rings in each device's native pixel space**
   using `scripts/render-recording.mjs` (omit `step` events here so step banners
   are not duplicated across two narrow panels).
3. **Assemble 2, 3, or N panels side-by-side preserving exact native aspect ratios (`setsar=1`)**
   with a dedicated top bar for unified step labels and optional bottom device captions.
   Do **not** stitch wide desktop/landscape `Before` and `After` recordings horizontally—by default `compose-side-by-side.mjs` rejects canvases wider than `2560 px` or aspect ratio `> 2.2:1` so wide comparisons are delivered as separate readable MP4s (pass `--allow-wide` only for simultaneous cross-device lockstep):
   ```sh
   # 2-panel (--left/--right) or N-panel (repeatable --panel / --panel-label, e.g. iOS + Android + HarmonyOS)
   node "$skill_dir/scripts/compose-side-by-side.mjs" \
     --panel "$recording_dir/ios-ptr.mkv" --panel-label "iOS Simulator · iPhone 17" \
     --panel "$recording_dir/android-ptr.mkv" --panel-label "Android Emulator · Pixel 8 API 35" \
     --panel "$recording_dir/ohos-ptr.mkv" --panel-label "HarmonyOS · Emulator" \
     --output "$recording_dir/sbs-unlabeled.mkv" --overwrite
   ```
4. **Render unified step labels onto the side-by-side canvas** with
   `scripts/render-recording.mjs` (steps-only timeline, no `initial_pointer`,
   and **do not pass `--top-bar`** because `compose-side-by-side.mjs` already
   reserved its 96 px top bar; pass `--mp4` for GitHub-PR-ready H.264
   `High@L5.1` `bt709` `yuv420p` `+faststart` output).

Sources: [FFmpeg overlay/drawtext/ASS filters](https://ffmpeg.org/ffmpeg-filters.html), [auv trace clock](https://github.com/moeru-ai/auv/blob/989d60d929c0aee442bd27bbf4a58c53dee38e38/crates/auv-tracing/src/dispatch.rs).
