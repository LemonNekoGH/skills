---
name: rc-cross-os-lab
description: Provision, schedule, and troubleshoot desktop-class Linux, macOS, and Windows workspaces on a multi-OS rc cluster for cross-platform GUI, terminal, and media verification. Use when a task requires real graphical sessions across Linux X11, Hyper-V Windows VMs (with optional GPU-P), and Tart macOS VMs via Virtual Kubelets. Do not use for pure CLI or headless container tests that do not need an X11 display or full desktop VM.
---

# rc Cross-OS Desktop Lab

Build, schedule, and troubleshoot full desktop-class Linux, Windows, and macOS workspaces on a multi-OS `rc` cluster. This skill is application-agnostic and composes with `$needy-remote-command` for remote host control and higher-level E2E skills such as `$deskfleet-cross-os-e2e`.

## Non-negotiable invariants

1. **Delegate all remote host operations to `$needy-remote-command`**: Discover runners dynamically with `needy runner ls -o json`; never hardcode runner names, node names, or IP addresses. Always pass `-n -T` to `needy proc exec` so stdin is closed and commands do not hang waiting for EOF, and run long-lived servers or tunnels detached (`-d`).
2. **Never modify target application repositories**: Keep lab scripts, Virtual Kubelet (VK) artifacts, derived OCI tarballs, VHDX templates, and logs outside application checkouts (in task-owned `/tmp` or `%TEMP%` directories).
3. **Stop on interactive elevation or OS permission gates**: When a step triggers a Windows UAC prompt, macOS TCC/Local Network/Screen Recording authorization dialog, or credential gate, stop immediately and ask the user to act. Never hang silently or attempt to bypass OS security boundaries.
4. **Match the runtime honestly to graphical requirements**: Windows containers run headless by default (no interactive desktop session or DWM composition). Whenever GUI rendering, screen capture, or hardware video encoding is required on Windows, schedule a Hyper-V VM (`hyperv-vk`, with optional GPU-P) instead of a Windows container.

## Preflight: discover runners and cluster targets

Before choosing a track, resolve the active runners and verify cluster reachability:

```sh
# 1. Discover online needy runners and inspect host.os / host.arch / labels
needy runner ls -o json

# 2. Check node and Virtual Kubelet availability against <CLUSTER_API>
needy proc exec -n -T --runner <CONTROL_PLANE_RUNNER> -- \
  kubectl get nodes -o wide
```

Create a task-owned scratch directory on each runner you touch (for example `/tmp/rc-lab-<TASK_ID>` on Unix or `%TEMP%\rc-lab-<TASK_ID>` on Windows) and record every detached `<PROCESS_ID>` for cleanup.

## Track 1: Linux X11 desktop container

Use this when a Linux `rc` workspace needs full X11 rendering, screen capture, and remote input injection (`XTEST` / `RANDR`) rather than a Wayland-only session.

Read [Linux X11 desktop container](references/linux-x11-desktop.md) before modifying images or pods. Key steps:

1. **Recognize the `runner-wayland` boundary**: The stock `runner-wayland` image (`sway` + `xdg-desktop-portal-wlr`) exposes `ScreenCast` capture only and does not provide `org.freedesktop.portal.RemoteDesktop` v2 (EIS). Switch to an X11 desktop image when interactive remote input is required.
2. **Derive a local X11 + GStreamer image without re-pulling the base**: On the Linux control plane, export the cached base image from containerd (`ctr -n k8s.io images export`), layer `xvfb`, `openbox`, `tint2`, `xterm`, `dbus-x11`, `scrot`, and GStreamer plugins via `buildah` with `--net=host` and `apt-get -o Acquire::ForceIPv4=true`, commit, and re-import into `k8s.io`.
3. **Switch the `Workspace` in place while keeping the home PVC**: Set `imagePullPolicy: Never` on the derived image and recreate the Pod without deleting its backing home `PersistentVolumeClaim`.
4. **Start a clean X11 session**: Launch `Xvfb :99 -screen 0 1280x800x24 +extension RANDR +extension XTEST -ac`, `openbox`, and `tint2`. Export `DISPLAY=:99` and `XDG_SESSION_TYPE=x11`, and explicitly `unset WAYLAND_DISPLAY` for every GUI process.

