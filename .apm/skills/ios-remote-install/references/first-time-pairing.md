# First-Time Pairing & Bonjour TXT Preparation

Method #5 (`scripts/bridge-coredevice.mjs` — `dns-sd -i <enX> -P` + local TCP forwarder) bridges an EasyTier-connected iOS device directly into macOS's native `remotepairingd` / `xcrun devicectl` / Xcode stack. It requires two one-time preparation steps per `(Mac, iOS device)`.

## 1. Prerequisites on the iOS device

1. **Enable Developer Mode**: `Settings > Privacy & Security > Developer Mode` (reboot and confirm if newly enabled).
2. **Join EasyTier** on the iOS device and confirm its IPv4 appears in `easytier-cli peer` on the Mac.
3. **Connect to any Wi-Fi LAN**: iOS exposes CoreDevice RemotePairing on TCP port `49152` while on Wi-Fi (cellular-only does not expose port `49152`; use Method #6 OTA fallback in that case).

## 2. One-time CoreDevice pairing on the Mac (USB)

Before `remotepairingd` will authenticate a device over a bridged Bonjour advertisement, the device must already be paired with **this Mac's** CoreDevice (`~/Library/Containers/com.apple.CoreDevice.remotepairingd`):

1. Plug the iPhone/iPad into this Mac via USB once and unlock the screen.
2. Accept **Trust This Computer** on the iOS device (and enter the device passcode).
3. Verify macOS CoreDevice recognizes and pairs the device:
   ```sh
   xcrun devicectl list devices
   ```
   Confirm the device appears as `available (paired)` and record its `<UDID>`. (If it shows `connected` / unpaired, open Xcode's **Devices and Simulators** once or run `xcrun devicectl manage pair --device <UDID>`.)

## 3. One-time capture of `_remotepairing._tcp` Bonjour `identifier` and `authTag`

When advertising `_remotepairing._tcp` over mDNS, iOS includes an opaque `identifier` and a cryptographic `authTag` (SipHash-2-4 derived from the device's `altIRK`). macOS `remotepairingd` checks `authTag` locally to map the advertisement to the paired `<UDID>`. Because iOS `mDNSResponder` does not answer UDP `5353` over a VPN `utun` interface, capture these two fields once:

### Option A: From this Mac while temporarily on the same Wi-Fi LAN (recommended)

1. With the iOS device unplugged from USB and on the same Wi-Fi LAN as this Mac, browse `_remotepairing._tcp`:
   ```sh
   dns-sd -B _remotepairing._tcp local
   ```
2. For each instance name listed (a UUID such as `A1B2C3D4-...`), resolve its hostname and TXT record:
   ```sh
   dns-sd -L "<INSTANCE_UUID>" _remotepairing._tcp local
   ```
3. Match the resolved `<DeviceName>.local:49152` to your target device and record:
   - `identifier=<INSTANCE_UUID>`
   - `authTag=<BASE64_TAG>`
   - `minVer` (typically `8`) and `ver` (e.g. `26`)
   - Hostname (e.g. `<DeviceName>.local`)

### Option B: Directly on the iOS device (when already on a remote Wi-Fi LAN)

If the device is already paired with this Mac but physically away on another Wi-Fi LAN:

1. On the iPhone/iPad, open a local Bonjour browser app (for example **Discovery – DNS-SD Browser** from the App Store).
2. Expand **`_remotepairing._tcp.`** and tap the entry matching `<DeviceName>.local:49152`.
3. Copy `identifier`, `authTag`, `minVer`, and `ver`.

### Reuse & security notes

- `(identifier, authTag)` remains valid across iOS reboots, Wi-Fi network changes, and EasyTier IP changes for as long as the device remains paired with this Mac.
- Store saved device metadata locally (for example in your personal password manager or a private local config with `chmod 600`) — **never** commit personal UDIDs, EasyTier IPs, or `authTag` records to git.

## 4. Verify over EasyTier

Once the device is on a remote Wi-Fi LAN + EasyTier:

```sh
nc -zv -G 3 <EASYTIER_IP> 49152

node "$skill_dir/scripts/bridge-coredevice.mjs" \
  --target-ip <EASYTIER_IP> \
  --identifier <BONJOUR_IDENTIFIER> \
  --auth-tag <BONJOUR_AUTH_TAG> \
  --udid <UDID> \
  --hostname <DEVICE_NAME>.local
```

Wait for `{"event":"ready",...}`, then verify `xcrun devicectl device info apps --device <UDID>` returns the installed app list. Stop `bridge-coredevice.mjs` once verified.

## 5. Cross-platform alternative (Linux / Windows hosts without `dns-sd` or `devicectl`)

If you must install onto an EasyTier-connected iOS device from a **Linux or Windows** machine where macOS `dns-sd` and `xcrun devicectl` are unavailable, you can use `pymobiledevice3` (v11+) directly over EasyTier IP without root or Bonjour:

1. **One-time USB bootstrap** on that host (writes `~/.pymobiledevice3/remote_<UDID>.plist`):
   ```sh
   pymobiledevice3 lockdown pair --udid <UDID>
   pymobiledevice3 lockdown remotepairing --pair --udid <UDID>
   ```
   (Or on iOS 27+ while temporarily on the same Wi-Fi LAN: `pymobiledevice3 remote pair-host`, then open `Settings > Developer > Paired Macs` on the iOS device and enter the 6-digit PIN.)
2. **Install directly over EasyTier IP** (TCP `49152`, pure-Python userspace tunnel; do **not** use `--mobdev2-host` on port `62078`):
   ```sh
   pymobiledevice3 apps install \
     --remotepairing-host <EASYTIER_IP> \
     --udid <UDID> \
     --developer \
     <PATH_TO_APP_OR_IPA>
   ```
   Note: If copying a USB-bootstrapped `remote_<UDID>.plist` to another machine with a different hostname (`platform.node()`), add the original pairing host's `host_identifier` (`uuid.uuid3(uuid.NAMESPACE_DNS, orig_hostname).upper()`) to the plist or re-pair on that host.
