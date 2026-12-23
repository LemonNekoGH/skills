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

### Handle prompts without blocking unattended runs

- **Never pause in an ephemeral `rc` Tart VM waiting for a human to click a TCC/privacy popup** (the user does not know which temporary VM was launched and cannot see its screen). Prefer golden-image pre-authorization and the popup-free host capture and automation paths in Section 5 (`tart run --vnc-experimental`, `--use-mock-keychain`, Apple-signed `/usr/bin/python3`, and `defaults` + `open` instead of Finder AppleEvents).
- **Self-evolving loop for unavoidable TCC gates** (Screen Recording, Accessibility, Full Disk Access, or Local Network): never attempt to forge or bypass macOS TCC databases, and do not silently skip around a failing permission check during automated verification. Instead, grant the required permission legitimately inside the golden base Tart image, publish/refresh the golden image, and update this skill (only one-time persistent-host admin setup should ask a human to click interactively).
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

## 5. Popup-free unattended capture and guest automation

Running `screencapture` inside `tart exec` on macOS 15+ triggers a `tart-guest-agent` Screen Recording / private window-picker TCC prompt that blocks unattended recordings. Keep the capture path outside the guest and avoid triggering guest OS prompts:

- **Capture via host-side `tart run --vnc-experimental`**: Start the VM with `tart run --vnc-experimental` so Apple's `Virtualization.Framework` exposes a local loopback VNC URL (`vnc://:<pass>@127.0.0.1:<port>`) on the macOS host. Connect with an RFB client on the host, pipe raw 32bpp BGRA frames into `ffmpeg` (`-f rawvideo -pix_fmt bgra ... -c:v libx264 -pix_fmt yuv420p -movflags +faststart`), and:
  1. Include `DesktopSize (-223)` in `SetEncodings` alongside `Raw (0)` (omitting `-223` causes Apple's VNC server to log `FIXME IF` and disconnect).
  2. Start the host VNC recorder and guest `tart exec` choreography **concurrently in the same shell command** (`node vnc-record.mjs ... & REC_PID=$!; sleep 0.6; tart exec <VM> ...; wait $REC_PID`) so the recording does not run before or after the actions.
- **Pass `--use-mock-keychain` to isolated Electron apps**: Prevents `safeStorage` from raising a macOS Login Keychain password prompt on a fresh `--user-data-dir`.
- **Drive Finder without AppleEvents**: Configure view preferences with `defaults write com.apple.finder FXPreferredViewStyle -string "Nlsv"` / `AppleShowAllFiles` / `ShowSidebar` and open folders with `open <path>` instead of `osascript -e 'tell application "Finder" ...'` (which triggers an Automation TCC prompt).
- **Use Apple-signed `/usr/bin/python3` for guest-to-host bridge relays**: On macOS Sequoia, unsigned binaries such as `/opt/homebrew/bin/node` hit Local Network privacy (`EHOSTUNREACH`, errno -65) when dialing the host bridge IP (`192.168.64.1`), whereas `/usr/bin/python3` connects cleanly without prompts.
- **Avoid VirtioFS stale-inode `ENOENT`**: Replacing a file atomically on the host inside a `--dir=` VirtioFS share can leave a cached `0`-link inode in the guest. Use a fresh filename (or remove before copying) when updating scripts in shared directories.

## 6. Cleanup

- Kill every detached `ssh -N -L` / `-R` tunnel started on `<MAC_RUNNER>` with `needy proc kill <PROCESS_ID>` and confirm via `needy proc ls --runner <MAC_RUNNER> -o json`.
- Delete temporary macOS Workspaces (`rcctl --kubeconfig <KUBECONFIG> workspace delete <MACOS_WS>`) and confirm `tart list` shows no leftover ephemeral VM (or stop/delete ad-hoc Tart clones via `tart stop` / `tart delete` when created outside `MacOSVK`).
