---
name: deskfleet-cross-os-e2e
description: DeskFleet-specific T4 cross-OS test harness. Deploy a self-hosted DeskFleet stack (backend, Postgres, Valkey, Coturn TURN) and isolated Linux, macOS, and Windows Electron clients on rc workspaces for full-mesh remote terminal and 6-pair bidirectional remote desktop E2E testing. Normally invoked automatically by $e2e-acceptance for DeskFleet cross-OS/multi-machine changes, or directly for full 6-pair DeskFleet regression suites. Do not use for physical iOS or mobile Web testing against a production/staging backend (use $deskfleet-device-testing), and do not use for login-free deterministic UI previews (use $deskfleet-ui-showcase).
---

# DeskFleet Cross-OS E2E Testing

Deploy a self-hosted DeskFleet stack (backend, Postgres, Valkey, and Coturn TURN) alongside isolated Linux, macOS, and Windows Electron clients on `rc` workspaces, then verify full-mesh remote terminals and all six directed remote desktop streams with visual evidence.

## Skill composition

This skill is DeskFleet's **T4 multi-OS test harness** and orchestrates
companion skills rather than duplicating their mechanics:

- **`$e2e-acceptance`**: Follow its universal acceptance rules for Before/After
  symmetry, English UI and post-composited top-bar step labels, 60 fps
  GitHub-PR-ready MP4 delivery, zero-idle cleanup, and mandatory timing analysis.
- **`$rc-cross-os-lab`**: Provision, configure, and clean up the pre-built Linux X11 container, Windows Hyper-V VM (with GPU-P), and macOS Tart VM workspaces.
- **`$needy-remote-command`**: Discover runners dynamically (`needy runner ls -o json`), run remote commands (`-n -T`), manage detached processes (`-d`), and transfer artifacts or recordings (`needy fs cp`).
- **`$fleet-remote-dev`** (when available): Offload cross-OS Release builds for Linux (`amd64`/`arm64`), macOS (`arm64`), and Windows (`amd64`).
- **`$screen-recording`**: Capture (`tart-vnc-record.mjs`, `ximagesrc`, DXGI/WGC), post-composite (`render-recording.mjs --top-bar`, `compose-side-by-side.mjs`), and verify (`scripts/verify.mjs`).

## Non-negotiable invariants

