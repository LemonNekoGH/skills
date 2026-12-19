# macOS Tart Virtual Kubelet (`MacOSVK`)

Use this workflow when scheduling and interacting with a macOS desktop VM managed by `MacOSVK` and Tart on an Apple Silicon runner (`host.os == "macos"`). All remote host commands execute through `$needy-remote-command` (`needy proc exec -n -T --runner <MAC_RUNNER> -- ...`).

## 1. Schedule via `rcctl` and resolve the Tart VM address

Never hardcode VM names or IP addresses. Provision through `rcctl` and query the cluster and Tart runtime dynamically:

```sh
# 1. Create the macOS Workspace
rcctl --kubeconfig <KUBECONFIG> workspace create <MACOS_WS> --os darwin

# 2. Inspect the scheduled macOS Pod and its IP
kubectl --kubeconfig <KUBECONFIG> -n <NAMESPACE> get pod -o wide

# 3. List Tart VMs and resolve the active VM IP on the macOS host runner
needy proc exec -n -T --runner <MAC_RUNNER> -- tart list
needy proc exec -n -T --runner <MAC_RUNNER> -- tart ip <TART_VM_NAME>
```

Verify basic command execution with `rcctl --kubeconfig <KUBECONFIG> exec <MACOS_WS> -- sw_vers`.

Note that Tart guest IPs belong to `<MAC_RUNNER>`'s private bridge network (typically `192.168.64.0/24`) and are reachable only from `<MAC_RUNNER>` itself—not directly from other machines in the cluster.

## 2. VirtioFS `AF_UNIX` socket constraint

macOS VirtioFS shared mounts (`/Volumes/My Shared Files/...`, used for the Workspace home directory) do **not** support `AF_UNIX` `bind()` and fail with `EOPNOTSUPP` (`operation not supported`).

- Keep all Unix domain sockets, daemon IPC directories, and isolated app runtime state (for example `DESKFLEET_DAEMON_DIRECTORY`, Chromium/Electron user-data directories, or control sockets) under VM-local `/tmp/<SCRATCH_DIR>`.
- Never place daemon socket directories inside the VirtioFS-mounted Workspace home directory.
- If `rc-kube serve` itself fails with `bind: operation not supported` on `<HOME>/.rc/run/*.sock`, verify that `MacOSVK` (or the guest bootstrap) symlinks `<HOME>/.rc/run -> /tmp` before starting `rc-kube`.

## 3. Establish SSH and CDP tunnels cleanly

Always start long-lived port forwards detached (`-d`) with `-n -T` on `<MAC_RUNNER>` so `needy proc exec` never hangs, and save the returned `<PROCESS_ID>` for cleanup:

```sh
# Forward the guest CDP port (for Electron/Chromium automation) to a loopback port on <MAC_RUNNER>
needy proc exec -d -n -T --runner <MAC_RUNNER> -- \
  ssh -N -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=no \
  -L 127.0.0.1:<LOCAL_CDP_PORT>:127.0.0.1:<GUEST_CDP_PORT> \
  <VM_USER>@<POD_IP>
```

Verify the forwarded endpoint responds before attaching automation tools:

```sh
needy proc exec -n -T --runner <MAC_RUNNER> -- \
  curl -fsS http://127.0.0.1:<LOCAL_CDP_PORT>/json/version
```

For interactive SSH commands executed inside the macOS guest, pass `ssh -n` (or `< /dev/null`) as well so nested commands do not block on stdin.

## 4. Clear macOS automation-blocking overlays before capture

Fresh macOS VMs frequently surface system alerts from `UserNotificationCenter` (for example, **Local Network** access prompts, notification banners, or app-permission dialogs) on top of application windows. Capturing screenshots or recordings while these windows sit above the app produces invalid visual evidence.

### Inspect the live window stack with `CGWindowListCopyWindowInfo`

Run a read-only check inside the guest to list all visible on-screen windows ordered front-to-back:

```sh
ssh -n <VM_USER>@<POD_IP> 'python3 - <<'\''EOF'\''
import Quartz
opts = Quartz.kCGWindowListOptionOnScreenOnly | Quartz.kCGWindowListExcludeDesktopElements
for w in Quartz.CGWindowListCopyWindowInfo(opts, Quartz.kCGNullWindowID):
    owner = w.get("kCGWindowOwnerName", "")
    name = w.get("kCGWindowName", "")
    layer = w.get("kCGWindowLayer", 0)
    bounds = w.get("kCGWindowBounds", {})
    if layer >= 0:
        print(f"layer={layer} owner={owner!r} name={name!r} bounds={bounds}")
EOF'
```

Look specifically for `owner='UserNotificationCenter'` or unexpected high-layer (`layer > 0`) modal dialogs overlapping your target application window.

### Handle prompts safely

- **Interactive TCC / privacy / system authorization gates** (Screen Recording, Accessibility, Full Disk Access, or macOS password prompts): **Stop and notify the user** so they can grant permission interactively (Non-negotiable Invariant 3). Never attempt to forge or bypass macOS TCC databases. Check whether the base Tart VM image already carries required grants before starting an unattended run.
- **Benign automation-blocking notification alerts** (such as a dismissed or already-handled `UserNotificationCenter` alert banner blocking the window layer): Dismiss via AppleScript if Accessibility is already authorized for the test harness:
  ```sh
  ssh -n <VM_USER>@<POD_IP> 'osascript -e '\''
    tell application "System Events"
      if exists process "UserNotificationCenter" then
        tell process "UserNotificationCenter"
          if exists window 1 then
            click button 1 of window 1
          end if
        end tell
      end if
    end tell
  '\'''
  ```
- **Re-verify before capture**: Re-run the `CGWindowListCopyWindowInfo` snippet and confirm no `UserNotificationCenter` or system modal window sits over the target application bounds before capturing screenshots or starting a screen recording.

## 5. Cleanup

- Kill every detached `ssh -N -L` / `-R` tunnel started on `<MAC_RUNNER>` with `needy proc kill <PROCESS_ID>` and confirm via `needy proc ls --runner <MAC_RUNNER> -o json`.
- Delete temporary macOS Workspaces (`rcctl --kubeconfig <KUBECONFIG> workspace delete <MACOS_WS>`) and confirm `tart list` shows no leftover ephemeral VM (or stop/delete ad-hoc Tart clones via `tart stop` / `tart delete` when created outside `MacOSVK`).
