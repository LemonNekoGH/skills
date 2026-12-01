# Android debugging over a needy runner

All commands below execute on the resolved runner via `$needy-remote-command` (`needy proc exec -n -T --runner <RUNNER> -- ...`).

## 1. Enumerate and lock the device

```sh
needy proc exec -n -T --runner <RUNNER> -- adb devices -l
```

Inspect every entry's serial and state:

- `device`: Ready. Lock `<SERIAL>` and pass `-s <SERIAL>` to every subsequent `adb` command.
- `unauthorized`: Stop and ask the user to accept the "Allow USB debugging" prompt on the phone screen.
- `offline`: Report the offline state. You may try `adb -s <SERIAL> reconnect` once; if still offline, ask the user to replug the USB cable or verify the Wi-Fi connection.
- Multiple `device` rows: Match by `model:` / `product:` / `transport_id:` against the user's description, or ask the user which serial to target. Note that `emulator-5554` style serials are local Android Emulators rather than USB phones (list available AVDs with `emulator -list-avds` when emulator debugging is requested).

Inspect basic device metadata once locked:

```sh
needy proc exec -n -T --runner <RUNNER> -- \
  adb -s <SERIAL> shell getprop ro.product.model
needy proc exec -n -T --runner <RUNNER> -- \
  adb -s <SERIAL> shell getprop ro.build.version.release
```

## 2. Wireless ADB on the remote runner's LAN

Use this when the Android device is on the remote runner's LAN instead of USB (see [LAN discovery and debugging](lan.md) first if the device IP/port is unknown).

1. Check mDNS discovery from the remote runner:
   ```sh
   needy proc exec -n -T --runner <RUNNER> -- adb mdns services
   ```
2. If first-time Android 11+ Wireless Debugging pairing is needed, ask the user for `<IP>:<PAIR_PORT>` and the 6-digit `<PAIR_CODE>`, then pair:
   ```sh
   needy proc exec -n -T --runner <RUNNER> -- adb pair <IP>:<PAIR_PORT> <PAIR_CODE>
   ```
3. Connect to the debugging port (`<IP>:<DEBUG_PORT>`):
   ```sh
   needy proc exec -n -T --runner <RUNNER> -- adb connect <IP>:<DEBUG_PORT>
   ```
4. Re-run `adb devices -l` and lock `-s <IP>:<DEBUG_PORT>` on every subsequent command.

## 3. Push and install packages

1. Upload the local APK to the remote task scratch directory (`<REMOTE_DIR>`):
   ```sh
   needy fs cp --runner <RUNNER> ./app-debug.apk "remote:<REMOTE_DIR>"
   ```
2. Install onto the locked device:
   ```sh
   needy proc exec -n -T --runner <RUNNER> -- \
     adb -s <SERIAL> install -r "<REMOTE_DIR>/app-debug.apk"
   ```
   (Use backslash paths on Windows runners.)

## 4. Capture logs (`logcat`)

- **Recent snapshot (non-blocking)**:
  ```sh
  needy proc exec -n -T --runner <RUNNER> -- \
    adb -s <SERIAL> logcat -d -v threadtime -t 300
  ```
- **Clear before repro, then capture continuously (detached)**:
  1. Optionally clear the ring buffer: `adb -s <SERIAL> logcat -c`.
  2. Start detached capture redirecting to `<REMOTE_DIR>/logcat.txt` (use the runner OS shell syntax from `$needy-remote-command` so the process never blocks the agent).
  3. Trigger the repro step (or wait for the user to reproduce it).
  4. Stop the detached process with `needy proc kill <PROCESS_ID>` and confirm it exited with `needy proc ls --runner <RUNNER> -o json`.
  5. Pull `<REMOTE_DIR>/logcat.txt` to a local directory with `needy fs cp`.

## 5. Screenshots and UI hierarchy dumps

Avoid `adb exec-out screencap -p` through Windows pipes, which can corrupt binary PNG streams. Use device-file → `adb pull` → `needy fs cp` on all runners:

```sh
# 1. Capture on device
needy proc exec -n -T --runner <RUNNER> -- \
  adb -s <SERIAL> shell screencap -p /sdcard/needy-debug-screen.png

# 2. Pull to remote scratch directory
needy proc exec -n -T --runner <RUNNER> -- \
  adb -s <SERIAL> pull /sdcard/needy-debug-screen.png "<REMOTE_DIR>/screen.png"

# 3. Copy to local directory
needy fs cp --runner <RUNNER> "remote:<REMOTE_DIR>/screen.png" ./artifacts

# 4. Delete temporary file on device
needy proc exec -n -T --runner <RUNNER> -- \
  adb -s <SERIAL> shell rm -f /sdcard/needy-debug-screen.png
```

For UI hierarchy inspection, follow the same file-pull pattern with `uiautomator dump /sdcard/needy-debug-ui.xml`.

## 6. Port forwarding (`forward` / `reverse`)

Track every rule you add and remove it before finishing:

```sh
needy proc exec -n -T --runner <RUNNER> -- adb -s <SERIAL> reverse tcp:8080 tcp:8080
# Cleanup:
needy proc exec -n -T --runner <RUNNER> -- adb -s <SERIAL> reverse --remove tcp:8080
```
