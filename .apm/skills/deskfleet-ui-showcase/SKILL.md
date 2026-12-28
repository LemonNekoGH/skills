---
name: deskfleet-ui-showcase
description: DeskFleet-specific T1 login-free UI preview harness backed by the checkout's real @deskfleet/daemon in an isolated temporary directory without modifying the DeskFleet repository. Normally invoked by $e2e-acceptance for DeskFleet frontend/UI changes, or directly when styling and inspecting DeskFleet renderer components offline. Do not use for live-backend real-device tests (use $deskfleet-device-testing) or 3-OS sandbox E2E (use $deskfleet-cross-os-e2e).
---

# DeskFleet UI Showcase

Start a deterministic, login-free DeskFleet renderer preview against any DeskFleet checkout or worktree without modifying tracked repository files.

For full Before/After acceptance runs using this harness, follow
`$e2e-acceptance` and delegate capture, `--top-bar` step compositing, and
`verify.mjs` checks to `$screen-recording`.

Instead of re-implementing daemon RPCs and SQLite journals with hand-written mocks that drift, `serve-showcase.mjs` boots the target checkout's **real `@deskfleet/daemon` (`startDaemon()`)** inside an isolated temporary directory, seeds real Git repositories and deterministic ACP sessions via an in-process `AgentProvider`, and bridges the browser/mobile renderer to it over same-origin HTTP + SSE.

## Architecture

- `scripts/real-daemon.mjs`: Imports `startDaemon`, `AgentChannel`, `TerminalChannel`, `FilesService`, and `host-settings` directly from `--repo`. Creates a temporary workspace with two real Git repos (including staged, unstaged, and untracked changes plus Markdown/SVG/Mermaid/HTML/CSV preview fixtures), seeds providers, MCP servers, workspaces, schedules, 6 real sessions, and a real PTY shell, and exposes `/__showcase/bootstrap`, `/__showcase/events` (SSE), and `/__showcase/rpc` via Vite middleware. Cleans up the temporary directory on exit.
- `scripts/showcase-acp-provider.mjs`: Deterministic in-process `AgentProvider` injected into `startDaemon({ agentProvider })`. Emits realistic ACP events (plan, reasoning, tool calls, ANSI terminal output, code diffs, inline SVG/WAV media, preview links, slash commands, usage, permission prompt, elicitation form, 15-turn outline, failed turn) and responds interactively to live user prompts typed in the UI.
- `assets/daemon-bridge.ts`: Typed browser client connecting `LocalChannelsApi`, `CentralApi` (daemon-backed methods + thin cloud-account shell), `FilesApi`, and `HostSettings` to the Vite bridge.
- `assets/handlers/`: Thin browser-side adapters for non-daemon host surfaces only (`remote-desktop.ts` 60 fps canvas WebRTC stream, `ports.ts`, `speech.ts`, and Electron-shell `settings.ts`).
- `assets/dev-showcase.ts`, `assets/runtime-options.ts`, `assets/outline-audio.ts`: Composes `createDevShowcaseHost()`, parses query overrides, and drives optional synthetic stereo audio-reactive outline playback.
- `assets/bootstrap.ts` & `assets/bootstrap-web.ts`: Boot the desktop (`--target desktop`) or Capacitor/web (`--target web`) renderer via `createClientContainer`, `createStaticPortsClientPlugin`, and `configureClient`.
- `scripts/serve-showcase.mjs`: Starts the real showcase daemon alongside `apps/desktop/vite.renderer.config.ts` (or `apps/web/vite.config.ts`) without modifying any file in the DeskFleet checkout.

## Prerequisites

The target DeskFleet checkout must have dependencies installed and its native addon (`crates/node/deskfleet.node`) built for the current checkout:

```sh
cd "$deskfleet_repo" && pnpm --filter @deskfleet/native build:debug
```

## Start the showcase server

From the DeskFleet repository root (or pass `--repo /path/to/deskfleet`):

```sh
mise exec -- node "$skill_dir/scripts/serve-showcase.mjs" --repo "$deskfleet_repo"
```

Options:

- `--repo <path>`: Path to the DeskFleet checkout or session worktree (defaults to `process.cwd()`).
- `--port <number>`: Port to bind (defaults to `5179` or `DESKFLEET_SHOWCASE_PORT`, falling back to the next free port unless `--port` is explicitly passed).
- `--host <host>`: Host address (defaults to `127.0.0.1`).
- `--target <desktop|web>`: Serve the desktop renderer (`desktop`, default) or the Capacitor/mobile web app (`web`, suitable for pointing iOS Simulator / Android Emulator `CAPACITOR_DEV_SERVER_URL` at a live showcase without login).

The script prints a JSON receipt with `status: "ready"`, `mode: "real-daemon"`, `url`, `sessions` (allocated daemon session IDs), and ready-to-open `routes`.

## Preloaded routes and UI coverage

Use the exact URLs printed in the JSON receipt (session, workspace, and schedule IDs are allocated dynamically by the real daemon):

