import type * as acp from "@agentclientprotocol/sdk/unstable"
import type {
  AgentElicitation,
  AgentEvent,
  AgentInput,
  AgentPermission,
  AgentRun,
  AgentSessionRecord,
  AgentSnapshot,
  AgentTurn,
} from "@deskfleet-repo/packages/protocol/src/agent.ts"
import {
  SHOWCASE_ARCHIVED_SESSION_ID,
  SHOWCASE_ERROR_SESSION_ID,
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_LONG_OUTLINE_SESSION_ID,
  SHOWCASE_MACHINE_SESSION_ID,
  SHOWCASE_PRIOR_TURN_ID,
  SHOWCASE_PROVIDER_SESSION_ID,
  SHOWCASE_REMOTE_MACHINE_ID,
  SHOWCASE_REMOTE_SESSION_ID,
  SHOWCASE_REMOTE_WORKSPACE_ID,
  SHOWCASE_SECONDARY_WORKSPACE_ID,
  SHOWCASE_SESSION_ID,
  SHOWCASE_TURN_ID,
  SHOWCASE_WORKSPACE_ID,
} from "./constants.ts"
import { SHOWCASE_SVG_BASE64, SHOWCASE_WAV_BASE64 } from "./files.ts"
import { SHOWCASE_AVAILABLE_COMMANDS, SHOWCASE_CONFIG_OPTIONS } from "./fleet.ts"
import { SHOWCASE_TERMINAL_OUTPUT } from "./terminals.ts"

