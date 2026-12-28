---
name: deskfleet-device-testing
description: DeskFleet-specific T3 real-device test harness against a production or staging backend (isolated local host daemon, physical iOS Release builds, and port-forward-safe mobile Web preview proxy) without disturbing the installed DeskFleet app or dirtying the checkout. Normally invoked by $e2e-acceptance when hardware-only real-device verification is required, or directly for live-backend physical device tests. Do not use for login-free deterministic UI previews (use $deskfleet-ui-showcase) or isolated 3-OS sandbox E2E (use $deskfleet-cross-os-e2e).
---

# DeskFleet Real-Device Testing

Test DeskFleet changes end-to-end on physical devices (native iOS app, mobile Web over Port Forwarding, and an isolated local host daemon) against a live backend (`https://deskfleet.yetanother.ai` by default) while keeping the repository clean and the installed DeskFleet app untouched.

When delivering Before/After acceptance evidence from this harness, follow
`$e2e-acceptance` (English UI/labels, privacy guardrails against mirroring
personal unlocked phones without confirmation, cleanup, and timing analysis)
and use `$screen-recording` for capture, compositing, and `verify.mjs` checks.

## Non-negotiable invariants

1. **Never touch the user's installed DeskFleet app or data**: Never kill `/Applications/NixApps/deskfleet.app` (or any installed app bundle), and never modify `~/.deskfleet`, `~/.local/share/deskfleet`, or `~/Library/Application Support/deskfleet`. Always isolate test daemons with `DESKFLEET_DAEMON_DIRECTORY=/tmp/deskfleet-test-host` (or another `/tmp` directory).
2. **Always build Release for remote desktop and native mobile viewers**: Debug Rust builds (`native:debug`, debug `desktop-viewer` XCFramework) drop remote desktop throughput to ~11 fps and make real-device testing unusable.
3. **Never dirty tracked files in the DeskFleet checkout**: Keep temporary proxies, cookie jars, and logs outside the repo (or run the bundled script in `scripts/`).
4. **Confirm which machine the client connects to**: When testing a new host daemon feature alongside the user's normal machine, verify the peer connects to the isolated test `machineId`, not the pre-installed host daemon.

## Track 1: Isolated test host daemon (connected to live backend)

Use this whenever you need a physical phone or browser to control your branch's `apps/daemon` + `@deskfleet/native` changes over a live backend.

1. **Build the Release native addon**:
   ```sh
   mise run native:release
   ```
2. **Start the isolated daemon in a background task**:
   ```sh
   rm -rf /tmp/deskfleet-test-host && mkdir -p /tmp/deskfleet-test-host
   DESKFLEET_DAEMON_DIRECTORY=/tmp/deskfleet-test-host \
     exec mise exec -- node apps/daemon/src/main.ts
   ```
   Wait for the `{"event":"ready","address":"http://127.0.0.1:<port>"}` log line.
   - **macOS TCC inheritance**: When launched from a DeskFleet-hosted agent session, the child `node` process inherits `/Applications/NixApps/deskfleet.app`'s Screen Recording and Accessibility grants.
   - **Restarting with debug logs without re-enrolling**: Keep `/tmp/deskfleet-test-host` intact (do **not** `rm -rf`) and restart with:
     ```sh
     DESKFLEET_DAEMON_DIRECTORY=/tmp/deskfleet-test-host \
       RUST_LOG=deskfleet_input=debug,deskfleet_native::input=debug \
       exec mise exec -- node apps/daemon/src/main.ts
     ```
3. **Prepare enrollment and pair with the user's team**:
   Ask the user for the target `teamId` (and backend URL if not `https://deskfleet.yetanother.ai`), then run:
   ```sh
   DESKFLEET_DAEMON_DIRECTORY=/tmp/deskfleet-test-host \
     mise exec -- node apps/daemon/src/main.ts prepare-enrollment \
     --server-url https://deskfleet.yetanother.ai --team-id <TEAM_ID>
   ```
   Give the user the printed identity/enrollment payload so they can register a temporary test machine in the backend UI and paste back the one-time credentials JSON (`{ machineId, teamId, token, originId }`).
4. **Complete enrollment and verify connectivity**:
   ```sh
   DESKFLEET_DAEMON_DIRECTORY=/tmp/deskfleet-test-host \
     mise exec -- node apps/daemon/src/main.ts enroll \
     --server-url https://deskfleet.yetanother.ai <<'EOF'
   <PASTE_CREDENTIALS_JSON>
   EOF

   DESKFLEET_DAEMON_DIRECTORY=/tmp/deskfleet-test-host \
     mise exec -- node apps/daemon/src/main.ts status
   ```
   Confirm `connected: true` and the expected `machineId` before asking the user to connect.

## Track 2: Physical iOS app build and install (Release)

