---
name: needy-remote-debug
description: Debug physical Android, iOS, or LAN devices attached to or reachable from a remote machine by delegating all remote execution and file transfer to $needy-remote-command. Use when a user plugs an Android or iOS device into a remote runner or brings a device onto a remote runner's LAN for installation, log capture, screenshots, inspection, or live troubleshooting. Do not use for EasyTier-connected iOS devices on a Wi-Fi LAN with no needy runner or cellular-only OTA installs (use $ios-remote-install instead).
---

# Needy Remote Debug

Debug devices connected via USB to a remote machine or reachable on a remote machine's local network.

## 1. Delegate all remote host operations

All remote runner discovery, command execution, detached process management, and file transfer **must** follow `$needy-remote-command`:

- Resolve the runner dynamically with `needy runner ls -o json` (never hardcode runner names or IPs). If the user did not name a host, check runner `labels` (such as `android=true` / `android=usb` or `ios=true` / `ios=usb`) and confirm if ambiguous.
- Execute every remote command via `needy proc exec -n -T --runner <RUNNER> -- ...`, adapting shell usage to `host.os`.
- Run blocking log or trace capture detached (`-d`) into a task-owned remote temp file and kill every started process before finishing.
- Transfer builds, logs, and screenshots with `needy fs cp`.
- If the target runner is offline or unreachable, stop and report the error—never bypass `$needy-remote-command` by creating a remote DeskFleet session or switching transports without explicit user approval.

## 2. Preflight the remote host

Before touching the device, run a brief preflight on the resolved runner:

1. **Create and record a task scratch directory** using an absolute remote path (for example, resolve `%TEMP%\needy-debug-<id>` on Windows or `/tmp/needy-debug-<id>` on Unix). Use this directory for uploaded packages, captured logs, and pulled screenshots.
2. **Check installed toolchains** on the remote host before choosing a path:
   - Android: `adb` (plus `emulator` / `fastboot` when emulator or bootloader work is requested).
   - iOS on macOS (`host.os == "macos"`): `xcrun devicectl` (physical devices), `xcrun simctl` (iOS Simulators), `xcodebuild`, plus optional `idevice_id` / `idevicesyslog` / `idevicescreenshot` or `pymobiledevice3`.
   - iOS on Windows/Linux: `pymobiledevice3`, `libimobiledevice` (`idevice_id`, `ideviceinfo`, `idevicesyslog`, `idevicescreenshot`), or `go-ios`.
   - LAN probing: `ipconfig` / `Get-NetIPAddress` / `ip` / `ifconfig`, `arp`, `dns-sd` / `avahi-browse`, `curl`, `ssh`.

If a required tool is missing on the runner, report what is missing and stop rather than installing system software without asking.

## 3. Choose the debugging workflow

Read the matching reference before running device commands:

- **Android (USB or Wireless ADB)**: [Android workflow](references/android.md).
- **iOS (USB or Wi-Fi paired)**: [iOS workflow](references/ios.md).
- **Remote-LAN discovery & non-ADB/iOS network endpoints**: [LAN discovery and debugging](references/lan.md).

## 4. Core device rules

Apply these rules across all workflows:

1. **Always enumerate first, then lock the target**: Never assume only one device is attached or reachable. List devices, verify status, and pass the explicit device identifier on every subsequent command (`-s <SERIAL>` for `adb`; `--device <UDID>` / `-u <UDID>` / `--udid <UDID>` for iOS tools).
2. **Stop on user-gated device states**:
   - Android `unauthorized` → stop and ask the user to accept the USB debugging prompt on the device.
   - iOS untrusted / locked / Developer Mode off → stop and ask the user to unlock, tap **Trust**, or enable Developer Mode.
   - Android `offline` or missing device → report the state, optionally try one non-destructive reconnect (`adb reconnect`), and ask the user to check the cable, USB port, or network if it persists.
   - Multiple candidate devices → match model/product/name when unambiguous; otherwise list candidates and ask the user to pick.
3. **Avoid binary pipe corruption**: Especially on Windows runners, write screenshots, crash dumps, or binary archives to a file on the remote scratch directory first, then copy them locally with `needy fs cp`.
4. **Keep captures bounded**: For reproduction logs, start detached capture just before the repro step, stop it right after, and pull the log file to inspect locally.

## 5. Clean up and report

Before ending the task—including when troubleshooting fails—clean up everything this task created:

- Kill all task-owned detached processes (`needy proc kill <ID>`) and verify with `needy proc ls --runner <RUNNER> -o json`.
- Remove any task-owned `adb forward` / `adb reverse` rules.
- Delete temporary files created on the device (such as `/sdcard/needy-debug-*.png`) and remove the remote scratch directory unless the user asked to preserve it.

Report the resolved runner, locked device identifier and model, actions performed, local paths of any pulled artifacts, and cleanup confirmation.
