---
name: deskfleet-cross-os-e2e
description: Run end-to-end DeskFleet cross-OS verification across Linux, macOS, and Windows rc workspaces using a self-hosted backend, Coturn TURN server, and isolated Electron clients for full-mesh remote terminal and bidirectional remote desktop testing with verified video evidence. Use when testing multi-OS DeskFleet desktop clients end-to-end in isolated sandboxes. Do not use for physical iOS or mobile Web testing against a production or staging backend (use $deskfleet-device-testing instead), and do not use for login-free deterministic UI component previews or styling (use $deskfleet-ui-showcase instead).
---

# DeskFleet Cross-OS E2E Testing

Deploy a self-hosted DeskFleet stack (backend, Postgres, Valkey, and Coturn TURN) alongside isolated Linux, macOS, and Windows Electron clients on `rc` workspaces, then verify full-mesh remote terminals and bidirectional remote desktop streaming with visual evidence.

## Skill composition

This skill orchestrates three companion skills rather than duplicating their mechanics:

- **`$rc-cross-os-lab`**: Provision, configure, and clean up the desktop-class Linux X11 container, Windows Hyper-V VM (with GPU-P), and macOS Tart VM workspaces.
- **`$needy-remote-command`**: Discover runners dynamically (`needy runner ls -o json`), run remote commands (`-n -T`), manage detached processes (`-d`), and transfer logs or recordings (`needy fs cp`).
- **`$screen-recording`**: Apply recording quality checks, compatibility transcoding, and `scripts/verify.mjs` verification.

## Non-negotiable invariants

1. **Never disturb the user's installed DeskFleet app or dirty the application checkout**: Never kill or modify the user's local DeskFleet app bundle or its data directories (`~/.deskfleet`, `~/.local/share/deskfleet`, `~/Library/Application Support/deskfleet`). Isolate every test client profile and daemon state in dedicated scratch directories and keep all scripts, patched libraries, and recordings outside the repository checkout.
2. **Expose the self-hosted backend and TURN through loopback TCP relays**: Route every OS client to the self-hosted backend and Coturn TURN server via container or host loopback TCP relays (`127.0.0.1:<PORT>`). Avoid direct cross-subnet or hairpin-NAT endpoints that fail inconsistently across Linux containers, Hyper-V VMs, and Tart VMs.
3. **Require capability probes, live bidirectional streaming, and contact-sheet inspection**: Remote desktop acceptance requires all three: (a) a `deskfleet.node` capability probe confirming `desktopSupported`, `captureDisplays`, and `supportedVideoCodecs`, (b) live bidirectional WebRTC streaming across all OS pairs, and (c) **manual visual inspection of an extracted frame contact sheet** in addition to `verify.mjs`. Never ship a recording based solely on `verify.mjs` decode success—explicitly confirm there is no `0 fps` frozen stream, black screen, "Reconnecting..." state, or OS modal blocking the frame.
4. **Deliver videos and screenshots with valid CommonMark `file://` links**: Format every delivered artifact path as a valid CommonMark `file://` link (percent-encoding spaces or wrapping in `<file:///...>`) so DeskFleet renders inline previews cleanly.

## Track 1: Self-hosted DeskFleet backend, database, Coturn TURN, and loopback relays

1. **Start isolated stateful services** on the control-plane or test host (via `$needy-remote-command` in a task-owned scratch directory):
   - **Postgres** and **Valkey** bound to dedicated test ports (never reusing production databases or volumes).
   - **Coturn TURN** configured with static or shared-secret credentials (`<TURN_USER>`, `<TURN_PASS>` or `<TURN_SECRET>`) and explicit relay port range.
   - **DeskFleet backend** pointed at the test Postgres, Valkey, and TURN configuration, listening on `<BACKEND_PORT>`.
2. **Verify backend health** before launching clients:
   ```sh
   curl -fsS http://127.0.0.1:<BACKEND_PORT>/api/auth/config
   ```
3. **Establish loopback TCP relays for every OS workspace**:
   - **Linux workspace**: Forward `<BACKEND_PORT>` and `<TURN_PORT>` into the Pod or container loopback (`127.0.0.1`).
   - **Windows Hyper-V VM & macOS Tart VM**: Run detached `ssh -N -R` (or host-side loopback relay / `socat`) tunnels via `needy proc exec -d -n -T` so each guest sees the backend at `http://127.0.0.1:<BACKEND_PORT>` and TURN consistently.
   - Smoke-test `curl -fsS http://127.0.0.1:<BACKEND_PORT>/api/auth/config` from inside each of the three OS workspaces before starting Electron.

## Track 2: Three-OS Electron clients, CDP tunnels, and enrollment

1. **Provision all three graphical workspaces** using `$rc-cross-os-lab`:
   - Linux X11 desktop (`Xvfb :99`, `openbox`, `tint2`, `DISPLAY=:99`, `XDG_SESSION_TYPE=x11`, `unset WAYLAND_DISPLAY`).
   - Windows Hyper-V VM with Interactive Session 1 Task Scheduler hosting and GPU-P enabled.
   - macOS Tart VM (`MacOSVK`) with a clean window stack (no `UserNotificationCenter` overlay).
