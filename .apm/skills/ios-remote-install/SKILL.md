---
name: ios-remote-install
description: Install, verify, launch, and manage signed iOS .app/.ipa builds on physical iPhones or iPads (T5) when the device is NOT on local USB/LAN and its Wi-Fi LAN has NO needy runner. Implements tiers 5 and 6 of the iOS install ladder: (5) EasyTier IP direct via macOS `dns-sd -i <enX> -P` + local TCP forwarding (`scripts/bridge-coredevice.mjs`) into native `xcrun devicectl` / Xcode (with first-time pairing and Bonjour TXT preparation), and (6) HTTPS OTA (`itms-services://`, `scripts/serve-ota.mjs`) ONLY when the device is not connected to any Wi-Fi LAN (cellular-only). Do not use for devices attached to or on the LAN of an enrolled needy runner (use $needy-remote-debug) or for local USB/same-LAN installs where `xcrun devicectl` already sees the device as available.
---

# Remote iOS App Install (EasyTier CoreDevice Bridge + Cellular OTA Fallback)

Install and verify signed iOS builds (`.app` bundles or `.ipa` archives) on physical iPhones/iPads (T5) when neither local connectivity nor a same-LAN `needy` runner exists.

## Complete iOS installation ladder (strict priority order)

Always pick the **earliest** working method in this 6-level ladder:

| # | Method | When to use | Owner |
| --- | --- | --- | --- |
| 1 | **Local USB** | Device plugged into this host via USB (`xcrun devicectl` shows `wired`) | Local `xcrun devicectl` |
| 2 | **Remote USB via `needy`** | Device plugged into an enrolled remote `needy` runner | `$needy-remote-debug` |
| 3 | **Local Wi-Fi LAN** | Device on the same Wi-Fi LAN as this host (`xcrun devicectl` shows `localNetwork`) | Local `xcrun devicectl` |
| 4 | **Remote Wi-Fi LAN via `needy`** | Device on the same Wi-Fi LAN as an enrolled remote `needy` runner | `$needy-remote-debug` |
| 5 | **EasyTier `dns-sd -i` + local TCP forwarder** *(primary path of this skill)* | Device has joined EasyTier on **any** Wi-Fi LAN with **no `needy` runner** on that LAN | **`$ios-remote-install` (`scripts/bridge-coredevice.mjs`)** |
| 6 | **HTTPS OTA (`itms-services://`)** *(fallback path of this skill)* | **ONLY** when the device is **not connected to any Wi-Fi LAN** (e.g., cellular-only) | **`$ios-remote-install` (`scripts/serve-ota.mjs`)** |

