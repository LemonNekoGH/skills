---
name: deskfleet-ui-showcase
description: Launch a deterministic, login-free DeskFleet UI showcase server with preloaded fleet hierarchy, full-featured session snapshots, and error-state views without modifying the DeskFleet repository. Use when styling, inspecting, testing, or recording DeskFleet frontend components and session UI states.
---

# DeskFleet UI Showcase

Start a deterministic, login-free DeskFleet renderer preview against any DeskFleet checkout or worktree without modifying tracked repository files or starting a local daemon.

## Architecture

Do not invent ad-hoc mock data in the target repository. This skill bundles typed fixtures and an in-memory host in `assets/`:

- `assets/fixtures/`: Preloaded domain fixtures (`constants.ts`, `fleet.ts`, `sessions.ts`, `schedules.ts`, `super-agent.ts`, `terminals.ts`, `files.ts`, and `disclosures.json`).
- `assets/handlers/`: Modular in-memory handlers (`state.ts`, `agent.ts`, `machine-rpc.ts`, `channels.ts`, `central.ts`, `remote-desktop.ts`, `files.ts`, `ports.ts`, `speech.ts`, `settings.ts`).
- `assets/dev-showcase.ts`: Composes `createDevShowcaseHost()` returning `{ api, ports }`.
- `assets/runtime-options.ts` & `assets/outline-audio.ts`: Shared query-parameter parsing, appearance settings, initial route redirection, and synthetic stereo audio-reactive outline playback.
- `assets/bootstrap.ts` & `assets/bootstrap-web.ts`: Boot the desktop (`--target desktop`) or Capacitor/web (`--target web`) renderer via `createClientContainer`, `createStaticPortsClientPlugin`, and `configureClient`.
- `scripts/serve-showcase.mjs`: Runs `apps/desktop/vite.renderer.config.ts` (or `apps/web/vite.config.ts`) with an in-memory Vite plugin that wires bootstrap, initial machine-route selection, and pre-expanded session disclosures (`assets/fixtures/disclosures.json`) without touching any file in the DeskFleet checkout.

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

The script prints a JSON receipt with `status: "ready"`, `url`, and `routes` for each preloaded view.

## Preloaded routes and UI coverage

Open the printed URLs with `agent-browser` or a desktop browser:

1. **Primary Showcase Session (`#/sessions/sess-showcase`)**
   - **Completed Historical Turn (`Worked for 14s`)**: Pre-expanded 3-level sticky disclosure hierarchy (`Worked for 14s` → `3 tool calls · 2 thoughts` → multi-line `styles.css` diff) followed by a final assistant summary outside the work group.
   - **Multi-block User Prompt**: Markdown text, embedded `resource` pasted snippet, and `resource_link` file chip (`SessionView.vue`).
   - **Plan Card (`AgentPlan`)**: `completed`, `in_progress`, and `pending` plan items.
   - **Reasoning (`agent_thought_chunk`)**: Pre-expanded multi-paragraph standalone thinking block for sticky collapse testing.
   - **Tool Call Cards (`AgentToolCall`)**:
     - `execute` (`tool-cmd-check`): Pre-expanded with recorded ANSI terminal output (`AgentTerminal`) and `Exited (0)` badge.
     - `edit` (`tool-edit-session-view`): Pre-expanded with `+18 -4` line stats and `oldText` / `newText` code diff.
     - `search` (`tool-search-1`): Completed search with file locations.
     - `other` (`tool-mcp-query` & `tool-remote-mcp-screenshot`): Completed local MCP `sqlite.query` and remote MCP screenshot card.
     - `execute` (`tool-failed-probe`): Failed command (`status: "failed"`).
   - **Media & Preview Links**: Inline SVG `image`, Mermaid diagram, playable WAV `audio`, clickable Markdown (`docs/guide/preview-guide.md` with relative `./architecture.svg` and `../api.md`), SVG (`docs/guide/architecture.svg`), Mermaid (`docs/guide/preview-flow.mmd`), HTML (`docs/guide/preview-card.html`), CSV (`docs/guide/metrics.csv`), and loopback web preview URL (`http://127.0.0.1:5173`), plus GFM table and syntax-highlighted TypeScript code block.
   - **Bottom Composer & Controls**:
     - Pending `Permission Request` card (`Allow once`, `Always allow in session`, `Reject`).
     - Queued `AgentBacklog` input item (`Send now`, `Edit`, `Remove`).
     - `AgentUsage` context window ring (`68,420 / 200,000` tokens, `$0.1845`) and provider quota metrics.
     - Provider / Model / Mode / Reasoning configuration selector (`Claude Code · Claude Sonnet 4.5 · High`), `/plan`, `/review`, `/compact`, `/test` slash commands, and `@` file/session/GitHub references.