export function createShowcaseSnapshot(): AgentSnapshot {
  const priorTurnStartedAt = "2026-04-12T09:58:00.000Z"
  const priorTurnEndedAt = "2026-04-12T09:58:14.000Z"
  const turnStartedAt = new Date(Date.now() - 42_000).toISOString()

  const session: AgentSessionRecord = {
    id: SHOWCASE_SESSION_ID,
    workspaceId: SHOWCASE_WORKSPACE_ID,
    provider: "claude-code",
    providerSessionId: SHOWCASE_PROVIDER_SESSION_ID,
    title: "Implement UI Showcase & Session Inspector",
    context: "worktree",
    lifecycle: "ready",
    archiveState: "active",
    capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
    lastEventSeq: "27",
    lastCompletedSeq: "24",
    lastReadSeq: "27",
    createdAt: priorTurnStartedAt,
    updatedAt: turnStartedAt,
  }

  const run: AgentRun = {
    sessionId: SHOWCASE_SESSION_ID,
    generation: 1,
    state: "running",
    startedAt: priorTurnStartedAt,
  }

  const priorInput: AgentInput = {
    id: "input-showcase-0",
    sessionId: SHOWCASE_SESSION_ID,
    submissionCommandId: "cmd-showcase-0",
    author: { kind: "user", userId: "user-ada" },
    acceptedSeq: "1",
    state: "delivered",
    requestedDelivery: "backlog",
    actualDelivery: "turn_start",
    turnId: SHOWCASE_PRIOR_TURN_ID,
    createdAt: priorTurnStartedAt,
    deliveredAt: priorTurnStartedAt,
    content: [
      {
        type: "text",
        text: "Audit the session disclosure hierarchy first: check how completed turn work (`Worked for …`), grouped tool/thinking bars, and nested tool call details behave when scrolling long transcripts.",
      },
    ],
  }

  const deliveredInput: AgentInput = {
    id: "input-showcase-1",
    sessionId: SHOWCASE_SESSION_ID,
    submissionCommandId: "cmd-showcase-1",
    author: { kind: "user", userId: "user-ada" },
    acceptedSeq: "9",
    state: "delivered",
    requestedDelivery: "backlog",
    actualDelivery: "turn_start",
    turnId: SHOWCASE_TURN_ID,
    createdAt: turnStartedAt,
    deliveredAt: turnStartedAt,
    content: [
      {
        type: "text",
        text: "Build a login-free DeskFleet UI Showcase (`serve-showcase.mjs`) that renders every core session UI element: plan cards, reasoning, command/edit/search/MCP tool calls, code diffs, image & audio media blocks, markdown tables, pending permission requests, and queued inputs.",
      },
      {
        type: "resource",
        resource: {
          uri: "pasted://selection-1",
          mimeType: "text/plain",
          text: "const clientContainer = createClientContainer({ api, plugins: [createStaticPortsClientPlugin(ports)] })\nawait clientContainer.start()\nconfigureClient(api, clientContainer)",
        },
      },
      {
        type: "resource_link",
        name: "SessionView.vue",
        uri: "file:///workspace/deskfleet/packages/components/src/views/SessionView.vue",
        mimeType: "text/x-vue",
      },
    ],
  }

  const queuedInput: AgentInput = {
    id: "input-showcase-queued",
    sessionId: SHOWCASE_SESSION_ID,
    submissionCommandId: "cmd-showcase-2",
    author: { kind: "user", userId: "user-ada" },
    acceptedSeq: "25",
    state: "pending",
    requestedDelivery: "backlog",
    createdAt: "2026-04-12T10:17:30.000Z",
    content: [
      {
        type: "text",
        text: "After approving the staging verification permission, capture a dark-mode screenshot and check the sidebar error session banner.",
      },
    ],
  }

  const priorTurn: AgentTurn = {
    id: SHOWCASE_PRIOR_TURN_ID,
    sessionId: SHOWCASE_SESSION_ID,
    initialInputId: priorInput.id,
    dispatchCommandId: "cmd-showcase-0",
    runGeneration: 1,
    state: "completed",
    consumed: true,
    startedAt: priorTurnStartedAt,
    endedAt: priorTurnEndedAt,
    stopReason: "end_turn",
  }

  const turn: AgentTurn = {
    id: SHOWCASE_TURN_ID,
    sessionId: SHOWCASE_SESSION_ID,
    initialInputId: deliveredInput.id,
    dispatchCommandId: "cmd-showcase-1",
    runGeneration: 1,
    state: "running",
    consumed: false,
    startedAt: turnStartedAt,
  }

  const pendingPermission: AgentPermission = {
    id: "perm-showcase-1",
    sessionId: SHOWCASE_SESSION_ID,
    turnId: SHOWCASE_TURN_ID,
    runGeneration: 1,
    state: "pending",
    createdAt: "2026-04-12T10:17:10.000Z",
    request: {
      sessionId: SHOWCASE_PROVIDER_SESSION_ID,
      toolCall: {
        toolCallId: "tool-perm-deploy",
        title: "pnpm --filter @deskfleet/desktop verify --env staging",
        kind: "execute",
        status: "pending",
        locations: [{ path: "/workspace/deskfleet/apps/desktop/package.json", line: 12 }],
      },
      options: [
        { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
        { optionId: "allow-always", name: "Always allow in session", kind: "allow_always" },
        { optionId: "reject-once", name: "Reject", kind: "reject_once" },
      ],
    },
  }

  return {
    session,
    runs: [run],
    inputs: [priorInput, deliveredInput, queuedInput],
    turns: [priorTurn, turn],
    permissions: [pendingPermission],
    elicitations: [],
  }
}

export function createShowcaseEvents(snapshot = createShowcaseSnapshot()): AgentEvent[] {
  const sessionId = snapshot.session.id
  const priorInput = snapshot.inputs[0]!
  const deliveredInput = snapshot.inputs[1]!
  const queuedInput = snapshot.inputs[2]!
  const priorTurn = snapshot.turns[0]!
  const turn = snapshot.turns[1]!
  const permission = snapshot.permissions[0]!

  const acpUpdateForTurn = (
    turnId: string,
    seq: number,
    createdAt: string,
    update: acp.SessionUpdate,
  ): AgentEvent => ({
    sessionId,
    seq: String(seq),
    kind: "acp",
    turnId,
    runGeneration: 1,
    createdAt,
    payload: {
      sessionId: SHOWCASE_PROVIDER_SESSION_ID,
      update,
    },
  })

  const acpUpdate = (
    seq: number,
    createdAt: string,
    update: acp.SessionUpdate,
  ): AgentEvent => acpUpdateForTurn(SHOWCASE_TURN_ID, seq, createdAt, update)

  return [
    {
      sessionId,
      seq: "1",
      kind: "input",
      turnId: SHOWCASE_PRIOR_TURN_ID,
      inputId: priorInput.id,
      runGeneration: 1,
      createdAt: "2026-04-12T09:58:00.000Z",
      payload: priorInput,
    },
    acpUpdateForTurn(SHOWCASE_PRIOR_TURN_ID, 2, "2026-04-12T09:58:02.000Z", {
      sessionUpdate: "agent_thought_chunk",
      content: {
        type: "text",
        text: [
          "Let's trace every collapsible disclosure in the session transcript from `[data-session-scroll-viewport]` inward:",
          "",
          "1. **Completed turn wrapper (`[data-turn-work]`)**: folds intermediate work steps while keeping the final assistant answer visible outside the work group.",
          "2. **Activity group (`AgentActivityGroup`)**: folds 2+ consecutive non-remote tool calls and thoughts under a single summary bar (`3 tool calls · 2 thoughts`).",
          "3. **Nested tool details (`AgentToolCall`)**: expands diffs, command terminals, and structured inputs inside `SpringCollapse`.",
        ].join("\n"),
      },
    }),
    acpUpdateForTurn(SHOWCASE_PRIOR_TURN_ID, 3, "2026-04-12T09:58:05.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-prior-read",
      title: "Read SessionConversationPane.vue",
      kind: "read",
      status: "completed",
      locations: [{ path: "/workspace/deskfleet/packages/components/src/components/session/SessionConversationPane.vue", line: 178 }],
      rawInput: { path: "packages/components/src/components/session/SessionConversationPane.vue", startLine: 175, endLine: 214 },
      content: [
        {
          type: "content",
          content: {
            type: "text",
            text: "Verified `[data-session-scroll-viewport]` scroll area and top scroll-fade layering above conversation entries.",
          },
        },
      ],
    }),
    acpUpdateForTurn(SHOWCASE_PRIOR_TURN_ID, 4, "2026-04-12T09:58:07.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-prior-search",
      title: "Search CollapsibleRoot across session components",
      kind: "search",
      status: "completed",
      locations: [
        { path: "/workspace/deskfleet/packages/components/src/components/session/AgentResponse.vue", line: 84 },
        { path: "/workspace/deskfleet/packages/components/src/components/session/AgentActivityGroup.vue", line: 29 },
        { path: "/workspace/deskfleet/packages/components/src/components/session/AgentToolCall.vue", line: 32 },
      ],
      content: [
        {
          type: "content",
          content: {
            type: "text",
            text: "Matched 4 disclosure boundaries (`turn`, `activity`, standalone `thought`, and `tool`) sharing `SpringCollapse` and Reka `CollapsibleRoot`.",
          },
        },
      ],
    }),
    acpUpdateForTurn(SHOWCASE_PRIOR_TURN_ID, 5, "2026-04-12T09:58:09.000Z", {
      sessionUpdate: "agent_thought_chunk",
      content: {
        type: "text",
        text: "Clearing `overflow: hidden` once `SpringCollapse` settles open (`data-settled=\"true\"`) lets nested `AgentToolCall` headers stick cleanly beneath `AgentActivityGroup` and `Worked for …` without clipping animations.",
      },
    }),
    acpUpdateForTurn(SHOWCASE_PRIOR_TURN_ID, 6, "2026-04-12T09:58:11.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-prior-diff",
      title: "Draft multi-level sticky disclosure layout in styles.css",
      kind: "edit",
      status: "completed",
      locations: [{ path: "/workspace/deskfleet/packages/components/src/styles.css", line: 656 }],
      content: [
        {
          type: "diff",
          path: "packages/components/src/styles.css",
          oldText: [
            "/* Conversation disclosures previously scrolled out of view when expanded. */",
            ".ui-collapsible {",
            "  overflow: hidden;",
            "}",
          ].join("\n"),
          newText: [
            "[data-session-scroll-viewport] {",
            "  --session-sticky-bleed: 0.5rem;",
            "  --session-turn-h: max(2rem, calc(1.5625rem * var(--ui-text-scale, 1) + 0.5rem));",
            "  --session-activity-h: max(2rem, calc(1.25rem * var(--ui-text-scale, 1) + 0.5rem));",
            "  --session-tool-h: max(2rem, calc(1.25rem * var(--ui-text-scale, 1) + 0.5rem));",
            "  scroll-padding-top: var(--session-turn-h);",
            "}",
            "",
            ":is(.session-turn-work-group, .session-activity-group, .session-tool-group) {",
            "  overflow-anchor: none;",
            "}",
            "",
            ".session-turn-work-body {",
            "  --session-sticky-top: var(--session-turn-h);",
            "}",
            ".session-activity-body {",
            "  --session-tool-sticky-top: calc(var(--session-sticky-top, 0px) + var(--session-activity-h));",
            "}",
            "",
            ":where(.session-turn-work-group, .session-activity-group, .session-tool-group)[data-state=\"open\"] > .session-sticky-header {",
            "  position: sticky;",
            "  display: flex;",
            "  align-items: center;",
            "  background-color: var(--ui-color-canvas);",
            "}",
            ".session-turn-work-group[data-state=\"open\"] > .session-sticky-turn { top: 0; z-index: 15; }",
            ".session-activity-group[data-state=\"open\"] > .session-sticky-activity { top: var(--session-sticky-top, 0px); z-index: 10; }",
            ".session-tool-group[data-state=\"open\"] > .session-sticky-tool { top: var(--session-tool-sticky-top, 0px); z-index: 5; }",
          ].join("\n"),
        },
      ],
    }),
    acpUpdateForTurn(SHOWCASE_PRIOR_TURN_ID, 7, "2026-04-12T09:58:13.000Z", {
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "text",
        text: [
          "Audited the three-level conversation disclosure hierarchy (`Worked for 14s` → `3 tool calls · 2 thoughts` → individual tool details):",
          "",
          "- Scoped sticky headers to `[data-state=\"open\"]` so collapsed rows add zero sticky layers, and placed the final assistant answer outside `.session-turn-work-group` so sticky work bars scroll cleanly away when reading the answer.",
          "- Added scroll-offset preservation on mid-scroll collapse so folding a tall section keeps its header right at the top of the viewport.",
        ].join("\n"),
      },
    }),
    {
      sessionId,
      seq: "8",
      kind: "turn",
      turnId: SHOWCASE_PRIOR_TURN_ID,
      runGeneration: 1,
      createdAt: "2026-04-12T09:58:14.000Z",
      payload: priorTurn,
    },
    {
      sessionId,
      seq: "9",
      kind: "input",
      turnId: SHOWCASE_TURN_ID,
      inputId: deliveredInput.id,
      runGeneration: 1,
      createdAt: "2026-04-12T10:00:05.000Z",
      payload: deliveredInput,
    },
    {
      sessionId,
      seq: "10",
      kind: "turn",
      turnId: SHOWCASE_TURN_ID,
      runGeneration: 1,
      createdAt: "2026-04-12T10:00:06.000Z",
      payload: { ...turn, state: "running" },
    },
    acpUpdate(11, "2026-04-12T10:00:07.000Z", {
      sessionUpdate: "config_option_update",
      configOptions: SHOWCASE_CONFIG_OPTIONS,
    }),
    acpUpdate(12, "2026-04-12T10:00:08.000Z", {
      sessionUpdate: "available_commands_update",
      availableCommands: SHOWCASE_AVAILABLE_COMMANDS,
    }),
    acpUpdate(13, "2026-04-12T10:00:10.000Z", {
      sessionUpdate: "usage_update",
      used: 68_420,
      size: 200_000,
      cost: { amount: 0.1845, currency: "USD" },
    }),
    acpUpdate(14, "2026-04-12T10:00:12.000Z", {
      sessionUpdate: "agent_thought_chunk",
      content: {
        type: "text",
        text: [
          "We need an isolated UI Showcase runtime so engineers and AI agents can inspect DeskFleet UI states with a single command (`serve-showcase.mjs`) without starting a local daemon or touching tracked files.",
          "",
          "Let's verify the required surfaces before wiring the fixture snapshots:",
          "",
          "- **Multi-level sticky disclosures**: Both the completed historical turn above (`Worked for 14s` → `3 tool calls · 2 thoughts` → `Draft multi-level sticky disclosure layout…`) and this live turn's standalone `Thinking` + `5 tool calls` group need realistic vertical height so scrolling exercises sticky headers and mid-scroll collapse alignment.",
          "- **Rich session artifacts**: Include an `AgentPlan` checklist, ANSI terminal output, a multi-line file diff, MCP query results, a failed command probe, inline SVG + WAV media, clickable file previews (`.md`, `.svg`, `.mmd`, `.html`, `.csv`), and a remote MCP screenshot card.",
          "- **Interactive composer chrome**: Keep a pending permission prompt and a queued backlog message active above the composer so interactive buttons can be tested live.",
          "",
          "All virtual file paths under `/workspace/deskfleet/` resolve deterministically in memory so clicking `SessionView.vue` or `docs/guide/preview-guide.md` opens the preview pane immediately.",
        ].join("\n"),
      },
    }),
    acpUpdate(15, "2026-04-12T10:00:15.000Z", {
      sessionUpdate: "plan",
      entries: [
        {
          content: "Wire in-memory client container and static ports plugin in serve-showcase.mjs",
          priority: "high",
          status: "completed",
        },
        {
          content: "Populate showcase AgentSnapshot with tool calls, diffs, media blocks, permissions, and backlog",
          priority: "high",
          status: "in_progress",
        },
        {
          content: "Verify desktop and web targets against current DeskFleet protocol types",
          priority: "medium",
          status: "pending",
        },
      ],
    }),
    acpUpdate(16, "2026-04-12T10:00:20.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-search-1",
      title: "Search session components and projection types",
      kind: "search",
      status: "completed",
      locations: [
        { path: "/workspace/deskfleet/packages/components/src/views/SessionView.vue", line: 1 },
        { path: "/workspace/deskfleet/packages/components/src/services/agent-conversation.ts", line: 42 },
      ],
      content: [
        {
          type: "content",
          content: {
            type: "text",
            text: "Found 6 matching components in packages/components/src/components/session/ (AgentConversation.vue, AgentPlan.vue, AgentToolCall.vue, AgentPermissions.vue, AgentBacklog.vue, AgentUsage.vue).",
          },
        },
      ],
    }),
    acpUpdate(17, "2026-04-12T10:00:28.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-cmd-check",
      title: "pnpm --filter @deskfleet/desktop typecheck",
      kind: "execute",
      status: "completed",
      rawInput: {
        command: "pnpm --filter @deskfleet/desktop typecheck",
        cwd: "/workspace/deskfleet",
      },
      rawOutput: {
        exitCode: 0,
        stdout: "Verified 148 components with 0 errors in 2.41s",
      },
      content: [
        {
          type: "terminal",
          terminalId: "term-showcase-1",
        },
      ],
      _meta: {
        terminal_info: { terminal_id: "term-showcase-1", cwd: "/workspace/deskfleet" },
        terminal_output: { terminal_id: "term-showcase-1", data: SHOWCASE_TERMINAL_OUTPUT },
        terminal_exit: { terminal_id: "term-showcase-1", exit_code: 0 },
      },
    }),
    acpUpdate(18, "2026-04-12T10:00:40.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-edit-session-view",
      title: "Update SessionView.vue reading disclosures",
      kind: "edit",
      status: "completed",
      locations: [
        { path: "/workspace/deskfleet/packages/components/src/views/SessionView.vue", line: 48 },
      ],
      content: [
        {
          type: "diff",
          path: "packages/components/src/views/SessionView.vue",
          oldText: [
            "const props = defineProps<{ sessionId: string }>()",
            "const reading = useConversationReadingStore()",
            "provide(conversationReadingKey, () => reading.session(props.sessionId))",
            "const { t } = useI18n()",
          ].join("\n"),
          newText: [
            "const props = defineProps<{ sessionId: string }>()",
            "const reading = useConversationReadingStore()",
            "// Share reactive disclosure state across sticky conversation boundaries.",
            "provide(conversationReadingKey, () => reading.session(props.sessionId))",
            "const { t } = useI18n()",
            "",
            "// Track session view readiness for live visual inspection.",
            "const showcaseReady = computed(() => Boolean(props.sessionId))",
            "const showcaseMetrics = {",
            "  cards: 8,",
            "  mediaBlocks: 2,",
            "  pendingPermissions: 1,",
            "  queuedInputs: 1,",
            "  disclosuresExpanded: true,",
            "  themePreview: 'adaptive',",
            "  isolatedProfile: true,",
            "  verified: true,",
            "}",
            "void showcaseReady",
            "void showcaseMetrics",
          ].join("\n"),
        },
      ],
    }),
    acpUpdate(19, "2026-04-12T10:00:52.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-mcp-query",
      title: "mcp: sqlite.query (SELECT id, title, lifecycle FROM agent_sessions LIMIT 3)",
      kind: "other",
      status: "completed",
      rawInput: {
        server: "sqlite-inspector",
        tool: "query",
        sql: "SELECT id, title, lifecycle FROM agent_sessions LIMIT 3;",
      },
      rawOutput: {
        rows: [
          { id: "sess-showcase", title: "Implement UI Showcase & Session Inspector", lifecycle: "ready" },
          { id: "sess-error", title: "Migrate legacy OAuth tokens", lifecycle: "provision_failed" },
        ],
      },
      content: [
        {
          type: "content",
          content: {
            type: "text",
            text: "Returned 2 rows from local SQLite catalog snapshot in 4.2ms.",
          },
        },
      ],
    }),
    acpUpdate(20, "2026-04-12T10:01:02.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-failed-probe",
      title: "curl --fail http://127.0.0.1:5999/healthz",
      kind: "execute",
      status: "failed",
      rawInput: { command: "curl --fail http://127.0.0.1:5999/healthz" },
      content: [
        {
          type: "content",
          content: {
            type: "text",
            text: "curl: (7) Failed to connect to 127.0.0.1 port 5999: Connection refused (expected in login-free showcase mode)",
          },
        },
      ],
    }),
    acpUpdate(21, "2026-04-12T10:01:15.000Z", {
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "image",
        mimeType: "image/svg+xml",
        data: SHOWCASE_SVG_BASE64,
        uri: "file:///workspace/deskfleet/docs/public/showcase-preview.svg",
      },
    }),
    acpUpdate(22, "2026-04-12T10:01:18.000Z", {
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "audio",
        mimeType: "audio/wav",
        data: SHOWCASE_WAV_BASE64,
      },
    }),
    acpUpdate(23, "2026-04-12T10:01:25.000Z", {
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "text",
        text: [
          "### UI Showcase Summary",
          "",
          "The deterministic showcase host is running with preloaded fleet, session, and control fixtures:",
          "",
          "- **Multi-block User Prompt**: Text, embedded pasted resource, and clickable file chip (`SessionView.vue`).",
          "- **Plan & Reasoning**: Live 3-step `AgentPlan` (`completed`, `in_progress`, `pending`) and collapsible reasoning.",
          "- **Tool Calls & Diff**: Terminal output (`execute`), file diff with `+18 -4` badge (`edit`), `search`, `mcp`, and `failed` status.",
          "- **Media & Rich Text**: Inline SVG image preview, Mermaid diagram, WAV audio player, GFM table, and syntax-highlighted code.",
          "- **Document & Web Previews**: Open [docs/guide/preview-guide.md](docs/guide/preview-guide.md), [docs/guide/architecture.svg](docs/guide/architecture.svg), [docs/guide/preview-flow.mmd](docs/guide/preview-flow.mmd), [docs/guide/preview-card.html](docs/guide/preview-card.html), [docs/guide/metrics.csv](docs/guide/metrics.csv), or preview loopback URL http://127.0.0.1:5173.",
          "",
          "```mermaid",
          "flowchart LR",
          "  Chat[\"Chat / Markdown\"] --> PV[\"PreviewViewer\"]",
          "  File[\"File link\"] --> ARV[\"AgentResourceViewer\"]",
          "  ARV --> PV",
          "  PV --> TB[\"PreviewToolbar\"]",
          "```",
          "",
          "| Surface Area | Fixture ID | Status | Highlights |",
          "| :--- | :--- | :--- | :--- |",
          "| Primary Session | `sess-showcase` | `awaiting_permission` | Full conversation, plan, tools, media, backlog |",
          "| Error Session | `sess-error` | `provision_failed` | Top `ErrorNotice` banner + interactive elicitation form |",
          "| Online Machine | `machine-studio` | `online` | 2 workspaces, worktrees, Git diff & branches |",
          "| Offline Machine | `machine-lab` | `offline` | Cached catalog browsing while disconnected |",
          "",
          "```ts",
          "// Launch login-free UI showcase via client container",
          "const clientContainer = createClientContainer({ api, plugins: [createStaticPortsClientPlugin(ports)] })",
          "await clientContainer.start()",
          "configureClient(api, clientContainer)",
          "```",
        ].join("\n"),
      },
    }),
    acpUpdate(24, "2026-04-12T10:17:09.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-perm-deploy",
      title: "pnpm --filter @deskfleet/desktop verify --env staging",
      kind: "execute",
      status: "pending",
      locations: [{ path: "/workspace/deskfleet/apps/desktop/package.json", line: 12 }],
    }),
    {
      sessionId,
      seq: "25",
      kind: "input",
      inputId: queuedInput.id,
      runGeneration: 1,
      createdAt: "2026-04-12T10:17:30.000Z",
      payload: queuedInput,
    },
    {
      sessionId,
      seq: "26",
      kind: "permission",
      turnId: SHOWCASE_TURN_ID,
      runGeneration: 1,
      createdAt: "2026-04-12T10:17:10.000Z",
      payload: permission,
    },
    acpUpdate(27, "2026-04-12T10:17:18.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-remote-mcp-screenshot",
      title: "mcp.deskfleet.deskfleet_remote_mcp_call",
      kind: "other",
      status: "completed",
      rawInput: {
        server: "deskfleet",
        tool: "deskfleet_remote_mcp_call",
        arguments: {
          machineId: SHOWCASE_REMOTE_MACHINE_ID,
          serverId: "auv",
          name: "artifact_read_image",
          arguments: {
            run_id: "capture-run-412",
            artifact_id: "staging-dashboard",
          },
        },
      },
      rawOutput: {
        result: {
          content: [
            {
              type: "image",
              mimeType: "image/svg+xml",
              data: SHOWCASE_SVG_BASE64,
            },
          ],
        },
        error: null,
      },
      content: [
        {
          type: "content",
          content: {
            type: "text",
            text: "Captured staging dashboard screenshot from Build Runner us-east (480×220).",
          },
        },
      ],
    }),
  ]
}