2. **Back up existing workspace/PVC DeskFleet config** before starting isolated test clients so any pre-existing state can be restored during cleanup.
3. **Apply Linux runtime workarounds before launching Electron**:
   - Read [Linux Electron and libx264 troubleshooting](references/linux-electron-x264-troubleshooting.md) if the Linux container runs a distro whose `libx264` triggers Chromium PartitionAlloc's `PA_CHECK(alignment <= 1 MiB)` `SIGTRAP` on `Connect`, or if a GPU-less Linux container needs `DESKFLEET_VIEWER_DECODER=software` to decode remote streams from macOS/Windows.
4. **Launch isolated Electron clients with CDP enabled** (`--remote-debugging-port=<CDP_PORT>`):
   - Isolate daemon and profile storage (`DESKFLEET_DAEMON_DIRECTORY=<SCRATCH_DIR>/daemon`, `--user-data-dir=<SCRATCH_DIR>/profile`).
   - Point each client at `http://127.0.0.1:<BACKEND_PORT>`.
   - On Windows, launch via an Interactive Scheduled Task in Console Session 1 (never as an SSH child process).
5. **Tunnel CDP ports and auto-enroll all three machines**:
   - Forward each guest's `<CDP_PORT>` to distinct local ports (`<LINUX_CDP_PORT>`, `<MACOS_CDP_PORT>`, `<WIN_CDP_PORT>`).
   - Sign in or register a test account on the self-hosted backend, create or select `<TEAM_ID>`, enroll all three machines (`linux-ws`, `macos-ws`, `windows-ws`), and confirm all three appear online with matching `machineId`s.

## Track 3: Six-pair remote terminal matrix

Verify full-mesh remote PTY connectivity across all six directed pairs before moving to remote desktop:

| Viewer | Target | Verification command |
| --- | --- | --- |
| Linux | macOS | `echo "hello world"` |
| Linux | Windows | `echo "hello world"` |
| macOS | Linux | `echo "hello world"` |
| macOS | Windows | `echo "hello world"` |
| Windows | Linux | `echo "hello world"` |
| Windows | macOS | `echo "hello world"` |

For each pair:

1. Drive the viewer client via CDP to open the target machine's remote terminal view and wait for the shell prompt to attach.
2. Send `echo "hello world"` (optionally paired with a host identifier such as `hostname`) and assert the exact output appears in the terminal DOM/buffer.
3. Close the terminal session cleanly before advancing to the next pair.

## Track 4: Bidirectional cross-OS remote desktop verification and recording

Read [Remote desktop verification and recording](references/remote-desktop-verification.md) before starting captures. Execute in order:

1. **Run the `deskfleet.node` capability probe on all three hosts**: Confirm `desktopSupported: true`, non-empty `captureDisplays`, and expected `supportedVideoCodecs` (`h264`, and `h265`/`av1` where hardware GPU-P or Apple VideoToolbox is present).
2. **Start live visual motion on each host desktop**:
   - Linux: launch visible `xterm` windows on `DISPLAY=:99` running a live sub-second ticker.
   - Windows: launch a visible console/GUI ticker via an Interactive Scheduled Task (avoiding `rc-kube`'s `CREATE_NO_WINDOW`).
   - macOS: confirm `CGWindowListCopyWindowInfo` shows no `UserNotificationCenter` overlay, then run a visible terminal/window ticker.
3. **Verify bidirectional remote desktop streaming across all three OS pairs**:
   - Connect cleanly, verify live frame updates and input response, and **always disconnect cleanly** before closing a viewer or switching pairs to avoid `Cannot release the previous native desktop peer`.
   - If a Linux host crashes on `Connect` with `trap int3` in `input:src`, or a Linux viewer reports `No common native desktop video codec is available`, follow [Linux Electron and libx264 troubleshooting](references/linux-electron-x264-troubleshooting.md).
4. **Transcode, verify, and visually inspect every deliverable**:
   - Encode recordings to H.264 `yuv420p` 30 fps with `+faststart`, validate with `$screen-recording`'s `scripts/verify.mjs`, extract a 2×2 contact sheet, and visually inspect the contact sheet before delivering.
   - Report passed matrix pairs, capability probe results, defects/workarounds used, and clickable CommonMark `file://` links to each video and contact sheet.

## Cleanup checklist

Before finishing—even if a test pair fails—clean up completely:

1. Disconnect every active remote desktop and remote terminal session cleanly via UI/CDP before terminating Electron clients.
2. Stop all isolated Electron clients, self-hosted DeskFleet backend, Postgres, Valkey, Coturn TURN processes, and detached loopback/CDP tunnels (`needy proc kill <PROCESS_ID>`, verified via `needy proc ls`).
3. Restore any backed-up workspace or PVC DeskFleet configs and delete temporary profiles, patched `libx264` directories, and scratch captures on remote runners.
4. Run `$rc-cross-os-lab`'s cleanup checklist for any temporary `Workspace`, Pod, Hyper-V VM, or Tart VM created for this run.
5. Verify that no DeskFleet application checkout was modified (`git status --short`) and the user's installed DeskFleet app remains untouched.
