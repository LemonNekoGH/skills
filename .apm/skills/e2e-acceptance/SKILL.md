---
name: e2e-acceptance
description: End-to-end reproduction, fix verification, and cross-platform acceptance workflow (Before/After evidence + timing analysis). Use as the default single entrypoint when verifying UI, backend, desktop, or mobile changes across Web, Electron, macOS, Windows, Linux, iOS, Android, or HarmonyOS—it automatically chooses the smallest honest environment (component preview, UI showcase, local daemon/login-free backend, mobile simulators, or rc VMs), coordinates project test harnesses and $screen-recording, delivers English post-composited 60 fps PR-ready MP4s or 2x screenshots, cleans up to zero idle memory, and reports a phase-by-phase timing breakdown. Do not use for standalone demo videos with no before/after acceptance scope (use $screen-recording directly).
---

# End-to-End Cross-Platform Acceptance

Verify software changes end-to-end—from reproducing the problem (`Before`) to
proving the fix (`After`) on the real affected platforms—delivering clean,
PR-ready visual evidence and a timing retrospective with zero idle runtime
leftovers.

Use this skill as the **single everyday entrypoint** for acceptance work. It
automatically routes to the right test harness, sandbox infrastructure, and
media toolbox so you do not have to juggle companion skills manually.

## Autonomous execution

Once the user asks to reproduce, verify, or produce Before/After acceptance
evidence, run the entire pipeline **100% autonomously end-to-end**—environment
selection, setup, Before/After capture, post-compositing, verification, cleanup,
and timing breakdown—without pausing mid-run for confirmation (pause only when
planning an approach, when a persistent host requires one-time admin elevation,
or before mirroring a user's personal unlocked physical phone).

- **Never pause in an ephemeral `rc` VM or emulator waiting for a human to click
  an OS permission popup.** Resolve permissions proactively via golden-image
  pre-authorization, `adb shell pm grant`, and non-interactive automation paths
  (`$rc-cross-os-lab` and `$screen-recording`).
- **Self-evolving loop:** When working inside the lab/skills repositories with
  image-build permissions, bake unavoidable ephemeral-VM permission grants into
  the golden base image and update the corresponding skill. During ordinary
  product PR acceptance (where you do not own the golden image or skills repo),
  do **not** stall or edit installed skill copies—record the missing grant under
  `Skill optimization opportunities` in the final report and surface the block
  explicitly.

## Step 1: Decide environment and evidence (two orthogonal axes)

Before launching any server, simulator, or VM, inspect `git diff --name-only`
(and the bug/feature scope) and declare a one-line decision along **both axes**
using the **Smallest Honest Environment** rule: pick the lowest tier that
actually executes the changed code path—never mock away the code under test,
and never spin up VMs for a pure renderer tweak.

### Axis 1 — Environment tier (where the code runs)

| Tier | Environment | Choose when `git diff` / behavior touches… | Companion skills / harnesses |
| --- | --- | --- | --- |
| **T1 · Offline UI preview** | Storybook / Histoire (isolated component) or login-free UI Showcase / local dev server (full page) | Pure frontend components, styles, client state, markdown/media/diff rendering, client-only interactions—no real backend APIs, daemon RPCs, OS-native APIs, or mobile bridges. | In DeskFleet: `$deskfleet-ui-showcase` (or Histoire). In other repos: local dev/story server. |
| **T2 · Local daemon / login-free backend** | Isolated local daemon and/or self-hosted login-free backend (`dev-seed` / mock auth) + browser or local Electron | Local daemon RPCs, PTY/terminals, file/git watchers, port forwarding, backend APIs, auth/session sync, or current-host Electron main/IPC/preload behavior. | Check the repo's `dev-seed` / local test scripts and isolate state in `/tmp` (in DeskFleet: `DESKFLEET_DAEMON_DIRECTORY=/tmp/...` + `--user-data-dir=/tmp/...`; never touch the user's installed app or data). |
| **T3 · Mobile simulators / emulators** *(physical device only for hardware-only bugs)* | iOS Simulator (`DeviceHub`), Android AVD, HarmonyOS `Emulator` (paired with T1 `--target web` preview or T2 login-free backend as needed) | Mobile layouts/gestures, soft keyboards, WebView quirks, Capacitor/native mobile bridges, or iOS/Android/HarmonyOS native code. Escalate to a physical device **only** for hardware-only behaviors. | `$screen-recording` (`mobile-preflight.mjs`, `ios-sim-touch.mjs`, `scrcpy`/`hdc`); for hardware-only tests: `$needy-remote-debug` or (in DeskFleet) `$deskfleet-device-testing`. |
| **T4 · Cross-OS containers / VMs** | Isolated self-hosted login-free backend + only the needed `$rc-cross-os-lab` OS workspaces (Linux X11, Windows Hyper-V GPU-P, macOS Tart) | Non-host OS behavior (e.g., Windows exit dialogs, Linux X11/Wayland, macOS Tart), OS-native capture/input/windowing, or multi-machine WebRTC/TURN/file transfer. Spin up **only** the required OS(es)—do not boot all three for a single-OS fix. | `$rc-cross-os-lab` + `$needy-remote-command`; for DeskFleet 3-OS full-mesh E2E: `$deskfleet-cross-os-e2e`. |