export function createShowcaseErrorSnapshot(): AgentSnapshot {
  const session: AgentSessionRecord = {
    id: SHOWCASE_ERROR_SESSION_ID,
    workspaceId: SHOWCASE_WORKSPACE_ID,
    provider: "codex",
    providerSessionId: "prov-sess-error",
    title: "Migrate legacy OAuth tokens (Error State Demo)",
    context: "worktree",
    lifecycle: "provision_failed",
    archiveState: "active",
    lastEventSeq: "3",
    lastCompletedSeq: "2",
    lastReadSeq: "1",
    createdAt: "2026-04-12T09:30:00.000Z",
    updatedAt: "2026-04-12T09:31:20.000Z",
    error: "Worktree checkout failed: fatal: reference is not a tree: 9f8e7d6c5b4a3210 (simulated showcase error banner).",
  }
  const input: AgentInput = {
    id: "input-error-1",
    sessionId: SHOWCASE_ERROR_SESSION_ID,
    submissionCommandId: "cmd-error-1",
    author: { kind: "user", userId: "user-ada" },
    acceptedSeq: "1",
    state: "delivered",
    requestedDelivery: "backlog",
    actualDelivery: "turn_start",
    turnId: "turn-error-1",
    createdAt: "2026-04-12T09:30:05.000Z",
    deliveredAt: "2026-04-12T09:30:06.000Z",
    content: [{ type: "text", text: "Run the OAuth token schema migration on the legacy worktree." }],
  }
  const turn: AgentTurn = {
    id: "turn-error-1",
    sessionId: SHOWCASE_ERROR_SESSION_ID,
    initialInputId: input.id,
    dispatchCommandId: "cmd-error-1",
    runGeneration: 1,
    state: "failed",
    consumed: false,
    startedAt: "2026-04-12T09:30:06.000Z",
    endedAt: "2026-04-12T09:31:15.000Z",
    error: "Provider process exited with code 128: unable to prepare Git worktree.",
  }
  const elicitation: AgentElicitation = {
    id: "elicit-error-1",
    sessionId: SHOWCASE_ERROR_SESSION_ID,
    turnId: "turn-error-1",
    runGeneration: 1,
    state: "pending",
    createdAt: "2026-04-12T09:31:20.000Z",
    request: {
      sessionId: "prov-sess-error",
      mode: "form",
      message: "Choose worktree recovery options:",
      requestedSchema: {
        type: "object",
        properties: {
          strategy: {
            type: "string",
            title: "Recovery strategy",
            default: "recreate",
            oneOf: [
              { const: "recreate", title: "Recreate worktree", description: "Reset cleanly from committed HEAD" },
              { const: "keep", title: "Keep existing checkout", description: "Preserve untracked local files" },
            ],
          },
          scopes: {
            type: "array",
            title: "Verification targets",
            default: ["web"],
            items: {
              anyOf: [
                { const: "web", title: "Web client", description: "Run Vite + UnoCSS verification" },
                { const: "desktop", title: "Desktop client", description: "Run Electron renderer suite" },
              ],
            },
          },
        },
        required: ["strategy"],
      },
    },
  }
  return {
    session,
    runs: [{ sessionId: SHOWCASE_ERROR_SESSION_ID, generation: 1, state: "failed", startedAt: "2026-04-12T09:30:05.000Z", endedAt: "2026-04-12T09:31:15.000Z", error: session.error }],
    inputs: [input],
    turns: [turn],
    permissions: [],
    elicitations: [elicitation],
  }
}

