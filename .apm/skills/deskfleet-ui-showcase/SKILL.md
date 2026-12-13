---
name: deskfleet-ui-showcase
description: Launch a deterministic, login-free DeskFleet UI showcase server with preloaded fleet hierarchy, full-featured session snapshots, and error-state views without modifying the DeskFleet repository. Use when styling, inspecting, testing, or recording DeskFleet frontend components and session UI states.
---

# DeskFleet UI Showcase

Start a deterministic, login-free DeskFleet renderer preview against any DeskFleet checkout or worktree without modifying tracked repository files or starting a local daemon.

## Why this skill is deterministic

Do not invent ad-hoc mock data in the target repository. This skill bundles fixed TypeScript fixtures and an in-memory `DeskfleetDesktopApi` host in `assets/`:

- `assets/dev-showcase-fixtures.ts`: Preloaded Team, online/offline Machines, Workspaces, Worktrees, Providers, Git status/diff/branches, and full `AgentSnapshot` + `AgentEvent[]` streams.
- `assets/dev-showcase.ts`: Interactive in-memory `CentralApi`, `LocalChannelsApi`, and desktop settings/provider handlers.
- `assets/bootstrap.ts`: Injects `window.deskfleet` before `apps/desktop/src/renderer/src/main.ts` runs.
- `assets/bootstrap-web.ts`: Boots the Capacitor/web target (`--target web`) with `configureClient`, iOS keyboard inset sync, and native Capacitor bridge hooks (`selectionMenu`, `speech`, `haptic`) when available.
- `scripts/serve-showcase.mjs`: Runs `apps/desktop/vite.renderer.config.ts` (or `apps/web/vite.config.ts` with `--target web`) with an in-memory Vite plugin that wires bootstrap, initial route navigation, and pre-expanded session disclosures without touching any file in the DeskFleet checkout.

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

The script prints a JSON receipt with `status: "ready"` and the URLs for each preloaded view.

## Preloaded routes and UI coverage

Open the printed URLs with `agent-browser` or a desktop browser:

1. **Primary Showcase Session (`#/sessions/sess-showcase`)**
   - **Completed Historical Turn (`Worked for 14s`)**: Pre-expanded 3-level sticky disclosure hierarchy (`Worked for 14s` → `3 tool calls · 2 thoughts` → multi-line `session-sticky.css` diff) followed by a final assistant summary outside the work group.
   - **Multi-block User Prompt**: Markdown text, embedded `resource` pasted snippet, and `resource_link` file chip (`SessionView.vue`).
   - **Plan Card (`AgentPlan`)**: `completed`, `in_progress`, and `pending` plan items.
   - **Reasoning (`agent_thought_chunk`)**: Pre-expanded multi-paragraph standalone thinking block for sticky collapse testing.
   - **Tool Call Cards (`AgentToolCall`)**:
     - `execute` (`tool-cmd-check`): Pre-expanded with recorded ANSI terminal output (`AgentTerminal`) and `Exited (0)` badge.
     - `edit` (`tool-edit-session-view`): Pre-expanded with `+18 -4` line stats and `oldText` / `newText` code diff (`diff` block).
     - `search` (`tool-search-1`): Completed search with file locations.
     - `other` (`tool-mcp-query`): Completed MCP `sqlite.query` call.
     - `execute` (`tool-failed-probe`): Failed command (`status: "failed"`).
   - **Media Blocks**: Inline SVG `image` preview, inline Mermaid diagram, and playable WAV `audio` block.
   - **Assistant Rich Text**: Heading, bullet list, clickable Markdown, SVG, and Mermaid file preview links (`docs/guide/preview-guide.md` with relative `./architecture.svg` and `../api.md` fixtures resolved via `basePath`, plus `docs/guide/architecture.svg` and `docs/guide/preview-flow.mmd`), GFM table, and syntax-highlighted TypeScript code block.
   - **Bottom Composer & Controls**:
     - Pending `Permission Request` card (`Allow once`, `Always allow in session`, `Reject` buttons work interactively).
     - Queued `AgentBacklog` input item (`Send now`, `Edit`, `Remove`).
     - `AgentUsage` context window ring (`68,420 / 200,000` tokens, `$0.1845`).
     - Provider / Model / Mode / Reasoning effort configuration selector (`Claude Code · Claude Sonnet 4.5 · High`) and `/plan`, `/review`, `/compact`, `/test` slash commands.
