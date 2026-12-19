# Remote Desktop Verification and Recording

Use this reference during Track 4 of `$deskfleet-cross-os-e2e` to probe native desktop capabilities, recover cleanly from stuck peers, generate live desktop motion across all three OSes, verify all six directed streaming + input pairs, and visually audit every delivered video.

## 1. Capability preflight via `deskfleet.node`

Before opening any WebRTC remote desktop session, probe the **Release-built** `deskfleet.node` on each OS inside the same desktop session environment that Electron uses:

- **Linux**: `DISPLAY=:99`, `XDG_SESSION_TYPE=x11`, `WAYLAND_DISPLAY` unset.
- **Windows**: Inside Console Session 1 (via an Interactive Scheduled Task—never over bare Win32-OpenSSH).
- **macOS**: Inside the logged-in Tart VM GUI session.

Confirm all three fields are healthy:

- `desktopSupported: true`
- `captureDisplays`: at least one display with expected non-zero width and height.
- `supportedVideoCodecs`: non-empty list (for example `["h264"]` on Linux X11 with `x264enc`; `["h264", "h265"]` or `["h264", "h265", "av1"]` on macOS VideoToolbox and Windows Hyper-V GPU-P).

If Windows returns empty codecs or fails `D3D11CreateDevice` (`0x887A0004`), re-check GPU-P driver sync and VC++ x64 DLLs in `$rc-cross-os-lab`'s `references/windows-hyperv-vk.md`.

## 2. Six-pair directed remote desktop matrix

Verify all six directed pairs (not just three one-way samples), confirming both live video motion and remote input injection:

| Viewer | Target host | Expected host encoder | Viewer decode notes |
| --- | --- | --- | --- |
| Linux | macOS | Apple VideoToolbox (`h264`/`h265`) | Set `DESKFLEET_VIEWER_DECODER=software` on GPU-less Linux containers |
| Linux | Windows | Hyper-V GPU-P (`h264`/`h265`/`av1`) | Set `DESKFLEET_VIEWER_DECODER=software` on GPU-less Linux containers |
| macOS | Linux | GStreamer `x264enc` (`h264`) | Hardware decode via VideoToolbox |
| macOS | Windows | Hyper-V GPU-P (`h264`/`h265`/`av1`) | Hardware decode via VideoToolbox |
| Windows | Linux | GStreamer `x264enc` (`h264`) | Hardware decode via GPU-P |
| Windows | macOS | Apple VideoToolbox (`h264`/`h265`) | Hardware decode via GPU-P |

### Remote input delivery assertion

Passive video playback alone does not prove remote control works. For each pair:

1. Focus an interactive window on the target desktop (for example, a scratch editor, terminal prompt, or input-echo window) by sending a pointer click through the remote desktop viewport.
2. Send a deterministic keyboard marker (for example `echo "deskfleet-input-<VIEWER>-to-<TARGET>"` or typing a unique token into an active text buffer) through the viewer.
3. Verify inside the target OS (or visibly on the captured stream) that the pointer move/click and typed marker actually arrived on the target desktop.

## 3. Avoiding and recovering from `Cannot release the previous native desktop peer`

### Cause

Killing a viewer client abruptly (`pkill`, closing the container/tunnel without disconnecting) or abandoning a half-closed WebRTC session can leave the native desktop peer slot locked on the host or viewer side. Subsequent connection attempts fail with:

```text
Cannot release the previous native desktop peer
```

### Prevention and clean recovery

1. **Always disconnect gracefully**: Click **Disconnect** (or close the remote desktop tab/panel via CDP) and wait for the session state to return to idle before switching target pairs or stopping Electron.
2. **Recovering a locked peer**:
   - Close the viewer's remote desktop view cleanly.
   - Restart the affected host's DeskFleet Electron/daemon process cleanly (keep its `DESKFLEET_DAEMON_DIRECTORY` intact so enrollment persists).
   - Wait until the host returns to `online` in the fleet list, then reconnect.

## 4. Driving real live desktop motion on each OS

A static wallpaper does not prove live WebRTC streaming (`0 fps` stalls look identical to a crisp idle screen). Before recording any pair, start unambiguous live motion on the **target host desktop**:

