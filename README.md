# LemonNeko Skills

Reusable agent skills for [Agent Package Manager (APM)](https://github.com/microsoft/apm).

| Skill | Purpose |
| --- | --- |
| [deskfleet-device-testing](.apm/skills/deskfleet-device-testing/SKILL.md) | Run live DeskFleet real-device tests against a production or staging backend with an isolated host daemon, Release iOS build, and port-forward-safe Web preview proxy. |
| [deskfleet-ui-showcase](.apm/skills/deskfleet-ui-showcase/SKILL.md) | Launch a deterministic, login-free DeskFleet UI showcase server with preloaded fleet hierarchy and full session snapshots without modifying the DeskFleet repository. |
| [needy-remote-command](.apm/skills/needy-remote-command/SKILL.md) | Run commands, manage detached processes, and copy files on remote machines enrolled as `needy` runners. |
| [needy-remote-debug](.apm/skills/needy-remote-debug/SKILL.md) | Debug physical Android, iOS, or LAN devices attached to or reachable from a remote machine via `$needy-remote-command`. |
| [screen-recording](.apm/skills/screen-recording/SKILL.md) | Record UI flows with an eased cursor, click effects, action labels, and marked wait acceleration. |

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

Run the DeskFleet Web preview proxy tests with Node.js:

```sh
node --test tests/deskfleet-web-prod-proxy.test.mjs
```

Run the compositor tests with Node.js and FFmpeg/ffprobe installed:

```sh
node --test tests/render-recording.test.mjs
```

Run the scrolling regression tests with agent-browser and its Chrome browser installed:

```sh
node --test tests/present-scroll.test.mjs
```

## License

[MIT](LICENSE).