export function createShowcaseErrorEvents(snapshot = createShowcaseErrorSnapshot()): AgentEvent[] {
  return [
    { sessionId: snapshot.session.id, seq: "1", kind: "input", turnId: "turn-error-1", inputId: snapshot.inputs[0]!.id, runGeneration: 1, createdAt: "2026-04-12T09:30:05.000Z", payload: snapshot.inputs[0]! },
    { sessionId: snapshot.session.id, seq: "2", kind: "turn", turnId: "turn-error-1", runGeneration: 1, createdAt: "2026-04-12T09:31:15.000Z", payload: snapshot.turns[0]! },
    { sessionId: snapshot.session.id, seq: "3", kind: "elicitation", turnId: "turn-error-1", runGeneration: 1, createdAt: "2026-04-12T09:31:20.000Z", payload: snapshot.elicitations[0]! },
  ]
}

export function createCompletedStubSnapshot(options: {
  id: string
  workspaceId?: string
  provider: string
  providerSessionId: string
  title: string
  archiveState: "active" | "archived"
  yolo?: boolean
  createdBy?: AgentSessionRecord["createdBy"]
  prompt: string
  createdAt: string
  updatedAt: string
  unread?: boolean
}): AgentSnapshot {
  const inputId = `input-${options.id}`
  const turnId = `turn-${options.id}`
  const cmdId = `cmd-${options.id}`
  const session: AgentSessionRecord = {
    id: options.id,
    ...(options.workspaceId ? { workspaceId: options.workspaceId } : {}),
    provider: options.provider,
    providerSessionId: options.providerSessionId,
    title: options.title,
    context: "directory",
    ...(options.yolo ? { yolo: true, yoloActor: { kind: "user", userId: "user-ada" } } : {}),
    ...(options.createdBy ? { createdBy: options.createdBy } : {}),
    lifecycle: "ready",
    archiveState: options.archiveState,
    capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
    lastEventSeq: "3",
    lastCompletedSeq: "3",
    lastReadSeq: options.unread ? "1" : "3",
    createdAt: options.createdAt,
    updatedAt: options.updatedAt,
  }
  const input: AgentInput = {
    id: inputId,
    sessionId: options.id,
    submissionCommandId: cmdId,
    author: { kind: "user", userId: "user-ada" },
    acceptedSeq: "1",
    state: "delivered",
    requestedDelivery: "backlog",
    actualDelivery: "turn_start",
    turnId,
    createdAt: options.createdAt,
    deliveredAt: options.createdAt,
    content: [{ type: "text", text: options.prompt }],
  }
  const turn: AgentTurn = {
    id: turnId,
    sessionId: options.id,
    initialInputId: input.id,
    dispatchCommandId: cmdId,
    runGeneration: 1,
    state: "completed",
    consumed: true,
    startedAt: options.createdAt,
    endedAt: options.updatedAt,
    stopReason: "end_turn",
  }
  return { session, runs: [], inputs: [input], turns: [turn], permissions: [], elicitations: [] }
}

