# macOS Tart Virtual Kubelet (`MacOSVK`)

Use this workflow when scheduling and interacting with a macOS desktop VM managed by `MacOSVK` and Tart on an Apple Silicon runner (`host.os == "macos"`). All remote host commands execute through `$needy-remote-command` (`needy proc exec -n -T --runner <MAC_RUNNER> -- ...`).

## 1. Inspect `MacOSVK` and resolve the Tart VM address

Never hardcode VM names or IP addresses. Query the cluster and Tart runtime dynamically:

```sh
# 1. Check the scheduled macOS Pod and its IP
needy proc exec -n -T --runner <CONTROL_PLANE_RUNNER> -- \
  kubectl -n <NAMESPACE> get pod <MACOS_POD> -o wide

# 2. List Tart VMs and resolve the active VM IP on the macOS runner
needy proc exec -n -T --runner <MAC_RUNNER> -- tart list
needy proc exec -n -T --runner <MAC_RUNNER> -- tart ip <TART_VM_NAME>
```

Confirm the VM is in `running` state and reachable at `<POD_IP>` before opening tunnels.

## 2. Establish SSH and CDP tunnels cleanly

Always start long-lived port forwards detached (`-d`) with `-n -T` so `needy proc exec` never hangs, and save the returned `<PROCESS_ID>` for cleanup:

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

## 3. Clear macOS automation-blocking overlays before capture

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

- **Interactive TCC / privacy / system authorization gates** (Screen Recording, Accessibility, Full Disk Access, or macOS password prompts): **Stop and notify the user** so they can grant permission interactively (Non-negotiable Invariant 3). Never attempt to forge or bypass macOS TCC databases.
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

## 4. Cleanup

- Kill every detached `ssh -N -L` tunnel started on `<MAC_RUNNER>` with `needy proc kill <PROCESS_ID>` and confirm via `needy proc ls --runner <MAC_RUNNER> -o json`.
- Delete temporary macOS Pods/Workspaces (or stop/delete ad-hoc Tart clones via `tart stop` / `tart delete` when created outside `MacOSVK`).