- **Linux (X11)**: Open two visible `xterm` windows on `DISPLAY=:99` (for example, one running a sub-second timestamp ticker and another showing live system/window activity):
  ```sh
  unset WAYLAND_DISPLAY
  export DISPLAY=:99
  nohup xterm -geometry 70x16+40+40 -title "Linux Ticker" \
    -e sh -c 'i=0; while true; do i=$((i+1)); printf "[%04d] %s\n" "$i" "$(date +%H:%M:%S.%3N)"; sleep 0.25; done' \
    >/dev/null 2>&1 </dev/null &
  nohup xterm -geometry 70x16+560+260 -title "Linux Host" \
    -e sh -c 'uname -a; echo "DISPLAY=$DISPLAY"; while true; do date +%s.%N; sleep 0.5; done' \
    >/dev/null 2>&1 </dev/null &
  ```
- **Windows (Hyper-V VM)**: Do **not** start the visible console via `rc-kube` directly (`rc-kube` sets `CREATE_NO_WINDOW`, hiding the window completely). Launch a visible console/GUI ticker through a one-shot Interactive Scheduled Task in Console Session 1 (see `$rc-cross-os-lab` `references/windows-hyperv-vk.md`).
- **macOS (Tart VM)**: Confirm via `CGWindowListCopyWindowInfo` that no `UserNotificationCenter` alert overlaps the desktop (see `$rc-cross-os-lab` `references/macos-tart-vk.md`), then open a visible Terminal window running a live timestamp loop.

## 5. Transcoding, `verify.mjs`, and 2×2 contact-sheet audit

Preserve each raw capture, then produce a universally playable H.264 compatibility copy (`yuv420p`, 30 fps, `+faststart`):

```sh
ffmpeg -y -i "<RAW_CAPTURE>" \
  -c:v libx264 -pix_fmt yuv420p -r 30 -crf 20 -preset medium -movflags +faststart \
  "<OUT_DIR>/<PAIR_NAME>.mp4"
```

### Step 1: Automated verification with `$screen-recording`

Run `scripts/verify.mjs` from `$screen-recording` on the output video (passing `--receipt` when checking the raw browser/agent-browser take):

```sh
node "<SCREEN_RECORDING_SKILL_DIR>/scripts/verify.mjs" \
  --video "<OUT_DIR>/<PAIR_NAME>.mp4"
```

### Step 2: Mandatory 2×2 contact-sheet visual inspection

`verify.mjs` proves stream integrity and full decoding, **not** visual correctness. Always extract a 2×2 contact sheet across the recording and inspect it visually before delivery:

```sh
DURATION="$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "<OUT_DIR>/<PAIR_NAME>.mp4")"
ffmpeg -y -i "<OUT_DIR>/<PAIR_NAME>.mp4" \
  -vf "select='isnan(prev_selected_t)+gte(t-prev_selected_t,${DURATION}/4.2)',scale=640:-1,tile=2x2" \
  -frames:v 1 -vsync vfr \
  "<OUT_DIR>/<PAIR_NAME>-contact.png"
```

Open `<OUT_DIR>/<PAIR_NAME>-contact.png` and verify every criterion explicitly:

1. **Motion advances across panels**: The host ticker timestamp or UI state visibly changes between top-left, top-right, bottom-left, and bottom-right tiles (excludes `0 fps` frozen frames).
2. **Real remote desktop content renders**: No solid black frame, blank canvas, or stuck `Connecting...` / `Reconnecting...` banner.
3. **Unobstructed frame**: No OS permission alert (`UserNotificationCenter`, Windows UAC, or stray system modal) covers the remote desktop viewport.

If any check fails, fix the underlying capture/streaming issue and re-record rather than shipping a defective take.

### Step 3: Deliver with valid CommonMark `file://` links

Include clickable CommonMark `file://` links for every video and contact sheet (percent-encoding spaces or wrapping in angle brackets `<file:///...>`), alongside the capability probe summary, 6-pair matrix pass/fail status (streaming + input), and any workarounds applied.