1. **Primary Showcase Session (`routes.showcaseSession`, default `#/sessions/1`)**
   - **Completed Historical Turn**: Pre-expanded 3-level sticky disclosure hierarchy (`Worked for …` → `3 tool calls · 2 thoughts` → multi-line `styles.css` diff) followed by a final assistant summary outside the work group.
   - **Multi-block User Prompt**: Markdown text, embedded `resource` pasted snippet, and `resource_link` file chip (`SessionView.vue`).
   - **Plan Card (`AgentPlan`)**: `completed`, `in_progress`, and `pending` plan items.
   - **Reasoning (`agent_thought_chunk`)**: Pre-expanded multi-paragraph standalone thinking block.
   - **Tool Call Cards (`AgentToolCall`)**: Pre-expanded `execute` with recorded ANSI terminal output (`AgentTerminal`), pre-expanded `edit` diff, `search`, local MCP `sqlite.query`, remote MCP screenshot, and a failed `execute` probe.
   - **Real Git Changes & File Previews**: Live staged, unstaged, and untracked changes in the temporary `deskfleet` Git repo, plus real `FilesService` previews for `docs/guide/preview-guide.md` (with relative `./architecture.svg` and `../api.md`), `.svg`, `.mmd`, `.html`, `.csv`, inline SVG/WAV media, and loopback web preview URL (`http://127.0.0.1:5173`).
   - **Interactive Bottom Composer & Controls**: Real pending `Permission Request` card (approving it lets the real daemon finish the turn and dispatch the queued `AgentBacklog` input), `AgentUsage` context window ring (`68,420 / 200,000` tokens, `$0.1845`), provider/model/mode/reasoning selector, slash commands (`/plan`, `/review`, `/compact`, `/test`), and live `@` references.
2. **Machine-scoped Unread Session (`routes.machineSession`)**
   - Unread session directly under `Studio MacBook Pro` with no owning Workspace (`workspaceId` omitted).
3. **Interactive Elicitation Session (`routes.elicitationSession`)**
   - Session paused on a real `requestElicitation` form card (submitting it resumes the turn through the real daemon).
4. **Error State Session (`routes.errorSession`)**
   - Session with a real daemon-recorded interrupted/failed turn and error state for inspecting error banners and retry controls.
5. **Archived Sessions (`routes.archivedSessions`, `#/sessions/archived`)**
   - Displays a real archived session with live restore and delete controls.
6. **Multi-turn Audio Outline Session (`routes.longOutlineAudio`)**
   - 15-turn conversation so `AgentOutline` renders a full 15-bar waveform, with a default-collapsed thinking block and tool diff in Turn 1.
7. **Scheduled Tasks (`routes.schedules`)**
   - Real daemon `ScheduledTasks` (daily active, weekly paused, manual) with live create/update/run/delete persistence.
8. **Super Agent, Remote Desktops & Device Control (`routes.superAgent`, `routes.remoteDesktops`, `routes.remoteControl`, `routes.localControl`)**
   - Real `SystemStatus` telemetry, real interactive PTY shell terminal (`TerminalChannel`), real `FilesService` directory browser, 60 fps canvas WebRTC remote desktop stream, loopback TCP `PortsApi` forwarding rules, and Super Agent view.
9. **Workspace Agent (`routes.workspaceAgent`)**
   - Owner Agent room backed by the real daemon's `machine.frontDesk` over `AgentChannel`.
10. **New Session & First-Task Onboarding (`routes.newSession`, `routes.firstTaskGuide`)**
    - Opens the New Session composer directly, or hides seeded sessions/workspaces to inspect `FirstTaskGuide`.
11. **Settings & Team Settings (`routes.appearanceSettings`, `routes.worktreesSettings`, `routes.mcpServersSettings`, `#/settings/*`, `#/team/settings/*`)**
    - Real `HostSettings`, `Providers`, `MCP Servers`, `Worktrees`, `Labs`, plus Team Plans & AI Usage views.

## Query overrides

All overrides work on both `--target desktop` and `--target web`:

- `?theme=dark` (default), `?theme=light`, or `?theme=system`
- `?platform=darwin` (desktop default), `?platform=win32`, `?platform=linux`, or `?platform=web` (web default)
- `?locale=en-US`, `?locale=zh-cmn-Hans-CN`, or `?locale=ja-JP`
- `?mobile=1` sets `mobile: true` on the client adapter
- `?offline=1` marks the local showcase machine offline for offline/read-only verification
- `?route=new#/` opens the New Session view without redirecting `#/` to the primary showcase session
- `?emptyCatalog=1` hides seeded sessions and workspaces so zero-session onboarding (`FirstTaskGuide`) renders deterministically
- `?onboarding=1` starts desktop onboarding at the machine-control step instead of skipping straight to complete
- `?workspaceAgent=1` or `?workspaceAgent=0` toggles Workspace Agent (Owner Agent) navigation mode
- `?dynamicHue=1&outlineAudio=1&outlineAudioRgb=1` pre-enables dynamic theme hue and deterministic synthetic stereo audio-reactive RGB outline playback (optional `?outlineAudioMaxWidth=` and `?outlineAudioDecayMs=`)
- `?nativePorts=1` (with `--target web` on Capacitor Android/iOS) routes showcase `PortsApi` calls through native `DeskFleetBridge.portsCall` so real loopback listeners and Android's `PortForwardingService` foreground notification can be exercised without login

## Inspecting with `agent-browser`

1. Start `serve-showcase.mjs` in a background task and wait for its JSON readiness output.
2. Open the printed `url` (or any URL from `routes`) in `agent-browser`.
3. Edit styles or Vue components in `packages/components/src/`; Vite HMR updates the showcase live while `git status` only reflects your real product edits.
4. Stop the background server task when finished (the daemon closes and deletes its temporary directory automatically).