export function createCompletedStubEvents(snapshot: AgentSnapshot, replyText: string): AgentEvent[] {
  const input = snapshot.inputs[0]!
  const turn = snapshot.turns[0]!
  const providerSessionId = snapshot.session.providerSessionId ?? `prov-${snapshot.session.id}`
  return [
    { seq: "1", sessionId: snapshot.session.id, turnId: turn.id, inputId: input.id, runGeneration: 1, createdAt: snapshot.session.createdAt, kind: "input", payload: input },
    {
      seq: "2",
      sessionId: snapshot.session.id,
      turnId: turn.id,
      runGeneration: 1,
      createdAt: snapshot.session.updatedAt,
      kind: "acp",
      payload: {
        sessionId: providerSessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: replyText },
        },
      },
    },
    { seq: "3", sessionId: snapshot.session.id, turnId: turn.id, runGeneration: 1, createdAt: snapshot.session.updatedAt, kind: "turn", payload: turn },
  ]
}

export function createShowcaseMachineSnapshot(): AgentSnapshot {
  return createCompletedStubSnapshot({
    id: SHOWCASE_MACHINE_SESSION_ID,
    provider: "claude-code",
    providerSessionId: "prov-sess-machine-home",
    title: "Inspect system disk usage & Docker cache",
    archiveState: "active",
    prompt: "Check free disk space and list stale Docker build caches on this machine.",
    createdAt: "2026-04-12T09:40:00.000Z",
    updatedAt: "2026-04-12T09:46:00.000Z",
    unread: true,
  })
}

