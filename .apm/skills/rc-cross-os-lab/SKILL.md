---
name: rc-cross-os-lab
description: Provision, schedule, and troubleshoot desktop-class Linux, macOS, and Windows workspaces on a multi-OS rc cluster for cross-platform GUI, terminal, and media verification. Use when a task requires real graphical sessions across Linux X11, Hyper-V Windows VMs (with optional GPU-P), and Tart macOS VMs via Virtual Kubelets. Do not use for pure CLI or headless container tests that do not need an X11 display or full desktop VM.
---

# rc Cross-OS Desktop Lab

Provision, schedule, and troubleshoot full desktop-class Linux, Windows, and macOS workspaces on a multi-OS `rc` cluster. This skill is application-agnostic and composes with `$needy-remote-command` for remote host control and higher-level E2E skills such as `$deskfleet-cross-os-e2e`.

## Non-negotiable invariants

1. **Delegate remote host operations to `$needy-remote-command`**: Discover runners dynamically with `needy runner ls -o json`; never hardcode runner names, node names, or IP addresses. Always pass `-n -T` to `needy proc exec` so stdin is closed and commands do not hang waiting for EOF, and run long-lived servers or tunnels detached (`-d`). Use `rcctl exec` / `kubectl` directly with `<KUBECONFIG>` for cluster API and in-Workspace commands instead of assuming a Linux control-plane `needy` runner exists.
2. **Never modify target application repositories**: Keep lab scripts, derived images, Virtual Kubelet (VK) artifacts, VHDX templates, and logs outside application checkouts (in task-owned `/tmp` or `%TEMP%` directories).
3. **Stop on interactive elevation or OS permission gates**: When a step triggers a Windows UAC prompt, macOS TCC/Local Network/Screen Recording authorization dialog, or credential gate, stop immediately and ask the user to act. Never hang silently or attempt to bypass OS security boundaries.
4. **Match runtime, architecture, and storage honestly**:
   - Windows containers run headless by default (no interactive desktop session or DWM composition). Always schedule a Hyper-V VM (`hyperv-vk`, with optional GPU-P) with its dedicated Windows `StorageClass` when GUI rendering, screen capture, or hardware video encoding is required.
   - On multi-arch Linux clusters (`amd64` + `arm64`), pin `--node-selector kubernetes.io/arch=<TARGET_ARCH>` so scheduled Pods match your test binaries.
   - On macOS Tart VMs, keep Unix domain sockets and daemon scratch directories under VM-local `/tmp`—never inside VirtioFS-mounted Workspace home directories (`AF_UNIX bind()` fails with `EOPNOTSUPP`).

## Preflight: verify cluster, controllers, StorageClasses, and runners

Before provisioning Workspaces, resolve `<KUBECONFIG>` (from `KUBECONFIG` or `~/.kube/*.yaml`) and verify cluster health and online `needy` runners:

```sh
# 1. Verify local CLI tools and multi-OS cluster nodes (OS, arch, taints, VK nodes)
rcctl --kubeconfig <KUBECONFIG> workspace list
kubectl --kubeconfig <KUBECONFIG> get nodes -o wide --show-labels

# 2. Verify rc controllers, storage provisioners, and available StorageClasses
kubectl --kubeconfig <KUBECONFIG> -n rc-system get pods -o wide
kubectl --kubeconfig <KUBECONFIG> get sc -o wide

# 3. Discover online needy runners (used for host-side VM/tunnel/build operations)
needy runner ls -o json
```

Confirm before proceeding:
- All required OS nodes (Linux worker matching `<TARGET_ARCH>`, Windows `hyperv-vk` node, macOS `MacOSVK` node) are `Ready`.
- `rc-controller-manager` and any Windows storage provisioner (for example `hyperv-vhdx-provisioner`) are `1/1 Running`.
- Note which `StorageClass` serves Linux (`local-path` or similar) vs Windows VMs (for example `hyperv-vhdx`), and note any `NoSchedule` taints on control-plane/storage nodes.

Create a task-owned scratch directory on each host you touch (for example `/tmp/rc-lab-<TASK_ID>` on Unix or `%TEMP%\rc-lab-<TASK_ID>` on Windows) and record every detached `<PROCESS_ID>` for cleanup.

## Quick workspace provisioning (`rcctl`)

Create fresh per-OS Workspaces directly with `rcctl`:

```sh
# Linux X11 desktop (pre-built multi-arch image + explicit CPU architecture)
rcctl --kubeconfig <KUBECONFIG> workspace create <LINUX_WS> \
  --os linux \
  --image <LINUX_X11_IMAGE> \
  --node-selector kubernetes.io/arch=<TARGET_ARCH>

# Windows Hyper-V VM (always specify the Windows StorageClass so PVC does not stall on Linux local-path)
rcctl --kubeconfig <KUBECONFIG> workspace create <WIN_WS> \
  --os windows \
  --storage-class <WINDOWS_STORAGE_CLASS>

# macOS Tart VM
rcctl --kubeconfig <KUBECONFIG> workspace create <MACOS_WS> \
  --os darwin
```

Run routine commands inside any running Workspace with `rcctl --kubeconfig <KUBECONFIG> exec <WS_NAME> -- <COMMAND>`.

## Track 1: Linux X11 desktop container (pre-built image)

Use this when a Linux `rc` workspace needs full X11 rendering, screen capture, and remote input injection (`XTEST` / `RANDR`) rather than a Wayland-only session.

Read [Linux X11 desktop container](references/linux-x11-desktop.md) before creating or switching images. Key steps:

1. **Recognize the `runner-wayland` boundary**: The stock `runner-wayland` image (`sway` + `xdg-desktop-portal-wlr`) exposes `ScreenCast` capture only and does not provide `org.freedesktop.portal.RemoteDesktop` v2 (EIS). Use an X11 desktop image when interactive remote input is required.
2. **Prefer a pre-built multi-arch X11 image**: Build and publish once from the bundled [Dockerfile.linux-x11](assets/Dockerfile.linux-x11) (layered on `ghcr.io/nekomeowww/rc/runner:<RC_VERSION>` with `xvfb`, `openbox`, `tint2`, `xterm`, `dbus-x11`, `scrot`, `xdotool`, and GStreamer `base`/`good`/`bad`/`ugly`/`libav`/`tools`), then pass `--image <LINUX_X11_IMAGE>` and `--node-selector kubernetes.io/arch=<TARGET_ARCH>` to `rcctl workspace create`. Only fall back to worker-local `k3s ctr images import` / `ctr -n k8s.io images import` when no registry is available (always targeting the **worker node**, never a tainted control plane).
3. **Start a clean X11 session**: Launch `Xvfb :99 -screen 0 1280x800x24 +extension RANDR +extension XTEST -ac`, `dbus-launch`, `openbox`, and `tint2`. Export `DISPLAY=:99` and `XDG_SESSION_TYPE=x11`, and explicitly `unset WAYLAND_DISPLAY` for every GUI process.

## Track 2: Windows desktop VM (Hyper-V Virtual Kubelet + GPU-P)

Use this whenever a Windows workspace needs an interactive desktop, DWM composition, D3D11 capture, or hardware video encoding.

Read [Windows Hyper-V Virtual Kubelet and GPU-P](references/windows-hyperv-vk.md) for routine operation and initial host setup. Key steps:

1. **Schedule with the Windows `StorageClass`**: Run `rcctl workspace create <WIN_WS> --os windows --storage-class <WINDOWS_STORAGE_CLASS>` (for example `hyperv-vhdx`). Omitting `--storage-class` leaves the PVC `Pending` if the cluster default is Linux `local-path`. Do not modify the host's base VHDX template or GPU-P settings during routine test runs.
2. **Access guest services via `<WIN_RUNNER>`**: Hyper-V guest IPs live on the Hyper-V host's private NAT vSwitch and are unreachable directly from other machines. Start detached SSH/port-forward tunnels from `<WIN_RUNNER>` via `needy proc exec -d -n -T --runner <WIN_RUNNER>`.
3. **Host long-lived daemons and GUI apps in Interactive Session 1**: Never leave daemons or GUI launchers as children of Win32-OpenSSH (its Job Object terminates children on disconnect via `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` and lacks Console Session 1 desktop access). Register Task Scheduler jobs with `LogonType Interactive`—and use the same pattern whenever a visible console window is needed despite `rc-kube`'s `CREATE_NO_WINDOW`.
4. **Initial host/template setup (only when provisioning or repairing a Hyper-V host)**: Provision a read-only Gen2 UEFI template VHDX with per-Pod differencing disks, Hyper-V KVP network injection, GPU-P (`Add-VMGpuPartitionAdapter`, `HostDriverStore` sync, and VC++ 2015–2022 x64 DLLs) so `D3D11CreateDevice` succeeds instead of failing with `0x887A0004`.

## Track 3: macOS desktop VM (Tart / MacOSVK)

Use this when scheduling macOS GUI workspaces on an Apple Silicon runner managed by `MacOSVK` and Tart.

Read [macOS Tart Virtual Kubelet](references/macos-tart-vk.md) for scheduling, VirtioFS rules, tunneling, and overlay checks. Key steps:

1. **Schedule via `rcctl` and resolve the Tart VM address on `<MAC_RUNNER>`**: Inspect the Pod (`kubectl get pod -o wide`) and `tart list` / `tart ip` on `<MAC_RUNNER>` without hardcoding guest addresses. Guest IPs live on the macOS host's private bridge subnet and are reachable only from `<MAC_RUNNER>`.
2. **Keep Unix sockets off VirtioFS**: VirtioFS-mounted Workspace home directories (`/Volumes/My Shared Files/...`) fail `AF_UNIX bind()` with `EOPNOTSUPP`. Put daemon IPC sockets and isolated app scratch directories under VM-local `/tmp/...`.
3. **Tunnel SSH and CDP cleanly**: Start detached `ssh -N -L` / `-R` tunnels via `needy proc exec -d -n -T --runner <MAC_RUNNER>` and verify listeners before connecting automation tools.
4. **Clear automation-blocking OS prompts before capture**: Check the live window list with `CGWindowListCopyWindowInfo` for `UserNotificationCenter` prompts (such as Local Network alerts), dismiss benign notifications via AppleScript or stop for user authorization on TCC gates, and confirm a clean window stack before capturing screenshots or video.

## Cleanup checklist

Before finishing—or when aborting early—clean up everything this task created:

1. Stop all task-owned detached tunnels, port-forwards, and temporary background processes via `needy proc kill <PROCESS_ID>`, and confirm with `needy proc ls --runner <RUNNER> -o json`.
2. Delete temporary test `Workspace` objects (`rcctl --kubeconfig <KUBECONFIG> workspace delete <WS_NAME>`), and confirm their Pods, PVCs/PVs, and backing Tart or Hyper-V VMs are reclaimed (unless the user explicitly asked to keep the environment running).
3. Remove temporary scratch directories (`/tmp/rc-lab-*`, `%TEMP%\rc-lab-*`) and any temporary local OCI `.tar` archives on every touched host.
4. Verify that no target application repository was dirtied (`git status --short`).