### Axis 2 — Evidence format × framing scope (what you capture)

| Framing scope | **2× static screenshot** *(no motion or multi-step flow)* | **60 fps PR MP4 video** *(motion, gesture, state transition, or cross-device flow)* |
| --- | --- | --- |
| **Component / tight region crop** | Color tokens, 1 px borders, badges, dark/light close-ups (Histoire story or tight control crop—sharper and faster than video). | Single-control interaction or animation (composer multiline Return, popover enter transition, hold-to-confirm ring, drawer slide). Crop tightly; avoid wasted full-desktop space. |
| **Full app / multi-window / multi-device** | Page layout, responsive breakpoints, header/sidebar/main-canvas spatial relationships. | Multi-panel navigation, flows opening OS UI (tray, exit dialog, Finder), same-host side-by-side windows, or cross-VM / multi-device side-by-side compositing. |

Declare the chosen pair up front in one line, for example:
`T1 (Showcase) · 60fps MP4 · Region Crop` or `T4 (Windows Hyper-V VM + local macOS) · 60fps MP4 · Side-by-Side`.

## Step 2: Before / After symmetry and language defaults

1. **Before vs. After isolation**:
   - Reproduce `Before` from a clean temporary `git worktree` (e.g. `origin/main` in `/tmp/...`) without dirtying the working checkout.
   - Verify `After` on the current branch with the **exact same** `(Environment Tier, Evidence Format, Framing Scope, Resolution, Locale, and Step Sequence)` so PR comparison tables align pixel-for-pixel.
   - **After-only exemption:** Skip `Before` when verifying a net-new feature that does not exist on `origin/main` (nothing meaningful to reproduce on base) or when the user explicitly requests `After`-only evidence.
2. **PR language default (English UI + English labels)**:
   - For PR-facing acceptance artifacts in English/public repositories, set **both the application UI locale and the step labels to English**—even if the chat conversation is in another language. Only use a non-English locale/label language when the target repo/PR is in that language or the user asks for a private demo in their language.
3. **Assert real application state, not pixels alone**:
   - After every meaningful action, verify DOM/logs/IPC/device state—never declare a passing fix solely from pixels.

## Step 3: Capture and composite via `$screen-recording`

Delegate all capture, compositing, and objective video verification to
`$screen-recording`:

1. **Keep raw captures clean and unlabeled (post-composite step labels outside the page)**:
   - Do **not** render step banners inside the page DOM (in-page banners obscure top toolbars/tabs, clip on narrow viewports, and force full re-recordings on copy tweaks).
   - Record clean unlabeled footage (with live pointer/click rings if using `present.mjs`, or post-composited pointer/click rings), recording step timestamps via `present.mjs mark --text "..."` (or each action's printed `at` epoch ms) relative to recording start `t0`.
   - Composite English step labels into an **external top caption bar** (`--normalize` handles VFR `agent-browser` WebM/MP4 and `scrcpy` MKV inputs in one pass, and `--top-bar` auto-expands at 2×/3× `logical_scale` so wrapped lines never overflow onto the app):
     ```sh
     node "$screen_recording_dir/scripts/render-recording.mjs" \
       --normalize \
       --input "$recording_dir/raw.mp4" \
       --timeline "$recording_dir/events.json" \
       --top-bar 72 \
       --mp4 "$recording_dir/after.mp4" --overwrite
     ```
2. **Multi-window and multi-machine layouts**:
   - **Same host, multiple windows/screens**: arrange windows side-by-side and capture them together in one clean region.
   - **Different VMs, physical hosts, or mobile devices**: capture each target cleanly, normalize VFR captures to 60 fps CFR (`compose-side-by-side.mjs --normalize`), align start offsets, and assemble 2, 3, or N panels side-by-side with `compose-side-by-side.mjs --panel ... --panel-label ...` (preserving `setsar=1`). Because `compose-side-by-side.mjs` already reserves its own `--top-bar` (default `96` px), **omit `--top-bar` (leave default `0`)** when running `render-recording.mjs` on that assembled file so step labels render inside the existing bar rather than stacking a second bar.
3. **Default delivery target: 60 fps GitHub-PR-ready MP4 (lossless not required)**:
   - For PR acceptance, deliver **60 fps CFR H.264 `yuv420p` `High@L5.1` `bt709` `+faststart` MP4** sized under GitHub's **10 MiB** attachment limit (default `-crf 18`; raise CRF slightly or tighten framing if over 10 MiB). Lossless RGB masters are only required as a delivery artifact when the user explicitly requests forensic evidence tier.
4. **Objective + visual verification**:
   - Run `$screen-recording/scripts/verify.mjs` on every delivered MP4 (checking clean decode, square SAR, no asymmetric narrow-viewport blank margin, monotonic timestamps, H.264 level ≤ 5.2, and `< 10 MiB` size).
   - Visually inspect key frames (intro, action/click, OS UI surface, end state—or a 2×2 contact sheet) to confirm readability, no leaked personal info, no frozen/blank frames, and no stray OS popups.
5. **Privacy guardrails**:
   - Never mirror a user's personal unlocked physical phone (e.g. via `DeviceHub.app` / `scrcpy`) without explicit confirmation; prefer simulators/emulators or clean test devices.
   - Keep required OS UI authentic (tray, dialogs, system settings), protected via window arrangement, tight cropping, and local redaction of personal details.

## Step 4: Zero-idle cleanup and raw-capture retention

Immediately after verification passes:

1. **Leave zero idle resident memory**: shut down every runtime process launched for acceptance—`rc` workspaces/VMs, local emulators/simulators, local Postgres/Valkey/Coturn/backends, Showcase/dev servers, headless browsers, and port-forward tunnels.
2. **Delete disposable scratch immediately**: remove failed takes, temporary `motion-frames/` / contact-sheet PNGs, and temporary `Before` git worktrees.
3. **Retain the latest passing unlabeled raw capture and `events.json`** until the PR merges or the session is archived, so label wording or timing tweaks take 5–15 seconds via `render-recording.mjs --overwrite` without relaunching environments.

## Step 5: Deliver with mandatory timing & bottleneck analysis

Every acceptance report must include:

1. **Decision summary**: chosen `(Environment Tier, Evidence Format, Framing Scope)` and exact artifact dimensions (`W×H`, fps, MiB) as valid CommonMark `file://` links so downstream PR tables stay equal-width.
2. **Verification summary**: passed assertions, `verify.mjs` result (including any warnings), known encoder/platform limits, and untested scope.
3. **Recording & verification timing breakdown** *(always included so recurring bottlenecks feed back into skill improvements)*:

```markdown
### Acceptance timing & bottleneck analysis
- **Chosen profile**: T<1-4> · <MP4/Screenshot> · <Component/Full-App/Side-by-Side>
| Phase | Duration | Retakes / Notes |
| --- | ---: | --- |
| Environment & build | 0m 00s | … |
| Before reproduce & capture | 0m 00s | … |
| After verify & capture | 0m 00s | … |
| Post-composite & verify | 0m 00s | … |
| **Total** | **0m 00s** | **Retakes: N** |
- **Skill optimization opportunities**: <concrete friction encountered, or "None">
```

## Skill composition (what this skill delegates to)

- **`$screen-recording`**: Capture recipes, `present.mjs`, `render-recording.mjs`, `compose-side-by-side.mjs`, `verify.mjs`, `speed.mjs`, `mobile-preflight.mjs`, `ios-sim-touch.mjs`, `tart-vnc-record.mjs`.
- **`$rc-cross-os-lab`**: Provisioning and cleaning up Linux X11, Windows Hyper-V (GPU-P), and macOS Tart desktop workspaces.
- **`$needy-remote-command`** & **`$needy-remote-debug`**: Remote command execution, file transfer, and physical devices attached to remote runners.
- **Project-specific harnesses (e.g. DeskFleet)**: `$deskfleet-ui-showcase` (T1), `$deskfleet-device-testing` (T3 physical/live), `$deskfleet-cross-os-e2e` (T4 3-OS self-hosted mesh).