export function createShowcaseMachineEvents(snapshot = createShowcaseMachineSnapshot()): AgentEvent[] {
  return createCompletedStubEvents(
    snapshot,
    "Checked `/System/Volumes/Data` (**412 GiB free** of 1 TiB) and Docker build cache (**14.6 GiB reclaimable** across 38 dangling layers).",
  )
}

export function createShowcaseArchivedSnapshot(): AgentSnapshot {
  return createCompletedStubSnapshot({
    id: SHOWCASE_ARCHIVED_SESSION_ID,
    workspaceId: SHOWCASE_SECONDARY_WORKSPACE_ID,
    provider: "claude-code",
    providerSessionId: "prov-sess-archived",
    title: "Audit WebRTC TURN relay fallback metrics",
    archiveState: "archived",
    prompt: "Summarize TURN relay fallback latency across regions.",
    createdAt: "2026-04-10T15:00:00.000Z",
    updatedAt: "2026-04-10T15:20:00.000Z",
  })
}

export function createShowcaseArchivedEvents(snapshot = createShowcaseArchivedSnapshot()): AgentEvent[] {
  return createCompletedStubEvents(
    snapshot,
    "TURN relay fallback p95 latency stayed under 82ms across us-east and eu-central. Zero dropped peer sessions were observed during the 24-hour failover window.",
  )
}