- **Never jump to OTA (#6) if the device is on a Wi-Fi LAN with EasyTier**: complete first-time pairing / Bonjour TXT preparation (Step 2) and use #5 instead.
- **Non-macOS host note**: Method #5 uses macOS's `dns-sd` + `remotepairingd` + `xcrun devicectl`. If running from a Linux or Windows host, see the cross-platform `pymobiledevice3 --remotepairing-host` note in [First-Time Pairing Guide](references/first-time-pairing.md).

## Step 1: Preflight and target lock

Verify EasyTier connectivity, device UDID, and TCP port `49152` reachability before starting any bridge or install:

```sh
# 1. Resolve the device's EasyTier IP
easytier-cli peer

# 2. Check macOS CoreDevice pairing and look up <UDID> (State will show "unavailable" over EasyTier)
xcrun devicectl list devices

# 3. Probe CoreDevice RemotePairing TCP port 49152 directly over EasyTier IP
nc -zv -G 3 <EASYTIER_IP> 49152
```

Route immediately based on preflight:

| Preflight observation | Meaning | Next step |
| --- | --- | --- |
| Device already `available (paired)` in `xcrun devicectl list devices` | Local USB (#1) or local LAN (#3) already works | Install directly with `xcrun devicectl device install app --device <UDID> <APP>` (no bridge needed) |
| `49152` open + device paired in `devicectl` + Bonjour `(identifier, authTag)` known | Ready for Method #5 (`dns-sd -i` + local forwarder) | Go to **Step 3** |
| `49152` open + device not yet paired with this Mac OR `(identifier, authTag)` not yet recorded | Missing one-time preparation | Stop and complete **Step 2** ([First-Time Pairing & Bonjour Prep](references/first-time-pairing.md)) |
| EasyTier ping works, `49152` times out or refuses connection | Device may be off Wi-Fi (cellular-only) or asleep/locked | Confirm with the user whether the device is on Wi-Fi and awake; if genuinely **not on any Wi-Fi LAN**, go to **Step 4** (Method #6: OTA fallback) |
| Device missing from `easytier-cli peer` | EasyTier is off/suspended on iOS or device is offline | Ask user to wake device / enable EasyTier, or confirm off-Wi-Fi status before using **Step 4** |

## Step 2: First-time pairing & Bonjour TXT preparation

Read [First-Time Pairing & Bonjour Prep](references/first-time-pairing.md) for full details. Method #5 requires two one-time prerequisites per `(Mac, iOS device)`:

1. **CoreDevice pairing on this Mac (one-time USB)**:
   - Enable **Developer Mode** on the iOS device (`Settings > Privacy & Security > Developer Mode`).
   - Connect the device via USB once, tap **Trust This Computer**, and verify `xcrun devicectl list devices` lists its `<UDID>` (Xcode / Finder / `xcrun devicectl` stores the pairing inside macOS `remotepairingd`).
2. **Capture the device's `_remotepairing._tcp` Bonjour `identifier` and `authTag` once**:
   - **While temporarily on the same Wi-Fi LAN as the Mac**:
     ```sh
     dns-sd -B _remotepairing._tcp local
     dns-sd -L "<INSTANCE_NAME>" _remotepairing._tcp local
     ```
   - **Or directly on the iOS device** (even when already on a remote Wi-Fi LAN): open a Bonjour browser app (such as **Discovery – DNS-SD Browser**), inspect `_remotepairing._tcp.` → the device's entry, and copy `identifier`, `authTag`, `minVer`, and `ver`.
   - These values remain reusable across reboots and EasyTier IP changes as long as the device stays paired with this Mac (store them securely in your personal notes or local config — never commit them to git).

## Step 3: Method #5 — EasyTier `dns-sd -i` + local TCP forwarder (`xcrun devicectl`)

Why this bridge is needed:
- macOS `remotepairingd` discovers `_remotepairing._tcp` via Bonjour and filters out VPN `utun` interfaces; registering the service on a real local LAN interface (`dns-sd -i <enX> -P ... <BIND_IP>`) lets `remotepairingd` accept it.
- After authenticating on TCP `49152`, iOS opens a second sequential CoreDevice tunnel port (e.g. `59906`). `scripts/bridge-coredevice.mjs` forwards `49152`, watches `remotepairingd`'s `Got tunnel endpoint` log stream, automatically binds a 200-port sequential window around the discovered tunnel port, and exposes the device natively to `xcrun devicectl`, Xcode, and `pymobiledevice3 --native`.

### 1. Start the bundled CoreDevice bridge in a background task

```sh
node "$skill_dir/scripts/bridge-coredevice.mjs" \
  --target-ip <EASYTIER_IP> \
  --identifier <BONJOUR_IDENTIFIER> \
  --auth-tag <BONJOUR_AUTH_TAG> \
  --udid <UDID> \
  --hostname <DEVICE_NAME>.local
```

Wait for the `{"event":"ready",...}` JSON line (typically 5–10 seconds). The script auto-detects the active non-`utun` physical interface (`enX`) and local IPv4, registers `dns-sd -i <enX> -P`, forwards `49152`, triggers one `devicectl` probe to capture the sequential CoreDevice tunnel port from `remotepairingd`, and pre-binds the tunnel port window.

### 2. Install, verify, and launch natively with `xcrun devicectl`

```sh
# Confirm the device is available through CoreDevice
xcrun devicectl list devices | grep "<UDID>"

# Install signed .app bundle or .ipa archive
xcrun devicectl device install app --device <UDID> <PATH_TO_APP_OR_IPA>

# Verify installed version and bundle ID
xcrun devicectl device info apps --device <UDID> | grep "<BUNDLE_ID>"

# Launch the app (requires the device to be unlocked)
xcrun devicectl device process launch --device <UDID> <BUNDLE_ID>
```

Do **not** capture or mirror the user's personal unlocked iPhone/iPad screen without explicit user confirmation.

### 3. Clean up the bridge immediately after verification

Stop the background `bridge-coredevice.mjs` task (`SIGTERM`), which automatically terminates `dns-sd`, `log stream`, and all forwarded TCP sockets, then verify no stray processes remain:

```sh
pgrep -af "bridge-coredevice|dns-sd.*_remotepairing" || echo "CLEAN"
```

## Step 4: Method #6 — OTA (`itms-services://`) fallback (ONLY when off Wi-Fi)

Use this path **only** after confirming the target iOS device is **not on any Wi-Fi LAN** (cellular-only). Read [OTA Fallback Guide](references/ota-fallback.md) for full details.

1. Ensure you have a signed `.ipa` (pack `Payload/<Name>.app` into a `.ipa` zip if you only have a `.app`).
2. Start the bundled zero-dependency OTA server (`scripts/serve-ota.mjs`), which generates `manifest.plist`, supports `HEAD` and HTTP `206 Partial Content` byte ranges (needed by iOS `itunesstored` over cellular), and protects the download behind a random unguessable URL token:
   ```sh
   node "$skill_dir/scripts/serve-ota.mjs" \
     --ipa /tmp/App.ipa \
     --bundle-id <BUNDLE_ID> \
     --version <SHORT_VERSION> \
     --title "<APP_NAME>" \
     --port 8787
   ```
3. Expose `http://127.0.0.1:8787` over a **CA-trusted HTTPS** endpoint (e.g. `cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8787`, Tailscale Funnel, or an HTTPS reverse proxy).
4. Send the user the exact HTTPS landing page URL (`https://<PUBLIC_HOST>/<TOKEN>/`) to open in **iOS Safari** and tap **Install on iOS**.
5. **Cleanup immediately after installation completes**: stop both the HTTPS tunnel and `serve-ota.mjs`, and delete temporary `/tmp/*.ipa` staging files.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `xcrun devicectl list devices` still shows `unavailable` after starting bridge | Wrong `identifier` / `authTag`, device was never paired with this Mac's CoreDevice, or `dns-sd` bound to `utun` instead of physical `enX` | Verify `xcrun devicectl list devices` has the `<UDID>`, re-check `identifier`/`authTag` TXT values, and pass `--interface <enX> --bind-ip <LAN_IPV4>` explicitly if auto-detection picked the wrong NIC. |
| `CoreDeviceError error 4` (`tunnel connection failed`) on first command | Sequential tunnel port drifted past the bound window (or `--udid` was omitted so auto-probe did not run) | Inspect `bridge-coredevice.mjs` stdout for `tunnel_port_detected` (it auto-binds the new window) and retry once, or pass `--udid <UDID>` when launching the bridge. |
| `Locked: Unable to launch ... because the device was not, or could not be, unlocked` | App installation works while locked, but launching requires the device to be unlocked | Ask the user to unlock the device before running `devicectl device process launch`. |
| `nc -zv -G 3 <EASYTIER_IP> 49152` times out or refuses connection | Device is asleep/locked, EasyTier paused on iOS, or device is on cellular-only (not on any Wi-Fi LAN) | Ask user to wake the device and check Wi-Fi + EasyTier; if confirmed off Wi-Fi, switch to **Step 4 (Method #6: OTA fallback)**. |
| `ApplicationVerificationFailed` / `0xe8008015` on install | Provisioning profile does not include `<UDID>`, expired, or invalid code signature | Rebuild/resign with a profile containing `<UDID>` and verify with `codesign -dvvv <App.app>`. |
| OTA tap says "Cannot connect" or does nothing | `manifest.plist` served over plain HTTP / untrusted self-signed cert, or link opened in a non-Safari in-app webview | Serve behind a CA-trusted `https://` endpoint and open the landing page in **iOS Safari**. |
