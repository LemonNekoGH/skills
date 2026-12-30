# OTA (`itms-services://`) Fallback Guide

> **Policy**: Use OTA **only** when the target iOS device is **not connected to any Wi-Fi LAN** (for example, cellular-only 4G/5G where iOS RemotePairing TCP port `49152` is unavailable even if EasyTier is up). If the device is on any Wi-Fi LAN with EasyTier, use direct `pymobiledevice3 --remotepairing-host` instead.

## Requirements for iOS OTA installation

1. **Signed `.ipa` archive**:
   - The `.ipa` must contain `Payload/<AppName>.app/` signed with:
     - **Ad Hoc** distribution profile containing the target device's UDID, **or**
     - **Apple Development** profile containing the target device's UDID (works on iOS 16+ with Developer Mode enabled), **or**
     - **In-House / Enterprise** distribution profile.
   - If you only have an Xcode-built `.app` directory, package it into a `.ipa` in `/tmp`:
     ```sh
     rm -rf /tmp/ota-stage && mkdir -p /tmp/ota-stage/Payload
     cp -R /path/to/App.app /tmp/ota-stage/Payload/
     (cd /tmp/ota-stage && zip -qr /tmp/App.ipa Payload)
     ```
2. **Trusted HTTPS URL**:
   - iOS `itunesstored` strictly requires `https://` with a **CA-trusted TLS certificate** for both `manifest.plist` and the `.ipa` download URL.
   - Plain `http://` fails immediately. Self-signed TLS fails unless its root CA is manually installed and enabled under `Settings > General > About > Certificate Trust Settings`.
   - Practical HTTPS options:
     - **Ephemeral tunnel (quickest, zero setup)**: `cloudflared tunnel --url http://127.0.0.1:<PORT>` (generates a temporary trusted `https://*.trycloudflare.com` URL) or `tailscale funnel <PORT>`.
     - **Your own HTTPS reverse proxy / static host**: Proxy to `127.0.0.1:<PORT>` (forwarding `Host` and `X-Forwarded-Proto: https`), or upload `App.ipa` and the generated `manifest.plist` to a trusted HTTPS object store (R2 / S3 / CDN).
3. **Open the link in iOS Safari**:
   - `itms-services://?action=download-manifest&url=...` triggers iOS's native install prompt reliably from **Safari**. Many in-app browsers/webviews ignore or block `itms-services://`.

## Step 1: Extract app metadata (if not already known)

On macOS, read `CFBundleIdentifier`, `CFBundleShortVersionString`, and `CFBundleDisplayName`/`CFBundleName` directly from the `.app`'s `Info.plist`:

```sh
plutil -p /path/to/App.app/Info.plist | grep -E "CFBundleIdentifier|CFBundleShortVersionString|CFBundleDisplayName|CFBundleName"
```

## Step 2: Start the bundled OTA server

Start `scripts/serve-ota.mjs` in a background task. By default it binds to `127.0.0.1` and generates a random unguessable token path (`/<token>/`) so temporary tunnel exposure does not leak the `.ipa` at a predictable URL.

```sh
node "$skill_dir/scripts/serve-ota.mjs" \
  --ipa /tmp/App.ipa \
  --bundle-id <BUNDLE_ID> \
  --version <SHORT_VERSION> \
  --title "<APP_NAME>" \
  --port 8787
```

It prints a JSON ready line with the local URL and token path (for example `{"event":"ready","url":"http://127.0.0.1:8787/<TOKEN>/",...}`).

Useful options:
- `--public-url https://ota.example.com`: Explicitly set the external HTTPS origin placed inside `manifest.plist` (optional when behind a reverse proxy or `cloudflared` that forwards `Host` and `X-Forwarded-Proto: https`; setting `--public-url` guarantees the exact origin).
- `--token <CUSTOM_TOKEN>` / `--no-token`: Override or disable the random URL token prefix.
- `--host 127.0.0.1`: Bind address (keep loopback when exposing through a tunnel or local reverse proxy).

The server automatically handles:
- `GET /<TOKEN>/` — mobile Safari install page with an `itms-services://` install button and direct manifest link.
- `GET /<TOKEN>/manifest.plist` — Apple OTA XML manifest (`application/xml`) with dynamically resolved `https://` IPA URL.
- `GET` and `HEAD /<TOKEN>/app.ipa` — `application/octet-stream` with `Content-Length`, `Accept-Ranges: bytes`, and HTTP `206 Partial Content` range responses (important for iOS `itunesstored` over cellular).

## Step 3: Expose over trusted HTTPS and smoke-test

Example with Cloudflare quick tunnel (in a second background task):

```sh
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8787
```

Wait for the `https://<random>.trycloudflare.com` URL in stderr/stdout, then verify both `manifest.plist` and `HEAD /app.ipa` return `200` with the expected HTTPS IPA URL before handing the link to the user:

```sh
curl -fsS "https://<PUBLIC_HOST>/<TOKEN>/manifest.plist" | grep -E "software-package|bundle-identifier|https://"
curl -fsSI "https://<PUBLIC_HOST>/<TOKEN>/app.ipa" | grep -iE "HTTP/|content-length|accept-ranges"
```

## Step 4: Hand off to the user

Give the user:
1. The exact HTTPS landing URL: `https://<PUBLIC_HOST>/<TOKEN>/`
2. Clear instructions: open the link in **iOS Safari**, tap **Install**, confirm the iOS system prompt, and return to the Home Screen to watch the app download and install.

## Step 5: Mandatory cleanup

As soon as the user confirms the app finished installing (or cancels):

1. Stop the HTTPS tunnel process (`cloudflared` / `tailscale funnel`).
2. Stop `serve-ota.mjs`.
3. Remove temporary staged files:
   ```sh
   rm -rf /tmp/ota-stage /tmp/App.ipa
   ```