export function createShowcaseRemoteSnapshot(): AgentSnapshot {
  return createCompletedStubSnapshot({
    id: SHOWCASE_REMOTE_SESSION_ID,
    workspaceId: SHOWCASE_REMOTE_WORKSPACE_ID,
    provider: "codex",
    providerSessionId: "prov-sess-remote",
    title: "Verify Linux x86_64 release artifacts",
    archiveState: "active",
    yolo: true,
    createdBy: {
      kind: "user",
      via: "mcp",
      userId: "user-ada",
      sourceMachine: { id: SHOWCASE_LOCAL_MACHINE_ID, originId: "origin-showcase-studio" },
    },
    prompt: "Check cargo build --release artifacts on Build Runner us-east and verify binary signatures.",
    createdAt: "2026-04-12T10:12:00.000Z",
    updatedAt: "2026-04-12T10:16:00.000Z",
  })
}

export function createShowcaseRemoteEvents(snapshot = createShowcaseRemoteSnapshot()): AgentEvent[] {
  return createCompletedStubEvents(
    snapshot,
    "Verified `deskfleet-server` and `deskfleet-daemon` Linux x86_64 release binaries on **Build Runner us-east**. SHA-256 checksums and reproducible build metadata match the release manifest.",
  )
}

const LONG_OUTLINE_TURNS: ReadonlyArray<readonly [string, string]> = [
  ["Inspect appearance store and theme tokens", "Located the dynamic hue rAF loop, :root CSS tokens, and global .ui-motion transition rules."],
  ["Capture baseline Chromium CDP metrics", "Recorded ~2,000 CSS transitions/sec, 60 layouts/sec, and high main-thread CPU with dynamic hue + RGB outline active."],
  ["Eliminate site-wide color transition storm", "Scoped --ui-motion-properties to opacity, scale, rotate under :root[data-dynamic-hue=\"true\"]."],
  ["Fix Dockview tab transition selector", "Parameterized --ui-tab-color-transition on .dv-tab so tab switches stay crisp without per-frame color transitions."],
  ["Disable meter and tab underline color transitions during dynamic hue", "Added :root[data-dynamic-hue=\"true\"] overrides for .ui-meter-fill and .ui-tab::after."],
  ["Split monolithic flush:sync appearance watcher", "Separated theme, font, locale, terminal background, and interfaceTextScale watchers from hue updates."],
  ["Throttle dynamic hue root updates to 20 FPS", "Stepped OKLCH hue every 50 ms (~1.8 deg/step), cutting :root style invalidations by two-thirds."],
  ["Scope mini preview variables to AppearanceThemePicker", "Moved --ui-color-mini-* custom properties off :root into AppearanceThemePicker.vue."],
  ["Remove RGB background-color transition on outline bars", "Omitted background-color from bar transition-property when RGB rainbow mode is enabled."],
  ["Extract zero-VDOM Vue 3.6 Vapor AgentOutlineBar leaf", "Moved 60 FPS bar transform and color bindings into AgentOutlineBar.vue so Tooltip and parent VDOM never diff."],
  ["Replace v-spring width with GPU scaleX transform", "Eliminated 60/s layout reflows and ResizeObserver churn on the conversation outline."],
  ["Pause dynamic hue and outline audio when hidden", "Added visibilitychange listeners to suspend both rAF loops when the window is hidden."],
  ["Throttle silent outline audio polling and idle RGB cadence", "Reduced silent analyser polling to 20 FPS and idle RGB updates to 24 FPS."],
  ["Verify unit tests and typechecks across packages", "All renderer unit tests, web/docs vue-tsc checks, and package boundary checks passed."],
  ["Compare before and after live Performance Monitor telemetry", "Ready for side-by-side recording of CPU usage, layouts/sec, style recalcs/sec, and CSS transition rate."],
]

