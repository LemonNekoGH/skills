# iOS Release Build and Troubleshooting

## 1. Physical iOS Release Build & Install

### Enumerate paired physical devices

```sh
xcrun devicectl list devices
```

Pick the target physical device's `UDID` (for example, `available (paired)` and `Reality: physical`).

### Build Web assets pointing at the live backend + sync Capacitor iOS

```sh
VITE_DESKFLEET_SERVER_URL=https://deskfleet.yetanother.ai \
  mise exec -- pnpm --filter @deskfleet/web build

mise exec -- node scripts/build-ios-viewer.ts --release --target aarch64-apple-ios

VITE_DESKFLEET_SERVER_URL=https://deskfleet.yetanother.ai \
  mise exec -- pnpm --filter @deskfleet/web exec cap sync ios
```

### Build Release `.app` and install onto the physical device

Check the available schemes/targets under `apps/web/ios/App` (for example `App` or a `+` dev bundle identifier scheme if configured in Xcode):

```sh
xcodebuild -project apps/web/ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination "id=<DEVICE_UDID>" \
  -derivedDataPath /tmp/deskfleet-ios-derived \
  -allowProvisioningUpdates \
  build
```

Install the built `.app` onto the locked device:

```sh
xcrun devicectl device install app \
  --device <DEVICE_UDID> \
  /tmp/deskfleet-ios-derived/Build/Products/Release-iphoneos/<APP_NAME>.app
```

If `xcrun devicectl list devices` reports the target iPhone/iPad as `unavailable` because it is on a remote Wi-Fi LAN over EasyTier (with no same-LAN `needy` runner) or on cellular only, install the built `.app` via `$ios-remote-install` instead.

Clean up `/tmp/deskfleet-ios-derived` when finished if desired.

## 2. Failure Modes and Fixes

| Symptom | Root cause | Fix |
| --- | --- | --- |
| Remote desktop is sluggish (~11 fps) on iPhone or Mac host | Built Debug Rust (`native:debug` or Debug `desktop-viewer` XCFramework / Xcode Debug config) | Rebuild with `mise run native:release`, `scripts/build-ios-viewer.ts --release --target aarch64-apple-ios`, and Xcode `-configuration Release`. |
| Installed iOS app launches to a white screen | `apps/web/dist` was built without `VITE_DESKFLEET_SERVER_URL` pointing to a reachable HTTPS backend | Rebuild `apps/web` with `VITE_DESKFLEET_SERVER_URL=https://deskfleet.yetanother.ai` and re-run `cap sync ios`. |
| DeskFleet Port Forwarding Web Preview shows a white screen on iPhone (Vite dev) | Vite dev hardcodes `VITE_DESKFLEET_SERVER_URL=http://localhost:<port>` which does not match iPhone's random forwarded local port (`127.0.0.1:<localPort>`), plus HMR/ESM waterfall fails over tunnel | Build `apps/web/dist` with `unset VITE_DESKFLEET_SERVER_URL` so `main.ts` uses `location.origin`, and serve via `scripts/serve-web-prod-proxy.mjs`. |
| Web Preview `<iframe>` on iOS white-screens with `Error: "DeskFleetBridge" plugin is not implemented on ios` | iOS Capacitor `WKWebView` leaks `window.webkit.messageHandlers.bridge` into cross-origin iframes without `PluginHeaders`, fooling `@capacitor/core` into `isNativePlatform() === true` | `serve-web-prod-proxy.mjs` injects `window.CapacitorCustomPlatform = { name: "web", plugins: {} }` whenever `window !== window.top`. |
| Login fails with `access denied` (`POST /api/auth/captcha/challenge -> 403`) inside Web Preview `<iframe>` | iOS WKWebView strips third-party cookies (`deskfleet_csrf`, `deskfleet_session`) inside cross-origin `capacitor://localhost` → `http://127.0.0.1:<port>` iframes | Keep `serve-web-prod-proxy.mjs`'s fallback cookie jar enabled (default) or open the forwarded URL in top-level Safari via the Web Preview external-link button. |
| Remote desktop connects, `deskfleet-input` receives `{"type":"ready"}`, but never receives new host events (e.g. `textInputFocus`) | Client connected to the pre-installed host machine instead of the isolated test host `machineId` | Run `serve-web-prod-proxy.mjs --debug` and inspect `[api-req] POST /api/peers body={"teamId":...,"machineId":...}` to verify the target `machineId`. |
| macOS headless test daemon returns `-25204` (`kAXErrorCannotComplete`) on system-wide AX focus or needs live AX debugging | System-wide AX element can fail in headless/launchd contexts; or need live AX role trace | Restart the isolated test daemon with `RUST_LOG=deskfleet_input=debug,deskfleet_native::input=debug` (keeping `DESKFLEET_DAEMON_DIRECTORY` intact so registration persists). |