2. **Machine-scoped Session (`#/sessions/sess-machine-home`)**
   - Unread session directly under `Studio MacBook Pro` with no owning Workspace (`workspaceId` omitted).
3. **Error State Session (`#/sessions/sess-error`)**
   - Session in `lifecycle: "provision_failed"` showing the top `ErrorNotice` banner, failed turn state, and an interactive pending elicitation form card.
4. **Archived Sessions (`#/sessions/archived`)**
   - Displays `sess-archived` with restore and delete controls.
5. **Multi-turn Audio Outline Session (`#/sessions/sess-long-outline`)**
   - 15-turn conversation under `deskfleet` so `AgentOutline` renders a full 15-bar waveform, with a default-collapsed thinking block and tool diff in Turn 1 for verifying virtualized offscreen search.
6. **Scheduled Tasks (`#/schedules` and `#/schedules/sched-nightly-triage`)**
   - Daily (active with recent run history), weekly (paused), manual, and interval tasks across `Studio MacBook Pro` and `Build Runner us-east`, with interactive create/update/run/delete handlers.
7. **Super Agent, Remote Desktops & Device Control (`#/super-agent`, `#/desktops`, `#/machines/machine-runner/control`, `#/machines/machine-studio/control`)**
   - Preloaded Super Agent conversations (with archive/restore/delete), live `SystemStatus` telemetry (including battery state on `Studio MacBook Pro`), interactive 60 fps WebRTC remote desktop canvas stream, dual-pane file transfer queue, loopback TCP `PortsApi` forwarding rules (`127.0.0.1:5173 → 127.0.0.1:5173` and `127.0.0.1:15432 → 127.0.0.1:5432`), and per-machine interactive shell terminals.
8. **Workspace Agent (`/?workspaceAgent=1#/workspaces/101/agent?machine=machine-studio&team=team-core`)**
   - Preloaded Owner Agent room with linked tickets, worker results, and verification table.
9. **New Session & First-Task Onboarding (`/?route=new#/`, `/?route=new&emptyCatalog=1#/`)**
   - Opens the New Session composer directly, or clears sessions/worktrees to inspect `FirstTaskGuide`.
10. **Settings & Team Settings (`#/settings/appearance`, `#/settings/*`, `#/team/settings/*`)**
    - Interactive Appearance, Host Settings (`Worktrees`, `Permissions`, `Preferences`), `Labs` (`session-defaults`), `Agents` (with workspace/MCP discovery), `MCP Servers`, `Team Plans & Usage`, and `Team AI Usage` (heatmap + daily session breakdown).

## Query overrides

All overrides work on both `--target desktop` and `--target web`:

- `?theme=dark` (default), `?theme=light`, or `?theme=system`
- `?platform=darwin` (desktop default), `?platform=win32`, `?platform=linux`, or `?platform=web` (web default)
- `?locale=en-US`, `?locale=zh-cmn-Hans-CN`, or `?locale=ja-JP`
- `?mobile=1` sets `mobile: true` on the client adapter
- `?offline=1` marks the local showcase machine offline for offline/read-only verification
- `?route=new#/` opens the New Session view without redirecting `#/` to `#/sessions/sess-showcase`
- `?emptyCatalog=1` clears preloaded sessions and session worktrees so zero-session onboarding (`FirstTaskGuide`) renders deterministically
- `?onboarding=1` starts desktop onboarding at the machine-control step instead of skipping straight to complete
- `?workspaceAgent=1` or `?workspaceAgent=0` toggles Workspace Agent (Owner Agent) navigation mode
- `?dynamicHue=1&outlineAudio=1&outlineAudioRgb=1` pre-enables dynamic theme hue and deterministic synthetic stereo audio-reactive RGB outline playback (optional `?outlineAudioMaxWidth=` and `?outlineAudioDecayMs=`)
- `?nativePorts=1` (with `--target web` on Capacitor Android/iOS) routes showcase `PortsApi` calls through native `DeskFleetBridge.portsCall` so real loopback listeners and Android's `PortForwardingService` foreground notification can be exercised without login

## Inspecting with `agent-browser`

1. Start `serve-showcase.mjs` in a background task and wait for its JSON readiness output.
2. Open `http://127.0.0.1:<port>/#/sessions/sess-showcase` in `agent-browser`.
3. Edit styles or Vue components in `packages/components/src/`; Vite HMR updates the showcase live while `git status` only reflects your real product edits.
4. Stop the background server task when finished.

## Protocol maintenance

When DeskFleet's protocol types in `packages/protocol/src/*` or `packages/client/src/*` change, update the corresponding module in `assets/fixtures/` or `assets/handlers/` and verify with `tsc --noEmit` against the DeskFleet checkout.