## Track 2: Windows desktop VM (Hyper-V Virtual Kubelet + GPU-P)

Use this whenever a Windows workspace needs an interactive desktop, DWM composition, D3D11 capture, or hardware video encoding.

Read [Windows Hyper-V Virtual Kubelet and GPU-P](references/windows-hyperv-vk.md) for full host and guest commands. Key steps:

1. **Provision Gen2 UEFI template + per-Pod differencing VHDX**: Maintain a generalized read-only Windows 11 base VHDX and spin up fast per-Pod differencing disks via `hyperv-vk`, injecting static IP, gateway, DNS, and hostname through Hyper-V KVP.
2. **Host `rc-kube.exe serve` and GUI apps in Interactive Session 1**: Do not leave long-running daemons or GUI launchers as children of Win32-OpenSSH (its Job Object kills children on disconnect via `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` and lacks interactive desktop access). Register Task Scheduler jobs with `LogonType Interactive`, `AtLogOn`, and `RestartCount`—and use the same pattern when a visible console window is needed despite `rc-kube`'s `CREATE_NO_WINDOW`.
3. **Enable Hyper-V GPU-P when D3D11 or hardware encoding is needed**: Without GPU-P, `Microsoft Hyper-V Video` fails `D3D11CreateDevice` with `0x887A0004`. Configure `Add-VMGpuPartitionAdapter`, `GuestControlledCacheTypes $true`, `LowMemoryMappedIoSpace 1GB` / `HighMemoryMappedIoSpace 8GB`, sync the host `HostDriverStore` (`nv_dispig.*` or vendor driver) and `nv*.dll` into the guest, and install VC++ 2015–2022 x64 DLLs (avoiding `0xC0000135` exits) to unlock hardware `h264`/`h265`/`av1`.

## Track 3: macOS desktop VM (Tart / MacOSVK)

Use this when scheduling macOS GUI workspaces on an Apple Silicon runner managed by `MacOSVK` and Tart.

Read [macOS Tart Virtual Kubelet](references/macos-tart-vk.md) for scheduling, tunneling, and overlay checks. Key steps:

1. **Schedule via `MacOSVK` and verify the VM address**: Inspect the Pod and `tart list` output via `$needy-remote-command` to resolve `<POD_IP>` without hardcoding guest addresses.
2. **Tunnel SSH and CDP cleanly**: Start detached `ssh -N -L` tunnels via `needy proc exec -d -n -T` and verify listeners before connecting automation tools.
3. **Clear automation-blocking OS prompts before capture**: Check the live window list with `CGWindowListCopyWindowInfo` for `UserNotificationCenter` prompts (such as Local Network permission alerts), dismiss benign notifications via AppleScript or stop for user authorization on TCC gates, and confirm a clean window stack before capturing screenshots or video.

## Cleanup checklist

Before finishing—or when aborting early—clean up everything this task created:

1. Stop all task-owned detached tunnels, port-forwards, and temporary Virtual Kubelet processes via `needy proc kill <PROCESS_ID>`, and confirm with `needy proc ls --runner <RUNNER> -o json`.
2. Delete temporary test `Workspace` / Pod objects, ephemeral Tart or Hyper-V VMs, and per-Pod differencing VHDX files (unless the user explicitly asked to keep the environment running).
3. Remove temporary OCI `.tar` archives, `buildah` working containers, and scratch directories (`/tmp/rc-lab-*`, `%TEMP%\rc-lab-*`) on every touched runner.
4. Verify that no target application repository was dirtied (`git status --short`).