1. **Never disturb the user's installed DeskFleet app or dirty the application checkout**: Never kill or modify the user's local DeskFleet app bundle or its data directories (`~/.deskfleet`, `~/.local/share/deskfleet`, `~/Library/Application Support/deskfleet`). Isolate every test client profile and daemon state in dedicated scratch directories and keep all scripts, patched libraries, and recordings outside the repository checkout. On macOS Tart VMs, always place `<SCRATCH_DIR>` under VM-local `/tmp` (never on VirtioFS-mounted Workspace home directories, where `AF_UNIX bind()` fails with `EOPNOTSUPP`).
2. **Always build Release native addons for remote desktop tests**: Build `deskfleet.node` in Release mode (`mise run native:release` or `mise run ci:desktop-build`). Debug Rust builds drop remote desktop throughput to ~11 fps and invalidate streaming benchmarks.
3. **Match TURN transport to your relay topology**: `ssh -N -R` forwards **TCP only** (never UDP). If workspaces reach Coturn through loopback TCP relays (`127.0.0.1:<TURN_PORT>`), start Coturn with `--allow-loopback-peers` and `--external-ip=127.0.0.1` and include `turn:127.0.0.1:<TURN_PORT>?transport=tcp` in `DESKFLEET_TURN_URLS` (DeskFleet's default development config uses `transport=udp`). Otherwise expose Coturn on a shared overlay network reachable over both UDP and TCP.
4. **Require capability probes, live 6-pair streaming + input checks, and contact-sheet inspection**: Remote desktop acceptance requires: (a) a `deskfleet.node` capability probe confirming `desktopSupported`, `captureDisplays`, and `supportedVideoCodecs`, (b) live bidirectional WebRTC streaming **and verified remote input delivery** across all six directed OS pairs, and (c) **manual visual inspection of an extracted frame contact sheet** in addition to `verify.mjs`. Never ship a recording based solely on `verify.mjs` decode success—explicitly confirm there is no `0 fps` frozen stream, black screen, `Reconnecting...` state, or OS modal blocking the frame.
5. **Deliver videos and screenshots with valid CommonMark `file://` links**: Format every delivered artifact path as a valid CommonMark `file://` link (percent-encoding spaces or wrapping in `<file:///...>`) so DeskFleet renders inline previews cleanly.

## Track 1: Self-hosted DeskFleet backend, database, Coturn TURN, and relays

1. **Start isolated stateful services** on a chosen test host (in a task-owned scratch directory or via an isolated container stack—never reusing production databases or volumes):
   - **Postgres** and **Valkey** bound to dedicated test ports.
   - **Coturn TURN** configured with `--use-auth-secret --static-auth-secret=<TURN_SECRET>`, `--realm=deskfleet.local`, explicit relay port range (`--min-port` / `--max-port`), and—when using loopback TCP relays—`--allow-loopback-peers` and `--external-ip=127.0.0.1`.
   - **DeskFleet backend** (`deskfleet-server`) listening on `<BACKEND_PORT>` with:
     - `DESKFLEET_DEPLOYMENT_MODE=self-hosted`
     - `DESKFLEET_PUBLIC_URL=http://127.0.0.1:<BACKEND_PORT>`
     - `DESKFLEET_MAIL_DIRECTORY=<SCRATCH_DIR>/mail` (writes verification/magic-link emails to disk without external SMTP)
     - `DESKFLEET_TURN_URLS=turn:127.0.0.1:<TURN_PORT>?transport=tcp` (add `?transport=udp` when UDP is directly reachable) and `DESKFLEET_TURN_SECRET=<TURN_SECRET>`
2. **Seed a verified test admin account** so automated login does not hit interactive email or captcha gates:
   ```sh
   DATABASE_URL="<TEST_DATABASE_URL>" cargo run -p deskfleet-server --locked -- dev-seed
   # Or via mise when using the repo's local dev stack:
   DATABASE_URL="<TEST_DATABASE_URL>" mise run dev:seed
   ```
3. **Verify backend health** before launching clients:
   ```sh
   curl -fsS http://127.0.0.1:<BACKEND_PORT>/api/auth/config
   ```
4. **Establish backend and TURN relays for every OS workspace**:
   - **Multi-host note**: Workspaces often live on different physical hosts (for example, macOS + Linux `arm64` on one host and Windows Hyper-V + Linux `amd64` on another). If a workspace's host is not the backend host, bridge `<BACKEND_PORT>` and `<TURN_PORT>` to that host first (over the overlay network, a chained `ssh -L` tunnel, or DeskFleet remote port forwarding) before forwarding into the guest.
   - **Linux workspace**: Forward `<BACKEND_PORT>` and `<TURN_PORT>` into the Pod loopback (`127.0.0.1`) or reach the backend host directly if routable.
   - **Windows Hyper-V VM & macOS Tart VM**: Run detached `ssh -N -R` tunnels from each VM's host runner via `needy proc exec -d -n -T` so each guest sees `http://127.0.0.1:<BACKEND_PORT>` and `127.0.0.1:<TURN_PORT>` consistently.
   - Smoke-test `curl -fsS http://127.0.0.1:<BACKEND_PORT>/api/auth/config` from inside all three OS workspaces before starting Electron.

## Track 2: Release builds, three-OS Electron clients, CDP tunnels, and enrollment

1. **Build Release desktop & native binaries for all three OSes**:
   - Build in Release mode on matching OS/arch hosts (delegating cross-OS builds via `$fleet-remote-dev`):
     - `mise run native:release` (or `mise run ci:desktop-build` for `@deskfleet/native` + `@deskfleet/desktop`).
   - Ensure the Linux build architecture (`amd64` vs `arm64`) matches the `--node-selector kubernetes.io/arch=<TARGET_ARCH>` you pass when creating the Linux Workspace.
   - Stage the built Electron app and `deskfleet.node` into each workspace's isolated scratch directory (`needy fs cp`, `scp`, or `kubectl cp`).
2. **Provision all three graphical workspaces** using `$rc-cross-os-lab`:
   - Linux X11 desktop from the pre-built multi-arch X11 image (`--node-selector kubernetes.io/arch=<TARGET_ARCH>`, `Xvfb :99 +extension RANDR +extension XTEST`, `openbox`, `tint2`, `DISPLAY=:99`, `XDG_SESSION_TYPE=x11`, `unset WAYLAND_DISPLAY`).
   - Windows Hyper-V VM (`--storage-class <WINDOWS_STORAGE_CLASS>`) with Interactive Session 1 Task Scheduler hosting and GPU-P enabled.
   - macOS Tart VM (`MacOSVK`) with `<SCRATCH_DIR>` on VM-local `/tmp` (never on VirtioFS) and a clean window stack (no `UserNotificationCenter` overlay).
3. **Back up any pre-existing DeskFleet config** inside reused Workspaces/PVCs before launching isolated test clients so original state can be restored on cleanup.
4. **Apply Linux runtime workarounds before launching Electron**:
   - Read [Linux Electron and libx264 troubleshooting](references/linux-electron-x264-troubleshooting.md) if a GPU-less Linux container needs `DESKFLEET_VIEWER_DECODER=software` to decode remote streams from macOS/Windows, or if an x86_64 Linux distro's `libx264` triggers Chromium PartitionAlloc's `PA_CHECK(alignment <= 1 MiB)` `SIGTRAP` on `Connect`.
5. **Launch isolated Electron clients with CDP enabled** (`--remote-debugging-port=<CDP_PORT>`):
   - Isolate daemon and profile storage (`DESKFLEET_DAEMON_DIRECTORY=<SCRATCH_DIR>/daemon`, `--user-data-dir=<SCRATCH_DIR>/profile`).
   - Point each client at `http://127.0.0.1:<BACKEND_PORT>`.
   - On Windows, launch via an Interactive Scheduled Task in Console Session 1 (never as an SSH child process).
6. **Tunnel CDP ports to the test driver and auto-enroll all three machines**:
   - Forward each guest's `<CDP_PORT>` to distinct local ports (`<LINUX_CDP_PORT>`, `<MACOS_CDP_PORT>`, `<WIN_CDP_PORT>`) on the machine running your CDP driver (chaining across hosts when a VM lives on a remote runner).
   - Sign in with the seeded test admin account, create or select `<TEAM_ID>`, enroll all three machines (`linux-ws`, `macos-ws`, `windows-ws`), and confirm all three appear online with matching `machineId`s.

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

## Track 4: Six-pair cross-OS remote desktop verification and recording

Read [Remote desktop verification and recording](references/remote-desktop-verification.md) before starting captures. Execute in order:

1. **Run the `deskfleet.node` capability probe on all three hosts**: Confirm `desktopSupported: true`, non-empty `captureDisplays`, and expected `supportedVideoCodecs` (`h264`, and `h265`/`av1` where hardware GPU-P or Apple VideoToolbox is present).
2. **Start live visual motion on each host desktop**:
   - Linux: launch visible `xterm` windows on `DISPLAY=:99` running a live sub-second ticker.
   - Windows: launch a visible console/GUI ticker via an Interactive Scheduled Task (avoiding `rc-kube`'s `CREATE_NO_WINDOW`).
   - macOS: confirm `CGWindowListCopyWindowInfo` shows no `UserNotificationCenter` overlay, then run a visible terminal/window ticker.
3. **Verify all six directed remote desktop pairs (streaming + input)**:
   - Cover Linux→macOS, Linux→Windows, macOS→Linux, macOS→Windows, Windows→Linux, and Windows→macOS.
   - Connect cleanly, verify live frame updates **and** remote pointer/keyboard input delivery on the target desktop, and **always disconnect cleanly** before closing a viewer or switching pairs to avoid `Cannot release the previous native desktop peer`.
   - If a Linux host crashes on `Connect` with `trap int3` in `input:src`, or a Linux viewer reports `No common native desktop video codec is available`, follow [Linux Electron and libx264 troubleshooting](references/linux-electron-x264-troubleshooting.md).
4. **Transcode, verify, and visually inspect every deliverable**:
   - Follow `$e2e-acceptance` and `$screen-recording` for 60 fps CFR H.264 `yuv420p` `High@L5.1` `bt709` `+faststart` PR MP4 encoding (`< 10 MiB`), `scripts/verify.mjs` validation, 2×2 contact-sheet visual inspection, and final timing breakdown.
   - Report passed matrix pairs (all 6 terminal + all 6 remote desktop pairs), capability probe results, input verification results, defects/workarounds used, and clickable CommonMark `file://` links to each video and contact sheet.

## Cleanup checklist

Before finishing—even if a test pair fails—clean up completely:

1. Disconnect every active remote desktop and remote terminal session cleanly via UI/CDP before terminating Electron clients.
2. Stop all isolated Electron clients, self-hosted DeskFleet backend, Postgres, Valkey, Coturn TURN processes, and detached loopback/CDP tunnels (`needy proc kill <PROCESS_ID>`, verified via `needy proc ls`; stop any DeskFleet remote port forwards if used).
3. Restore any backed-up workspace or PVC DeskFleet configs and delete temporary profiles, mail directories, patched `libx264` directories, staged binaries, and scratch captures on every touched host.
4. Run `$rc-cross-os-lab`'s cleanup checklist for any temporary `Workspace`, Pod, Hyper-V VM, or Tart VM created for this run.
5. Verify that no DeskFleet application checkout was modified (`git status --short`) and the user's installed DeskFleet app remains untouched.