2. **Machine-scoped Session (`#/sessions/sess-machine-home`)**
   - Displays an unread session directly under `Studio MacBook Pro` with no owning Workspace (`workspaceId` omitted).
3. **Error State Session (`#/sessions/sess-error`)**
   - Displays a session in `lifecycle: "error"` with the top `ErrorNotice` banner, failed turn state, and a pending interactive elicitation form card.
3. **Archived Sessions (`#/sessions/archived`)**
   - Displays `sess-archived` with restore/delete controls.
4. **Scheduled Tasks (`#/schedules` and `#/schedules/sched-nightly-triage`)**
   - Preloaded daily (active with recent run history), weekly (paused), manual, and interval scheduled tasks across `Studio MacBook Pro` and `Build Runner us-east`, with interactive create/update/run/delete RPC handlers.
5. **Super Agent, Remote Desktops & Device Control (`#/super-agent`, `#/desktops`, `#/machines/machine-runner/control`, `#/machines/machine-studio/control`)**
   - Preloaded Super Agent conversations, live `SystemStatus` telemetry (including battery state on `Studio MacBook Pro`), interactive 60 fps remote desktop WebRTC stream, dual-pane file transfer queue, loopback TCP `PortsApi` forwarding rules (`127.0.0.1:5173 → 127.0.0.1:5173` and `127.0.0.1:15432 → 127.0.0.1:5432`), and per-machine interactive shell terminals on `Build Runner us-east` and `Studio MacBook Pro`.
6. **Multi-turn Audio Outline Session (`#/sessions/sess-long-outline`)**
   - Preloaded 15-turn conversation under `deskfleet` so `AgentOutline` renders a full 15-bar waveform, with a default-collapsed thinking block and completed tool diff in Turn 1 for verifying offscreen virtualized + collapsed-block session search.
7. **Orchestration & Session References Session (`#/sessions/sess-orchestration`)**
   - Preloaded parent session under `deskfleet` with a resolved `@session` user mention block, promoted local (`deskfleet_session_create`) and remote (`deskfleet_remote_session_create`) session orchestration tool calls, inline `deskfleet://sessions/...` and `deskfleet://machines/.../sessions/...` Markdown links, and child sessions (`sess-child-audit` on `machine-studio` and `sess-remote-build` on `machine-runner`) carrying delegated `origin` lineage for parent-session navigation.
8. **Query overrides**
   - `?theme=dark` (default) or `?theme=light` switches the initial appearance theme.
   - `?platform=darwin` (default), `?platform=win32`, `?platform=linux`, or `?platform=web` switches platform chrome behavior.
   - `?locale=en-US` sets the initial UI locale.
   - `?mobile=1` sets `mobile: true` on the showcase client adapter.
   - `?offline=1` marks the local showcase machine offline so offline/archived read-only UI paths can be verified deterministically.
   - `?mobileBottomBar=1` pre-enables the compact bottom navigation bar appearance setting.
   - `?route=new#/` opens the New Session view directly without redirecting `#/` to `#/sessions/sess-showcase`.
   - `?emptyCatalog=1` clears preloaded sessions and session worktrees so zero-session onboarding (`FirstTaskGuide` on `#/`) renders deterministically.
   - `?dynamicHue=1&outlineAudio=1&outlineAudioRgb=1` pre-enables dynamic theme hue and deterministic synthetic stereo audio-reactive RGB outline playback (via `OutlineAudioApi`).
   - `?nativePorts=1` (with `--target web` on Capacitor Android/iOS) routes showcase `PortsApi` calls through native `DeskFleetBridge.portsCall` so real loopback listeners and Android's `PortForwardingService` foreground notification can be exercised without login.

## Inspecting with `agent-browser`

1. Start `serve-showcase.mjs` in a background task and wait for its JSON readiness output.
2. Open `http://127.0.0.1:<port>/#/sessions/sess-showcase` in `agent-browser`.
3. Edit styles or Vue components in `packages/components/src/`; Vite HMR updates the showcase live while `git status` only reflects your real product edits.
4. Stop the background server task when finished.

## Protocol maintenance

When DeskFleet's provisional protocol types in `packages/protocol/src/*` or `packages/client/src/*` add new required fields, update `assets/dev-showcase-fixtures.ts` and `assets/dev-showcase.ts` in this skill directory so future runs stay deterministic.
