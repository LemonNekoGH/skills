# LemonNeko Skills

Reusable agent skills for [Agent Package Manager (APM)](https://github.com/microsoft/apm).

## Which skill should I use?

You rarely need to pick among all 12 skills manually—start from the top rows for everyday delivery and verification:

| What you want to do | Invoke | Notes |
| --- | --- | --- |
| **Tackle multiple GitHub issues end-to-end with a swarm (grab-bag split → repro → git-evolution & lowest-primitive audit → multi-wave Challengers/Reviewers → optional `pr-demos` → CI shepherd)** | **`$issue-swarm`** | Splits unrelated grab-bag issues, de-jargons assigned Issue titles, traces `git log` evolution, enforces lowest-primitive fixes (no duplicate call-site workarounds), runs 3–4 randomized waves of fresh zero-context Challengers & Reviewers (`>+500`-line complexity reflection), publishes chart-first or real-component interactive demos to `LemonNekoGH/pr-demos` when helpful, throttles WIP during guided human review, and shepherds CI/rebases via one shared GraphQL watcher. |
| **Create, update, or cold-review a concise, self-contained GitHub PR with `gh --attach` media** | **`$pr`** | Matches the repository's `AGENTS.md` + `git log` title convention, writes self-contained plain language, picks only high-signal sections from its evidence menu (skipping visually redundant sections and CI-covered checks), aligns same-row media widths, verifies Mermaid rendering, and supports Cold-Reader review. |
| **Handle Baton async approvals, swarm signing etiquette, routing overrides, or diagnostics** | **`$baton`** | Transparent-first Baton v2 rules (`BATON_ASYNC=1` + `baton_await_approval`), multi-agent signing etiquette, optional `baton run [--target/--sudo]` overrides, read-only `batonctl` diagnostics, and strict denial/hardware-key boundaries. |
| **Reproduce Before, verify After across platforms, deliver 60 fps PR MP4s / 2× screenshots, and report timing bottlenecks** | **`$e2e-acceptance`** | **Primary verification entrypoint.** Enforces zero personal host-screen capture, automatically routes to the smallest privacy-safe honest environment (headless browser preview/backend, device-framebuffer mobile simulators, or isolated `rc` VMs/containers for all desktop/Electron/OS GUI work), and delegates to the harnesses & toolboxes below. |
| **Record, composite, or verify a standalone demo video** | **`$screen-recording`** | Clean media capture, presentation compositing (`--top-bar`, N-panel side-by-side), and `verify.mjs` toolbox. |
| **Install an iOS `.app`/`.ipa` remotely onto an EasyTier-connected iPhone/iPad (no same-LAN `needy` runner; cellular OTA fallback)** | **`$ios-remote-install`** | Bridges EasyTier IP into macOS CoreDevice / `xcrun devicectl` via `dns-sd -i` + local TCP forwarder (includes first-time pairing & Bonjour TXT prep), with HTTPS OTA (`itms-services://`) fallback only when off Wi-Fi. |
| **Direct low-level / specialist use only** | `$rc-cross-os-lab` · `$needy-remote-command` · `$needy-remote-debug` · `$deskfleet-ui-showcase` · `$deskfleet-device-testing` · `$deskfleet-cross-os-e2e` | Normally delegated automatically by `$e2e-acceptance` or `$issue-swarm`; invoke directly only when you specifically want that standalone infrastructure or DeskFleet harness. |

## Skills catalog

| Skill | Layer | Purpose |
| --- | --- | --- |
| [issue-swarm](.apm/skills/issue-swarm/SKILL.md) | **Orchestrator** | Autonomous multi-agent issue-to-merge workflow with grab-bag splitting, Issue title cleanup, git-evolution archaeology, lowest-primitive default safety (zero call-site workarounds), 3–4 randomized waves of fresh zero-context Challengers and Reviewers (`>+500`-line complexity reflection), chart-first & real-component interactive PR demos (`LemonNekoGH/pr-demos`), WIP-throttled guided human review ordering, and a single shared GraphQL CI/Rebase shepherd. |
| [pr](.apm/skills/pr/SKILL.md) | **Workflow** | Self-contained Draft PR authoring and zero-context Cold-Reader review: matches repo `git log` title conventions, selects only high-signal sections from `references/pr-body.md`, lists only non-CI verification, aligns same-row table media widths, verifies Mermaid rendering, and uploads media via `gh --attach`. |
| [baton](.apm/skills/baton/SKILL.md) | **Security / Signing** | Transparent-first Baton v2 signing rules (`BATON_ASYNC=1` + `baton_await_approval`), multi-agent signing etiquette, optional `baton run` overrides, read-only `batonctl` diagnostics, and strict denial/enclave boundaries. |
| [e2e-acceptance](.apm/skills/e2e-acceptance/SKILL.md) | **Entrypoint** | Universal reproduce → fix → cross-platform acceptance workflow with 2-axis environment/evidence routing, English post-composited top-bar labels, 60 fps PR MP4 delivery, zero-idle cleanup, and timing analysis. |
| [screen-recording](.apm/skills/screen-recording/SKILL.md) | Toolbox | Media capture (`present.mjs`, `tart-vnc-record.mjs`, `ios-sim-touch.mjs`, `mobile-preflight.mjs`), post-compositing (`render-recording.mjs`, `compose-side-by-side.mjs`, `speed.mjs`), and verification (`verify.mjs`). |
| [rc-cross-os-lab](.apm/skills/rc-cross-os-lab/SKILL.md) | Infra | Provision, schedule, and troubleshoot desktop-class Linux X11, Windows Hyper-V (with optional GPU-P), and macOS Tart workspaces on a multi-OS `rc` cluster. |
| [needy-remote-command](.apm/skills/needy-remote-command/SKILL.md) | Infra | Run commands, manage detached processes, and copy files on remote machines enrolled as `needy` runners. |
| [needy-remote-debug](.apm/skills/needy-remote-debug/SKILL.md) | Infra | Debug physical Android, iOS, or LAN devices attached to or reachable from a remote machine via `$needy-remote-command`. |
| [ios-remote-install](.apm/skills/ios-remote-install/SKILL.md) | Infra | Install and verify signed iOS `.app`/`.ipa` builds over EasyTier IP via macOS `dns-sd -i` + local TCP forwarding into native `xcrun devicectl` (`scripts/bridge-coredevice.mjs`, no same-LAN `needy` runner), including first-time pairing/Bonjour prep and cellular-only HTTPS OTA (`itms-services://`, `scripts/serve-ota.mjs`) fallback. |
| [deskfleet-ui-showcase](.apm/skills/deskfleet-ui-showcase/SKILL.md) | DeskFleet T1 | Login-free DeskFleet UI preview backed by the checkout's real `@deskfleet/daemon` without modifying the repo. |
| [deskfleet-cross-os-e2e](.apm/skills/deskfleet-cross-os-e2e/SKILL.md) | DeskFleet T4 | Self-hosted DeskFleet stack + Coturn TURN + 3-OS `rc` Electron clients for full-mesh remote terminals and 6-pair remote desktop E2E. |
| [deskfleet-device-testing](.apm/skills/deskfleet-device-testing/SKILL.md) | DeskFleet T5 | Live DeskFleet real-device tests against a production or staging backend (isolated host daemon, physical iOS Release build, port-forward-safe Web preview proxy). |

## Install

Install APM with its [installation guide](https://microsoft.github.io/apm/getting-started/installation/).

For a project, run:

```sh
apm install LemonNekoGH/skills --skill screen-recording --target codex
```

For all your projects, run:

```sh
apm install --global LemonNekoGH/skills --skill screen-recording --target codex
```

Replace `codex` with your agent target, such as `claude`, `cursor`, or `copilot`.
APM also accepts multiple targets, such as `--target codex,claude`.

These commands follow the [APM installation reference](https://microsoft.github.io/apm/reference/cli/install/).

## Needy remote skills

`needy-remote-command` and `needy-remote-debug` work together over an active `needy` control plane and enrolled runners:

- Install `needy` on your local machine and enroll the target machines as `needy` runners (`needy runner serve`).
- Install both skills when debugging devices attached to a remote runner:

```sh
apm install --global LemonNekoGH/skills --skill needy-remote-command --target codex
apm install --global LemonNekoGH/skills --skill needy-remote-debug --target codex
```

- Device debugging also requires the relevant platform tools on the remote runner (`adb` for Android; `xcrun devicectl`, `pymobiledevice3`, or `libimobiledevice` for iOS).

After installation, ask your agent:

```text
Use $needy-remote-command to inspect the remote machine and run the build check.
```

```text
I plugged my phone into the remote machine. Use $needy-remote-debug with $needy-remote-command to capture logs and inspect the crash.
```

## Remote iOS install over EasyTier / OTA

`ios-remote-install` implements tiers 5 and 6 of the iOS installation ladder when the iPhone or iPad is not on local USB/LAN and sits on a Wi-Fi LAN with **no `needy` runner** (or off Wi-Fi completely):

- **Method #5 (Wi-Fi + EasyTier)**: Bundles a zero-dependency Node.js CoreDevice bridge (`scripts/bridge-coredevice.mjs`) that registers `_remotepairing._tcp` on a local physical LAN interface via `dns-sd -i <enX> -P`, forwards TCP `49152` plus the auto-discovered sequential CoreDevice tunnel ports to the device's EasyTier IP, and lets native `xcrun devicectl` / Xcode install and manage apps directly (with first-time pairing & Bonjour TXT preparation, plus a `pymobiledevice3 --remotepairing-host` cross-platform note for Linux/Windows hosts).
- **Method #6 (off Wi-Fi / cellular-only)**: Bundles a zero-dependency Node.js OTA server (`scripts/serve-ota.mjs`) for `itms-services://` installation over any CA-trusted HTTPS tunnel or host.

```sh
apm install --global LemonNekoGH/skills --skill ios-remote-install --target codex
```

After installation, ask your agent:

```text
Use $ios-remote-install to install this signed iOS build onto my EasyTier-connected iPhone.
```

## Cross-OS `rc` lab and DeskFleet E2E skills

`rc-cross-os-lab` and `deskfleet-cross-os-e2e` compose with `needy-remote-command` and `screen-recording` to provision desktop-class Linux, Windows, and macOS workspaces and run end-to-end DeskFleet verification:

- Install `rc-cross-os-lab` alongside `needy-remote-command` for general cross-OS GUI or terminal testing on an `rc` cluster.
- Add `deskfleet-cross-os-e2e` and `screen-recording` when deploying a self-hosted DeskFleet stack and recording verified bidirectional remote desktop demos:

```sh
apm install --global LemonNekoGH/skills --skill needy-remote-command --target codex
apm install --global LemonNekoGH/skills --skill rc-cross-os-lab --target codex
apm install --global LemonNekoGH/skills --skill deskfleet-cross-os-e2e --target codex
apm install --global LemonNekoGH/skills --skill screen-recording --target codex
```

After installation, ask your agent:

```text
Use $rc-cross-os-lab with $needy-remote-command to spin up Linux X11, Windows Hyper-V, and macOS Tart desktop workspaces on the rc cluster.
```

```text
Use $deskfleet-cross-os-e2e with $rc-cross-os-lab, $needy-remote-command, and $screen-recording to deploy a self-hosted DeskFleet stack, verify the 6-pair remote terminal matrix, and deliver visually verified remote desktop recordings.
```

## Screen recording

The skill contains its cursor asset, browser overlay, scripts, and platform references.

The bundled cursor is a personal default. We recommend using your own cursor image for your recordings.
Pass `--cursor /path/to/cursor.png` to `present.mjs init` or `render-recording.mjs`.

Install the tools for your recording workflow:

- Node.js 22.15 or later for the helpers and compositor (wheel scrolling uses the built-in WebSocket client).
- FFmpeg and ffprobe for video processing and verification.
- [agent-browser](https://agent-browser.dev/) for browser control and capture.
- [auv](https://github.com/moeru-ai/auv) for native app control where supported, or another available platform controller.

The JavaScript tools use only the [Node.js standard library](https://nodejs.org/api/). No npm packages are required.
The compositor requires FFmpeg with the `drawtext`, `ass`, and `libx264rgb` components.
Device recordings also require the platform tools described in the skill.
APM installs the skill files. It does not install these external tools.

After installation, ask your agent:

```text
Use $screen-recording to record this UI flow with action labels and click effects.
```

## Development

Run the DeskFleet Web preview proxy and iOS remote-install (CoreDevice bridge + OTA server) tests with Node.js:

```sh
node --test tests/deskfleet-web-prod-proxy.test.mjs tests/ios-coredevice-bridge.test.mjs tests/ios-ota-server.test.mjs
```

Run the compositor, verifier, VNC recorder, and mobile helper tests with Node.js and FFmpeg/ffprobe installed:

```sh
node --test tests/render-recording.test.mjs tests/verify.test.mjs tests/compose-side-by-side.test.mjs tests/mobile-preflight.test.mjs tests/tart-vnc-record.test.mjs
```

Run the scrolling regression tests with agent-browser and its Chrome browser installed:

```sh
node --test tests/present-scroll.test.mjs
```

## License

[MIT](LICENSE).
