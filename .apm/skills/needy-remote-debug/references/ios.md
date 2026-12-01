# iOS debugging over a needy runner

All commands below execute on the resolved runner via `$needy-remote-command` (`needy proc exec -n -T --runner <RUNNER> -- ...`). Tool availability depends on the runner OS (`host.os`).

## 1. Probe available iOS tooling

- **macOS runner (`host.os == "macos"`)**: Prefer Apple's `xcrun devicectl` (Xcode 15+) for physical devices and `xcrun simctl` / `xcodebuild` for iOS Simulators and builds. Also check whether `pymobiledevice3` or `libimobiledevice` (`idevice_id`, `idevicesyslog`, `idevicescreenshot`) is installed for live syslog or screenshots.
- **Windows or Linux runner (`host.os == "windows"` or `"linux"`)**: `xcrun devicectl` is unavailable. Check for `pymobiledevice3`, `libimobiledevice` (`idevice_id`, `ideviceinfo`, `idevicesyslog`, `ideviceinstaller`, `idevicescreenshot`), or `go-ios` (`ios`).

Report missing tools instead of guessing or installing dependencies unprompted.

## 2. macOS runner workflow (`xcrun devicectl`)

### Enumerate and lock the device

Write structured JSON to the remote scratch directory or read human output:

```sh
needy proc exec -n -T --runner <RUNNER> -- \
  xcrun devicectl list devices --json-output "<REMOTE_DIR>/devices.json"
```

Inspect `hardwareProperties`, `deviceProperties`, `connectionProperties.pairingState`, and `connectionProperties.transportType` (`wired` for USB, `localNetwork` for Wi-Fi paired devices on the runner's LAN):

- **Paired & available**: Lock the device identifier/UDID (`<UDID>`) and pass `--device <UDID>` on every subsequent `devicectl` command.
- **Unpaired / locked**: Stop and ask the user to unlock the device and tap **Trust** on screen (or complete initial pairing in Xcode/Finder).
- **Developer Mode disabled** (iOS 16+): Stop and ask the user to enable Developer Mode in iOS Settings.
- **Multiple devices**: Match by device name/model when unambiguous; otherwise ask the user to choose.

### Common `devicectl` operations

```sh
# Install an .ipa or .app bundle (after uploading to <REMOTE_DIR> via needy fs cp)
needy proc exec -n -T --runner <RUNNER> -- \
  xcrun devicectl device install app --device <UDID> "<REMOTE_DIR>/App.ipa"

# List installed apps or running processes
needy proc exec -n -T --runner <RUNNER> -- \
  xcrun devicectl device info apps --device <UDID>
needy proc exec -n -T --runner <RUNNER> -- \
  xcrun devicectl device info processes --device <UDID>

# Launch an app (non-blocking without --console)
needy proc exec -n -T --runner <RUNNER> -- \
  xcrun devicectl device process launch --device <UDID> <BUNDLE_ID>

# Copy crash logs or app container files to <REMOTE_DIR>, then pull with needy fs cp
needy proc exec -n -T --runner <RUNNER> -- \
  xcrun devicectl device copy from --device <UDID> \
  --domain-type appDataContainer --domain-identifier <BUNDLE_ID> \
  --source Documents/app.log --destination "<REMOTE_DIR>/app.log"
```

Note: `device process launch --console` blocks until the app exits. If console streaming is required, start it detached (`-d`) with output redirected to `<REMOTE_DIR>/console.log`, stop it with `needy proc kill <PROCESS_ID>`, and pull the log via `needy fs cp`.

### iOS Simulators (`xcrun simctl`) and `xcodebuild` (macOS runner)

When debugging on an iOS Simulator instead of a physical device:

```sh
# List available simulators (JSON) and lock the target simulator <UDID>
needy proc exec -n -T --runner <RUNNER> -- xcrun simctl list devices available -j

# Boot, install an .app bundle, launch, and capture a screenshot
needy proc exec -n -T --runner <RUNNER> -- xcrun simctl boot <UDID>
needy proc exec -n -T --runner <RUNNER> -- xcrun simctl install <UDID> "<REMOTE_DIR>/App.app"
needy proc exec -n -T --runner <RUNNER> -- xcrun simctl launch <UDID> <BUNDLE_ID>
needy proc exec -n -T --runner <RUNNER> -- xcrun simctl io <UDID> screenshot "<REMOTE_DIR>/sim.png"
```

For continuous simulator logs (`xcrun simctl spawn <UDID> log stream --style compact`), always run detached (`-d`) redirected to `<REMOTE_DIR>/sim-log.txt`, stop with `needy proc kill <PROCESS_ID>`, and pull via `needy fs cp`. For remote Xcode builds, run `xcodebuild` with `--cwd <REMOTE_PROJECT_DIR>` and explicit `-destination` (such as `id=<UDID>`).

## 3. Windows / Linux (or cross-platform) iOS tooling

### `pymobiledevice3`

```sh
# List USB and Wi-Fi (usbmux) devices
needy proc exec -n -T --runner <RUNNER> -- pymobiledevice3 usbmux list

# Inspect device info for a locked UDID
needy proc exec -n -T --runner <RUNNER> -- \
  pymobiledevice3 lockdown info --udid <UDID>

# Stream syslog (blocking -> run detached into <REMOTE_DIR>/syslog.txt, then kill & pull)
# Screenshot (iOS 17+ requires an active RSD/tunneld connection; verify before running):
needy proc exec -n -T --runner <RUNNER> -- \
  pymobiledevice3 developer dvt screenshot --udid <UDID> "<REMOTE_DIR>/screen.png"
```

If an iOS 17+ developer command fails because no RSD tunnel (`pymobiledevice3 remote tunneld`) or Developer Disk Image is active on a non-macOS host, report that prerequisite explicitly rather than attempting privilege escalation in the background.

### `libimobiledevice`

```sh
# List connected UDIDs
needy proc exec -n -T --runner <RUNNER> -- idevice_id -l

# Inspect device metadata
needy proc exec -n -T --runner <RUNNER> -- ideviceinfo -u <UDID>

# Screenshot (writes to remote file, then pull with needy fs cp)
needy proc exec -n -T --runner <RUNNER> -- \
  idevicescreenshot -u <UDID> "<REMOTE_DIR>/screen.png"
```

For `idevicesyslog -u <UDID>`, always run detached (`-d`) redirected to `<REMOTE_DIR>/syslog.txt`, stop with `needy proc kill <PROCESS_ID>`, and pull via `needy fs cp`.

## 4. Cleanup

- Stop any detached `syslog` or `--console` processes started for this task and confirm with `needy proc ls --runner <RUNNER> -o json`.
- Pull requested crash logs, container files, or screenshots via `needy fs cp`, then remove `<REMOTE_DIR>` unless the user asks to keep it.