export function createShowcaseLongOutlineSnapshot(): AgentSnapshot {
  const providerSessionId = "prov-sess-long-outline"
  const baseMs = Date.parse("2026-04-12T10:00:00.000Z")
  const inputs: AgentInput[] = []
  const turns: AgentTurn[] = []
  let seq = 0
  for (let i = 0; i < LONG_OUTLINE_TURNS.length; i++) {
    const [prompt] = LONG_OUTLINE_TURNS[i]!
    const ts = new Date(baseMs + i * 20_000).toISOString()
    const inputId = `input-outline-${i + 1}`
    const turnId = `turn-outline-${i + 1}`
    seq += 1
    inputs.push({
      id: inputId,
      sessionId: SHOWCASE_LONG_OUTLINE_SESSION_ID,
      submissionCommandId: `cmd-outline-${i + 1}`,
      author: { kind: "user", userId: "user-ada" },
      acceptedSeq: String(seq),
      state: "delivered",
      requestedDelivery: "backlog",
      actualDelivery: "turn_start",
      turnId,
      createdAt: ts,
      deliveredAt: ts,
      content: [{ type: "text", text: prompt }],
    })
    if (i === 0) seq += 2 // Turn 1 includes thought + tool_call before assistant reply
    seq += 1
    turns.push({
      id: turnId,
      sessionId: SHOWCASE_LONG_OUTLINE_SESSION_ID,
      initialInputId: inputId,
      dispatchCommandId: `cmd-outline-${i + 1}`,
      runGeneration: 1,
      state: "completed",
      consumed: true,
      startedAt: ts,
      endedAt: new Date(baseMs + i * 20_000 + 8_000).toISOString(),
    })
  }
  const lastSeq = String(seq)
  const lastTs = new Date(baseMs + LONG_OUTLINE_TURNS.length * 20_000).toISOString()
  return {
    session: {
      id: SHOWCASE_LONG_OUTLINE_SESSION_ID,
      workspaceId: SHOWCASE_WORKSPACE_ID,
      provider: "claude-code",
      providerSessionId,
      title: "Optimize Dynamic Hue & Audio-Reactive Outline",
      context: "worktree",
      lifecycle: "ready",
      archiveState: "active",
      capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
      lastEventSeq: lastSeq,
      lastCompletedSeq: lastSeq,
      lastReadSeq: lastSeq,
      createdAt: "2026-04-12T10:00:00.000Z",
      updatedAt: lastTs,
    },
    runs: [{
      sessionId: SHOWCASE_LONG_OUTLINE_SESSION_ID,
      generation: 1,
      state: "stopped",
      startedAt: "2026-04-12T10:00:00.000Z",
      endedAt: lastTs,
    }],
    inputs,
    turns,
    permissions: [],
    elicitations: [],
  }
}

export function createShowcaseLongOutlineEvents(snapshot = createShowcaseLongOutlineSnapshot()): AgentEvent[] {
  const providerSessionId = snapshot.session.providerSessionId ?? "prov-sess-long-outline"
  const events: AgentEvent[] = []
  let seq = 0
  for (let i = 0; i < snapshot.inputs.length; i++) {
    const input = snapshot.inputs[i]!
    const turn = snapshot.turns[i]!
    const [, reply] = LONG_OUTLINE_TURNS[i]!
    events.push({
      seq: String(++seq),
      sessionId: snapshot.session.id,
      kind: "input",
      inputId: input.id,
      createdAt: input.createdAt,
      payload: input,
    })
    if (i === 0) {
      events.push({
        seq: String(++seq),
        sessionId: snapshot.session.id,
        kind: "acp",
        turnId: turn.id,
        runGeneration: 1,
        createdAt: input.createdAt,
        payload: {
          sessionId: providerSessionId,
          update: {
            sessionUpdate: "agent_thought_chunk",
            content: {
              type: "text",
              text: "Audited hidden token contrast and virtualized offscreen row pinning before enabling hue throttle.",
            },
          },
        },
      })
      events.push({
        seq: String(++seq),
        sessionId: snapshot.session.id,
        kind: "acp",
        turnId: turn.id,
        runGeneration: 1,
        createdAt: input.createdAt,
        payload: {
          sessionId: providerSessionId,
          update: {
            sessionUpdate: "tool_call",
            toolCallId: "tool-outline-tokens",
            title: "Inspect theme-tokens.css",
            kind: "read",
            status: "completed",
            locations: [{ path: "packages/components/src/theme-tokens.css", line: 42 }],
            rawInput: { file: "theme-tokens.css", focus: "hue" },
            content: [{
              type: "diff",
              path: "packages/components/src/theme-tokens.css",
              oldText: "--ui-hue-step: 1;",
              newText: "--ui-hue-step: 1.8;",
            }],
          },
        },
      })
    }
    events.push({
      seq: String(++seq),
      sessionId: snapshot.session.id,
      kind: "acp",
      turnId: turn.id,
      runGeneration: 1,
      createdAt: turn.endedAt ?? input.createdAt,
      payload: {
        sessionId: providerSessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: reply },
        },
      },
    })
  }
  return events
}