Use this to install your branch's Capacitor + native Rust `desktop-viewer` build on a paired iPhone/iPad.

Read [iOS Release Build and Troubleshooting](references/ios-release-and-troubleshooting.md) for the exact `xcodebuild` and `xcrun devicectl` commands. Key requirements:

1. **Bake the live backend URL into `apps/web/dist`**: Build with `VITE_DESKFLEET_SERVER_URL=https://deskfleet.yetanother.ai` before `cap sync ios`. Omitting it causes a white screen on launch because the app falls back to an unreachable origin.
2. **Build Release for both Rust and Xcode**: Run `scripts/build-ios-viewer.ts --release --target aarch64-apple-ios` and `xcodebuild ... -configuration Release` so remote desktop decoding and NSH rendering run at full frame rate.
3. **Lock the target device UDID**: Enumerate paired devices with `xcrun devicectl list devices` and pass `--device <UDID>` explicitly when installing.

## Track 3: Mobile Web preview via DeskFleet Port Forwarding + live backend proxy

Use this to test `apps/web` mobile browser / PWA changes on a physical iPhone (inside DeskFleet's Web Preview or Safari) against a live backend **without** deploying to production.

Do **not** forward a Vite dev server (`vite dev`) over DeskFleet Port Forwarding: Vite dev hardcodes `VITE_DESKFLEET_SERVER_URL`, fires hundreds of unbundled ESM/HMR requests, and fails when the phone binds a random forwarded loopback port (`http://127.0.0.1:<localPort>`).

1. **Build `apps/web/dist` WITHOUT `VITE_DESKFLEET_SERVER_URL`**:
   ```sh
   unset VITE_DESKFLEET_SERVER_URL
   mise exec -- pnpm --filter @deskfleet/web build
   ```
   With `import.meta.env.DEV === false` and `VITE_DESKFLEET_SERVER_URL` unset, `apps/web/src/main.ts` dynamically uses `location.origin`, which automatically matches whatever `http://127.0.0.1:<localPort>` DeskFleet Port Forwarding assigns on the phone.
2. **Start the bundled port-forward-safe proxy server** in a background task:
   ```sh
   mise exec -- node "$skill_dir/scripts/serve-web-prod-proxy.mjs" \
     --repo "$deskfleet_repo" \
     --backend https://deskfleet.yetanother.ai \
     --port 5175 \
     --cookie-jar /tmp/deskfleet-demo-cookies.json
   ```
   Pass `--debug` when troubleshooting to log client JS errors, `POST /api/peers` target `machineId`, and `deskfleet-input` DataChannel events via `/__debug_log`.
3. **Smoke-test with a spoofed forwarded `Host` header** before handing off to the user:
   ```sh
   curl -sS -H "Host: 127.0.0.1:49999" -o /dev/null -w "root=%{http_code}\n" http://127.0.0.1:5175/
   curl -sS -H "Host: 127.0.0.1:49999" -o /dev/null -w "spa=%{http_code}\n" http://127.0.0.1:5175/auth/login
   curl -sS -H "Host: 127.0.0.1:49999" -o /dev/null -w "api=%{http_code}\n" http://127.0.0.1:5175/api/auth/config
   ```
   All three must return `200`.
4. **Why the bundled proxy works inside iOS Web Preview `<iframe>`**:
   - Injects `window.CapacitorCustomPlatform = { name: "web", plugins: {} }` when `window !== window.top`, preventing `@capacitor/core` from misreading WKWebView's leaked `window.webkit.messageHandlers.bridge` as native iOS and crashing with `"DeskFleetBridge" plugin is not implemented on ios`.
   - Rewrites `Origin`/`Referer`/`Location` dynamically from `req.headers.host` and maintains a local fallback cookie jar across HTTP `/api/*` and WebSocket `/api/ws` upgrades, preventing iOS WKWebView cross-site iframe cookie stripping (`POST /api/auth/captcha/challenge -> 403`).
   - Strips `Strict-Transport-Security`, `Alt-Svc`, `X-Frame-Options`, and `Content-Security-Policy` headers from proxied responses.
5. **Hand off to the user**: Tell the user to forward port `5175` in DeskFleet Web Preview (or open the same forwarded URL in top-level Safari via the external-link button to test native Safari viewport/keyboard behavior without an outer iframe).

## Cleanup checklist

When the user finishes testing (or stops early):

1. Stop every background task started for the test (isolated test host daemon and `serve-web-prod-proxy.mjs`).
2. Delete temporary directories and scratch files:
   ```sh
   rm -rf /tmp/deskfleet-test-host /tmp/deskfleet-demo-cookies.json
   ```
3. Verify port `5175` (or chosen port) is free and the DeskFleet checkout is clean (`git status --short`).
4. Remind the user to remove any temporary test machines registered in their production team once no longer needed.
