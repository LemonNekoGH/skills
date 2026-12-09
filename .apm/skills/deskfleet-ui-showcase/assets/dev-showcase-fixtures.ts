import type * as acp from "@agentclientprotocol/sdk/unstable"
import { agentComposerCatalog, agentConfiguration, type AgentConfiguration } from "@deskfleet-repo/packages/protocol/src/agent-configuration.ts"
import type { AgentEvent, AgentInput, AgentPermission, AgentRun, AgentSessionRecord, AgentSnapshot, AgentTurn } from "@deskfleet-repo/packages/protocol/src/agent.ts"
import type { CatalogSnapshot } from "@deskfleet-repo/packages/protocol/src/catalog.ts"
import type { GitBranchesSnapshot, GitFileDiff, GitPreparationSnapshot, GitStatusSnapshot } from "@deskfleet-repo/packages/protocol/src/git.ts"
import type { ProviderSnapshot } from "@deskfleet-repo/packages/protocol/src/provider.ts"
import type { AccountState, LocalMachineStatus, Machine, SiteSettings, Team, TeamMember } from "@deskfleet-repo/packages/client/src/central.ts"
import { MUX_PROFILE } from "@deskfleet-repo/packages/protocol/src/mux.ts"
import type { ScheduleSnapshot } from "@deskfleet-repo/packages/client/src/search.ts"
import type { SuperSnapshot, SuperWorkspaceId } from "@deskfleet-repo/packages/protocol/src/super-agent.ts"

export const DEV_SHOWCASE_TEAM_ID = "team-core"
export const DEV_SHOWCASE_SECONDARY_TEAM_ID = "team-design"
export const DEV_SHOWCASE_LOCAL_MACHINE_ID = "machine-studio"
export const DEV_SHOWCASE_REMOTE_MACHINE_ID = "machine-runner"
export const DEV_SHOWCASE_OFFLINE_MACHINE_ID = "machine-lab"
export const DEV_SHOWCASE_WORKSPACE_ID = "101"
export const DEV_SHOWCASE_SECONDARY_WORKSPACE_ID = "102"
export const DEV_SHOWCASE_SESSION_ID = "sess-showcase"
export const DEV_SHOWCASE_MACHINE_SESSION_ID = "sess-machine-home"
export const DEV_SHOWCASE_ERROR_SESSION_ID = "sess-error"
export const DEV_SHOWCASE_ARCHIVED_SESSION_ID = "sess-archived"
export const DEV_SHOWCASE_REMOTE_SESSION_ID = "sess-remote-build"
export const DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID = "sess-long-outline"
export const DEV_SHOWCASE_ORCHESTRATION_SESSION_ID = "sess-orchestration"
export const DEV_SHOWCASE_CHILD_SESSION_ID = "sess-child-audit"

const SHOWCASE_PROVIDER_SESSION_ID = "prov-sess-showcase"
const SHOWCASE_PRIOR_TURN_ID = "turn-showcase-0"
const SHOWCASE_TURN_ID = "turn-showcase-1"

const SHOWCASE_SVG_BASE64 = btoa(
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="220" viewBox="0 0 480 220" fill="none">`
  + `<rect width="480" height="220" rx="16" fill="#0F172A"/>`
  + `<rect x="24" y="24" width="432" height="172" rx="12" fill="#1E293B" stroke="#334155"/>`
  + `<circle cx="64" cy="64" r="14" fill="#38BDF8"/>`
  + `<rect x="92" y="54" width="180" height="20" rx="6" fill="#E2E8F0"/>`
  + `<rect x="48" y="98" width="384" height="12" rx="6" fill="#64748B"/>`
  + `<rect x="48" y="122" width="312" height="12" rx="6" fill="#475569"/>`
  + `<rect x="48" y="152" width="120" height="24" rx="6" fill="#22C55E"/>`
  + `</svg>`,
)

// Minimal valid 1-sample 8kHz mono PCM WAV header + sample (46 bytes) for the audio player block.
const SHOWCASE_WAV_BASE64 = "UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAA="

const SHOWCASE_ARCHITECTURE_SVG = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="160" viewBox="0 0 600 160" fill="none">`,
  `<rect width="600" height="160" rx="14" fill="#0F172A"/>`,
  `<rect x="20" y="42" width="148" height="76" rx="10" fill="#1E293B" stroke="#38BDF8" stroke-width="1.5"/>`,
  `<text x="94" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">Resource Viewer</text>`,
  `<text x="94" y="96" fill="#94A3B8" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">preview-guide.md</text>`,
  `<path d="M168 80 H224" stroke="#60A5FA" stroke-width="2" stroke-linecap="round"/>`,
  `<polygon points="224,75 234,80 224,85" fill="#60A5FA"/>`,
  `<rect x="234" y="42" width="152" height="76" rx="10" fill="#1E293B" stroke="#818CF8" stroke-width="1.5"/>`,
  `<text x="310" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">File RPC</text>`,
  `<text x="310" y="96" fill="#A5B4FC" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">uri + basePath</text>`,
  `<path d="M386 80 H442" stroke="#34D399" stroke-width="2" stroke-linecap="round"/>`,
  `<polygon points="442,75 452,80 442,85" fill="#34D399"/>`,
  `<rect x="452" y="42" width="128" height="76" rx="10" fill="#1E293B" stroke="#34D399" stroke-width="1.5"/>`,
  `<text x="516" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">Target Machine</text>`,
  `<text x="516" y="96" fill="#6EE7B7" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">dirname + resolve</text>`,
  `</svg>`,
].join("")

export interface DevShowcaseVirtualFile {
  path: string
  name: string
  mimeType: string
  content: string
}

export const DEV_SHOWCASE_VIRTUAL_FILES: Record<string, DevShowcaseVirtualFile> = {
  "/workspace/deskfleet/docs/guide/preview-guide.md": {
    path: "/workspace/deskfleet/docs/guide/preview-guide.md",
    name: "preview-guide.md",
    mimeType: "text/markdown",
    content: [
      "# File Preview Architecture",
      "",
      "DeskFleet opens Markdown files in **source view** by default and lets you toggle rendered preview from the top bar.",
      "",
      "![Preview pipeline](./architecture.svg)",
      "",
      "Relative images and links resolve on the target machine via `basePath`. See [Resolve API Notes](../api.md) for protocol details.",
      "",
      "| Format | Default View | Relative Assets |",
      "| :--- | :--- | :--- |",
      "| Markdown (`.md`) | Highlighted Source | Resolved via `basePath` |",
      "| HTML (`.html`) | Highlighted Source | Sandboxed `iframe` |",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/docs/guide/architecture.svg": {
    path: "/workspace/deskfleet/docs/guide/architecture.svg",
    name: "architecture.svg",
    mimeType: "image/svg+xml",
    content: SHOWCASE_ARCHITECTURE_SVG,
  },
  "/workspace/deskfleet/docs/guide/preview-flow.mmd": {
    path: "/workspace/deskfleet/docs/guide/preview-flow.mmd",
    name: "preview-flow.mmd",
    mimeType: "text/vnd.mermaid",
    content: [
      "flowchart LR",
      "  Chat[\"Chat / Markdown\"] --> PV[\"PreviewViewer\"]",
      "  File[\"File link\"] --> ARV[\"AgentResourceViewer\"]",
      "  ARV --> PV",
      "  PV --> TB[\"PreviewToolbar\"]",
      "  PV --> Leaves[\"SVG / Mermaid / Source\"]",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/docs/api.md": {
    path: "/workspace/deskfleet/docs/api.md",
    name: "api.md",
    mimeType: "text/markdown",
    content: [
      "# Resource Resolve API",
      "",
      "The target machine resolves relative URIs against `dirname(basePath)` using native filesystem path rules:",
      "",
      "```ts",
      "resolve: { params: { sessionId: string; uri: string; basePath?: string }; result: FileEntry }",
      "```",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/packages/components/src/views/SessionView.vue": {
    path: "/workspace/deskfleet/packages/components/src/views/SessionView.vue",
    name: "SessionView.vue",
    mimeType: "text/plain",
    content: [
      "<script setup lang=\"ts\">",
      "const props = defineProps<{ sessionId: string }>()",
      "</script>",
      "",
    ].join("\n"),
  },
}

export const DEV_SHOWCASE_TERMINAL_OUTPUT = [
  "$ pnpm --filter @deskfleet/desktop typecheck && pnpm --filter @deskfleet/web typecheck\r\n",
  "\u001B[36m> @deskfleet/desktop@0.27.1 typecheck\u001B[0m\r\n",
  "\u001B[36m> vue-tsc --noEmit\u001B[0m\r\n",
  "\u001B[32m✓\u001B[0m Checked 182 desktop renderer & main-process modules in 2.18s\r\n",
  "\u001B[36m> @deskfleet/web@0.27.1 typecheck\u001B[0m\r\n",
  "\u001B[36m> vue-tsc --noEmit\u001B[0m\r\n",
  "\u001B[32m✓\u001B[0m Checked 164 shared Vue 3.6 Vapor components in 1.94s\r\n",
  "$ node scripts/check-package-boundaries.ts\r\n",
  "\u001B[32m✓\u001B[0m Package boundaries hold across 1,641 files in 22 packages\r\n",
].join("")

export const DEV_SHOWCASE_CONFIG_OPTIONS: acp.SessionConfigOption[] = [
  {
    id: "mode",
    name: "Mode",
    category: "mode",
    type: "select",
    currentValue: "architect",
    options: [
      { value: "code", name: "Code", description: "Write and modify files directly" },
      { value: "architect", name: "Architect", description: "Plan and coordinate multi-step changes" },
      { value: "ask", name: "Ask", description: "Read-only exploration and Q&A" },
    ],
  },
  {
    id: "model",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: "claude-sonnet-4-5",
    options: [
      { value: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", description: "Balanced speed and coding depth" },
      { value: "claude-opus-4-5", name: "Claude Opus 4.5", description: "Deep reasoning for complex architecture" },
      { value: "gpt-5.2-codex", name: "GPT-5.2 Codex", description: "Fast iterative refactoring" },
    ],
  },
  {
    id: "reasoning_effort",
    name: "Reasoning",
    category: "thought_level",
    type: "select",
    currentValue: "high",
    options: [
      { value: "low", name: "Low", description: "Minimal thinking latency" },
      { value: "medium", name: "Medium", description: "Standard reasoning depth" },
      { value: "high", name: "High", description: "Thorough multi-step verification" },
    ],
  },
]

export const DEV_SHOWCASE_AVAILABLE_COMMANDS: acp.AvailableCommand[] = [
  { name: "plan", description: "Draft a step-by-step execution plan before editing files", input: { hint: "<task summary>" } },
  { name: "review", description: "Review unstaged Git changes for regressions", input: { hint: "[path]" } },
  { name: "compact", description: "Summarize earlier turns to free context window space" },
  { name: "test", description: "Run targeted unit tests for modified packages", input: { hint: "<filter>" } },
]

export function createDevShowcaseConfiguration(provider = "claude-code"): AgentConfiguration {
  return {
    provider,
    ...agentConfiguration(DEV_SHOWCASE_CONFIG_OPTIONS),
    ...agentComposerCatalog(DEV_SHOWCASE_CONFIG_OPTIONS, DEV_SHOWCASE_AVAILABLE_COMMANDS),
    updatedAt: "2026-04-12T10:15:00.000Z",
  }
}

export function createDevShowcaseSnapshot(): AgentSnapshot {
  const priorTurnStartedAt = "2026-04-12T09:58:00.000Z"
  const priorTurnEndedAt = "2026-04-12T09:58:14.000Z"
  const turnStartedAt = new Date(Date.now() - 42_000).toISOString()
  const session: AgentSessionRecord = {
    id: DEV_SHOWCASE_SESSION_ID,
    workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
    provider: "claude-code",
    providerSessionId: SHOWCASE_PROVIDER_SESSION_ID,
    title: "Implement Dev Showcase UI & Session Inspector",
    context: "worktree",
    lifecycle: "ready",
    archiveState: "active",
    capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
    configuration: createDevShowcaseConfiguration("claude-code"),
    lastEventSeq: "27",
    lastCompletedSeq: "24",
    lastReadSeq: "27",
    createdAt: priorTurnStartedAt,
    updatedAt: turnStartedAt,
  }

  const run: AgentRun = {
    sessionId: DEV_SHOWCASE_SESSION_ID,
    generation: 1,
    providerSessionId: SHOWCASE_PROVIDER_SESSION_ID,
    pid: 48210,
    state: "running",
    startedAt: priorTurnStartedAt,
  }

  const priorInput: AgentInput = {
    id: "input-showcase-0",
    sessionId: DEV_SHOWCASE_SESSION_ID,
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
    sessionId: DEV_SHOWCASE_SESSION_ID,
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
        text: "Build a login-free Dev Showcase mode (`DESKFLEET_DEV_SHOWCASE=1`) that renders every session UI element: plan cards, reasoning, command/edit/search/MCP tool calls, code diffs, image & audio media blocks, markdown tables, pending permission requests, and queued inputs.",
      },
      {
        type: "resource",
        resource: {
          uri: "pasted://selection-1",
          mimeType: "text/plain",
          text: "export const DEV_SHOWCASE_ENV = \"DESKFLEET_DEV_SHOWCASE\"\n// Isolated profile directory is created via mkdtempSync in apps/desktop/scripts/dev.ts",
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
    sessionId: DEV_SHOWCASE_SESSION_ID,
    submissionCommandId: "cmd-showcase-2",
    author: { kind: "user", userId: "user-ada" },
    acceptedSeq: "25",
    state: "pending",
    requestedDelivery: "backlog",
    createdAt: "2026-04-12T10:17:30.000Z",
    content: [
      {
        type: "text",
        text: "After approving the staging migration permission, capture a dark-mode screenshot and verify the sidebar error session banner.",
      },
    ],
  }

  const priorTurn: AgentTurn = {
    id: SHOWCASE_PRIOR_TURN_ID,
    sessionId: DEV_SHOWCASE_SESSION_ID,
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
    sessionId: DEV_SHOWCASE_SESSION_ID,
    initialInputId: deliveredInput.id,
    dispatchCommandId: "cmd-showcase-1",
    runGeneration: 1,
    state: "running",
    consumed: false,
    startedAt: turnStartedAt,
  }

  const pendingPermission: AgentPermission = {
    id: "perm-showcase-1",
    sessionId: DEV_SHOWCASE_SESSION_ID,
    turnId: SHOWCASE_TURN_ID,
    runGeneration: 1,
    toolCallId: "tool-perm-deploy",
    state: "pending",
    createdAt: "2026-04-12T10:17:10.000Z",
    request: {
      sessionId: SHOWCASE_PROVIDER_SESSION_ID,
      toolCall: {
        toolCallId: "tool-perm-deploy",
        title: "pnpm --filter @deskfleet/desktop showcase:verify --env staging",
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

export function createDevShowcaseEvents(snapshot = createDevShowcaseSnapshot()): AgentEvent[] {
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
      title: "Draft multi-level sticky disclosure layout in session-sticky.css",
      kind: "edit",
      status: "completed",
      locations: [{ path: "/workspace/deskfleet/packages/components/src/styles/session-sticky.css", line: 1 }],
      content: [
        {
          type: "diff",
          path: "packages/components/src/styles/session-sticky.css",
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
      configOptions: DEV_SHOWCASE_CONFIG_OPTIONS,
    }),
    acpUpdate(12, "2026-04-12T10:00:08.000Z", {
      sessionUpdate: "available_commands_update",
      availableCommands: DEV_SHOWCASE_AVAILABLE_COMMANDS,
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
          "We need an isolated Dev Showcase runtime so engineers and AI agents can inspect every DeskFleet UI state with a single command (`serve-showcase.mjs`) without starting a local daemon or touching tracked files.",
          "",
          "Let's verify the required surfaces before wiring the fixture snapshots:",
          "",
          "- **Multi-level sticky disclosures**: Both the completed historical turn above (`Worked for 14s` → `3 tool calls · 2 thoughts` → `Draft multi-level sticky disclosure layout…`) and this live turn's standalone `Thinking` + `5 tool calls` group need realistic vertical height so scrolling exercises sticky headers and mid-scroll collapse alignment.",
          "- **Rich session artifacts**: Include an `AgentPlan` checklist, ANSI terminal output, a multi-line file diff, MCP query results, a failed command probe, inline SVG + WAV media, clickable Markdown file previews, and a remote MCP screenshot card.",
          "- **Interactive composer chrome**: Keep a pending permission prompt and a queued backlog message active above the composer so interactive buttons can be tested live.",
          "",
          "All virtual file paths under `/workspace/deskfleet/` will resolve deterministically in memory so clicking `SessionView.vue` or `docs/guide/preview-guide.md` opens the right-hand preview pane immediately.",
        ].join("\n"),
      },
    }),
    acpUpdate(15, "2026-04-12T10:00:15.000Z", {
      sessionUpdate: "plan",
      entries: [
        {
          content: "Wire DESKFLEET_DEV_SHOWCASE=1 and isolated Electron userData directory in dev.ts",
          priority: "high",
          status: "completed",
        },
        {
          content: "Populate showcase AgentSnapshot with tool calls, diffs, media blocks, permissions, and backlog",
          priority: "high",
          status: "in_progress",
        },
        {
          content: "Document showcase launch workflow in agents/docs/environment.md and verify with Vitest",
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
        terminal_output: { terminal_id: "term-showcase-1", data: DEV_SHOWCASE_TERMINAL_OUTPUT },
        terminal_exit: { terminal_id: "term-showcase-1", exit_code: 0 },
      },
    }),
    acpUpdate(18, "2026-04-12T10:00:40.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-edit-session-view",
      title: "Update SessionView.vue and dev-showcase.ts",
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
            "// Pre-expand showcase disclosures when DESKFLEET_DEV_SHOWCASE=1 is active.",
            "provide(conversationReadingKey, () => reading.session(props.sessionId))",
            "const { t } = useI18n()",
            "",
            "// Showcase mode exposes all session controls for visual inspection.",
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
          { id: "sess-showcase", title: "Implement Dev Showcase UI & Session Inspector", lifecycle: "ready" },
          { id: "sess-error", title: "Migrate legacy OAuth tokens", lifecycle: "error" },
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
          "### Dev Showcase Mode Summary",
          "",
          "The showcase environment is active with an isolated profile and preloaded fixtures:",
          "",
          "- **Multi-block User Prompt**: Text, embedded pasted resource, and clickable file chip (`SessionView.vue`).",
          "- **Plan & Reasoning**: Live 3-step `AgentPlan` (`completed`, `in_progress`, `pending`) and collapsible reasoning.",
          "- **Tool Calls & Diff**: Terminal output (`execute`), file diff with `+18 -4` badge (`edit`), `search`, `mcp`, and `failed` status.",
          "- **Media & Rich Text**: Inline SVG image preview, Mermaid diagram, WAV audio player, GFM table, and syntax-highlighted code.",
          "- **Document Previews**: Open [docs/guide/preview-guide.md](docs/guide/preview-guide.md), [docs/guide/architecture.svg](docs/guide/architecture.svg), or [docs/guide/preview-flow.mmd](docs/guide/preview-flow.mmd) to inspect rendered previews, source view, and relative assets.",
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
          "| Error Session | `sess-error` | `error` | Displays top `ErrorNotice` banner in sidebar/session |",
          "| Online Machine | `machine-studio` | `online` | 2 workspaces, 3 worktrees, Git diff & branches |",
          "| Offline Machine | `machine-lab` | `offline` | Cached catalog browsing while disconnected |",
          "",
          "```ts",
          "// Launch login-free UI showcase",
          "export function isDevShowcaseEnabled(env = process.env): boolean {",
          "  return env.DESKFLEET_DEV_SHOWCASE === \"1\"",
          "}",
          "```",
        ].join("\n"),
      },
    }),
    acpUpdate(24, "2026-04-12T10:17:09.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-perm-deploy",
      title: "pnpm --filter @deskfleet/desktop showcase:verify --env staging",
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
          machineId: DEV_SHOWCASE_REMOTE_MACHINE_ID,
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

export const DEV_SHOWCASE_DEFAULT_DISCLOSURES: Record<string, boolean> = {
  "response:response-message-2": true,
  "activity:message-2": true,
  [`tool:tool-${JSON.stringify([1, SHOWCASE_PROVIDER_SESSION_ID, "tool-prior-diff"])}`]: true,
  "thought:message-14": true,
  [`activity:tool-${JSON.stringify([1, SHOWCASE_PROVIDER_SESSION_ID, "tool-search-1"])}`]: true,
  [`tool:tool-${JSON.stringify([1, SHOWCASE_PROVIDER_SESSION_ID, "tool-cmd-check"])}`]: true,
  [`tool:tool-${JSON.stringify([1, SHOWCASE_PROVIDER_SESSION_ID, "tool-edit-session-view"])}`]: true,
}

export function createDevShowcaseErrorSnapshot(): AgentSnapshot {
  const session: AgentSessionRecord = {
    id: DEV_SHOWCASE_ERROR_SESSION_ID,
    workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
    provider: "codex",
    providerSessionId: "prov-sess-error",
    title: "Migrate legacy OAuth tokens (Error State Demo)",
    context: "worktree",
    lifecycle: "error",
    archiveState: "active",
    configuration: createDevShowcaseConfiguration("codex"),
    lastEventSeq: "2",
    lastCompletedSeq: "2",
    lastReadSeq: "1",
    createdAt: "2026-04-12T09:30:00.000Z",
    updatedAt: "2026-04-12T09:31:15.000Z",
    error: "Worktree checkout failed: fatal: reference is not a tree: 9f8e7d6c5b4a3210 (simulated showcase error banner).",
  }
  const input: AgentInput = {
    id: "input-error-1",
    sessionId: DEV_SHOWCASE_ERROR_SESSION_ID,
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
    sessionId: DEV_SHOWCASE_ERROR_SESSION_ID,
    initialInputId: input.id,
    dispatchCommandId: "cmd-error-1",
    runGeneration: 1,
    state: "failed",
    consumed: false,
    startedAt: "2026-04-12T09:30:06.000Z",
    endedAt: "2026-04-12T09:31:15.000Z",
    error: "Provider process exited with code 128: unable to prepare Git worktree.",
  }
  const elicitation = {
    id: "elicit-error-1",
    sessionId: DEV_SHOWCASE_ERROR_SESSION_ID,
    turnId: "turn-error-1",
    runGeneration: 1,
    state: "pending" as const,
    createdAt: "2026-04-12T09:31:20.000Z",
    request: {
      sessionId: "prov-sess-error",
      mode: "form" as const,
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
    runs: [{ sessionId: DEV_SHOWCASE_ERROR_SESSION_ID, generation: 1, state: "failed", startedAt: "2026-04-12T09:30:05.000Z", endedAt: "2026-04-12T09:31:15.000Z", error: session.error }],
    inputs: [input],
    turns: [turn],
    permissions: [],
    elicitations: [elicitation],
  }
}

export function createDevShowcaseErrorEvents(snapshot = createDevShowcaseErrorSnapshot()): AgentEvent[] {
  return [
    { sessionId: snapshot.session.id, seq: "1", kind: "input", turnId: "turn-error-1", inputId: snapshot.inputs[0]!.id, runGeneration: 1, createdAt: "2026-04-12T09:30:05.000Z", payload: snapshot.inputs[0]! },
    { sessionId: snapshot.session.id, seq: "2", kind: "turn", turnId: "turn-error-1", runGeneration: 1, createdAt: "2026-04-12T09:31:15.000Z", payload: snapshot.turns[0]! },
    { sessionId: snapshot.session.id, seq: "3", kind: "elicitation", turnId: "turn-error-1", runGeneration: 1, createdAt: "2026-04-12T09:31:20.000Z", payload: snapshot.elicitations[0]! },
  ]
}

type ShowcaseSessionOrigin = {
  kind: "delegated" | "fork"
  sessionId: string
  machineId?: string
  ownerAgent?: boolean
  sourceSeq?: string
}

function createCompletedStubSnapshot(options: {
  id: string
  workspaceId?: string
  provider: string
  providerSessionId: string
  title: string
  archiveState: "active" | "archived"
  yolo?: boolean
  createdBy?: AgentSessionRecord["createdBy"]
  origin?: ShowcaseSessionOrigin
  prompt: string
  createdAt: string
  updatedAt: string
  unread?: boolean
}): AgentSnapshot {
  const inputId = `input-${options.id}`
  const turnId = `turn-${options.id}`
  const cmdId = `cmd-${options.id}`
  const session = {
    id: options.id,
    ...(options.workspaceId ? { workspaceId: options.workspaceId } : {}),
    provider: options.provider,
    providerSessionId: options.providerSessionId,
    title: options.title,
    context: "directory",
    ...(options.yolo ? { yolo: true, yoloActor: { kind: "user", userId: "user-ada" } } : {}),
    ...(options.createdBy ? { createdBy: options.createdBy } : {}),
    ...(options.origin ? { origin: options.origin } : {}),
    lifecycle: "ready",
    archiveState: options.archiveState,
    capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
    lastEventSeq: options.unread ? "2" : "3",
    lastCompletedSeq: options.unread ? "2" : "3",
    lastReadSeq: options.unread ? "1" : "3",
    createdAt: options.createdAt,
    updatedAt: options.updatedAt,
  } as AgentSessionRecord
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

export function createDevShowcaseMachineSnapshot(): AgentSnapshot {
  return createCompletedStubSnapshot({
    id: DEV_SHOWCASE_MACHINE_SESSION_ID,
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

export function createDevShowcaseArchivedSnapshot(): AgentSnapshot {
  return createCompletedStubSnapshot({
    id: DEV_SHOWCASE_ARCHIVED_SESSION_ID,
    workspaceId: DEV_SHOWCASE_SECONDARY_WORKSPACE_ID,
    provider: "claude-code",
    providerSessionId: "prov-sess-archived",
    title: "Audit WebRTC TURN relay fallback metrics",
    archiveState: "archived",
    prompt: "Summarize TURN relay fallback latency across regions.",
    createdAt: "2026-04-10T15:00:00.000Z",
    updatedAt: "2026-04-10T15:20:00.000Z",
  })
}

export function createDevShowcaseArchivedEvents(snapshot: AgentSnapshot): AgentEvent[] {
  const input = snapshot.inputs[0]!
  const turn = snapshot.turns[0]!
  const providerSessionId = snapshot.session.providerSessionId ?? "prov-sess-archived"
  return [
    { seq: "1", sessionId: snapshot.session.id, createdAt: snapshot.session.createdAt, kind: "input", payload: input },
    {
      seq: "2",
      sessionId: snapshot.session.id,
      createdAt: snapshot.session.updatedAt,
      kind: "acp",
      payload: {
        sessionId: providerSessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: {
            type: "text",
            text: "TURN relay fallback p95 latency stayed under 82ms across us-east and eu-central. Zero dropped peer sessions were observed during the 24-hour failover window.",
          },
        },
      },
    },
    { seq: "3", sessionId: snapshot.session.id, createdAt: snapshot.session.updatedAt, kind: "turn", payload: turn },
  ]
}

export function createDevShowcaseRemoteSnapshot(): AgentSnapshot {
  return createCompletedStubSnapshot({
    id: DEV_SHOWCASE_REMOTE_SESSION_ID,
    workspaceId: "201",
    provider: "codex",
    providerSessionId: "prov-sess-remote",
    title: "Verify Linux x86_64 release artifacts",
    archiveState: "active",
    yolo: true,
    createdBy: {
      kind: "user",
      via: "mcp",
      userId: "user-ada",
      sourceMachine: { id: DEV_SHOWCASE_LOCAL_MACHINE_ID, originId: "origin-showcase-studio" },
    },
    origin: {
      kind: "delegated",
      sessionId: DEV_SHOWCASE_ORCHESTRATION_SESSION_ID,
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
    },
    prompt: "Check cargo build --release artifacts on Build Runner us-east and verify binary signatures.",
    createdAt: "2026-04-12T10:12:00.000Z",
    updatedAt: "2026-04-12T10:16:00.000Z",
  })
}

export function createDevShowcaseRemoteEvents(snapshot = createDevShowcaseRemoteSnapshot()): AgentEvent[] {
  const input = snapshot.inputs[0]!
  const turn = snapshot.turns[0]!
  const providerSessionId = snapshot.session.providerSessionId ?? "prov-sess-remote"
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
          content: {
            type: "text",
            text: "Verified `deskfleet-server` and `deskfleet-daemon` Linux x86_64 release binaries on **Build Runner us-east**. SHA-256 checksums and reproducible build metadata match the release manifest.",
          },
        },
      },
    },
    { seq: "3", sessionId: snapshot.session.id, turnId: turn.id, runGeneration: 1, createdAt: snapshot.session.updatedAt, kind: "turn", payload: turn },
  ]
}

export function createDevShowcaseChildSnapshot(): AgentSnapshot {
  return createCompletedStubSnapshot({
    id: DEV_SHOWCASE_CHILD_SESSION_ID,
    workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
    provider: "claude-code",
    providerSessionId: "prov-sess-child-audit",
    title: "Audit sidebar state & session links",
    archiveState: "active",
    createdBy: { kind: "user", via: "mcp", userId: "user-ada" },
    origin: {
      kind: "delegated",
      sessionId: DEV_SHOWCASE_ORCHESTRATION_SESSION_ID,
    },
    prompt: "Audit sidebar collapse state and verify deskfleet:// session reference navigation across local and remote machines.",
    createdAt: "2026-04-12T10:11:30.000Z",
    updatedAt: "2026-04-12T10:15:10.000Z",
  })
}

export function createDevShowcaseChildEvents(snapshot = createDevShowcaseChildSnapshot()): AgentEvent[] {
  const input = snapshot.inputs[0]!
  const turn = snapshot.turns[0]!
  const providerSessionId = snapshot.session.providerSessionId ?? "prov-sess-child-audit"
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
          content: {
            type: "text",
            text: "Completed the local sidebar audit on **Studio MacBook Pro**. All unit tests pass and you can jump back to the parent session from the `...` menu or directly via [Coordinate cross-machine release verification](deskfleet://sessions/sess-orchestration).",
          },
        },
      },
    },
    { seq: "3", sessionId: snapshot.session.id, turnId: turn.id, runGeneration: 1, createdAt: snapshot.session.updatedAt, kind: "turn", payload: turn },
  ]
}

export function createDevShowcaseOrchestrationSnapshot(): AgentSnapshot {
  const startedAt = "2026-04-12T10:11:00.000Z"
  const endedAt = "2026-04-12T10:16:30.000Z"
  const turnId = "turn-orchestration-1"
  const session: AgentSessionRecord = {
    id: DEV_SHOWCASE_ORCHESTRATION_SESSION_ID,
    workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
    provider: "claude-code",
    providerSessionId: "prov-sess-orchestration",
    title: "Coordinate cross-machine release verification",
    context: "worktree",
    lifecycle: "ready",
    archiveState: "active",
    capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
    configuration: createDevShowcaseConfiguration("claude-code"),
    lastEventSeq: "6",
    lastCompletedSeq: "6",
    lastReadSeq: "6",
    createdAt: startedAt,
    updatedAt: endedAt,
  }
  const referencedSessionBlock = [
    `Referenced DeskFleet Session: ${JSON.stringify({
      kind: "session",
      originId: "origin-showcase-studio",
      workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
      sessionId: DEV_SHOWCASE_CHILD_SESSION_ID,
      title: "Audit sidebar state & session links",
    })}.`,
    `First inspect its current snapshot with deskfleet_session({"sessionId":"${DEV_SHOWCASE_CHILD_SESSION_ID}"}). From the returned session.lastEventSeq, compute afterSeq as the decimal string for max(0, BigInt(session.lastEventSeq) - 100n). Call deskfleet_session_history with sessionId "${DEV_SHOWCASE_CHILD_SESSION_ID}", that afterSeq, and limit 100 to read its latest recorded context. Request earlier pages only if more context is needed.`,
  ].join("\n")
  const input: AgentInput = {
    id: "input-orchestration-1",
    sessionId: DEV_SHOWCASE_ORCHESTRATION_SESSION_ID,
    submissionCommandId: "cmd-orchestration-1",
    author: { kind: "user", userId: "user-ada" },
    acceptedSeq: "1",
    state: "delivered",
    requestedDelivery: "backlog",
    actualDelivery: "turn_start",
    turnId,
    createdAt: startedAt,
    deliveredAt: startedAt,
    content: [
      {
        type: "text",
        text: "Follow up on @Audit sidebar state & session links and run Linux x86_64 release verification on Build Runner us-east.",
      },
      {
        type: "text",
        text: referencedSessionBlock,
      },
    ],
  }
  const turn: AgentTurn = {
    id: turnId,
    sessionId: DEV_SHOWCASE_ORCHESTRATION_SESSION_ID,
    initialInputId: input.id,
    dispatchCommandId: "cmd-orchestration-1",
    runGeneration: 1,
    state: "completed",
    consumed: true,
    startedAt,
    endedAt,
    stopReason: "end_turn",
    model: { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
  }
  return {
    session,
    runs: [],
    inputs: [input],
    turns: [turn],
    permissions: [],
    elicitations: [],
  }
}

export function createDevShowcaseOrchestrationEvents(snapshot = createDevShowcaseOrchestrationSnapshot()): AgentEvent[] {
  const sessionId = snapshot.session.id
  const turn = snapshot.turns[0]!
  const input = snapshot.inputs[0]!
  const providerSessionId = snapshot.session.providerSessionId ?? "prov-sess-orchestration"
  const acpEvent = (seq: number, createdAt: string, update: acp.SessionUpdate): AgentEvent => ({
    sessionId,
    seq: String(seq),
    kind: "acp",
    turnId: turn.id,
    runGeneration: 1,
    createdAt,
    payload: { sessionId: providerSessionId, update },
  })
  return [
    { sessionId, seq: "1", kind: "input", turnId: turn.id, inputId: input.id, runGeneration: 1, createdAt: input.createdAt, payload: input },
    acpEvent(2, "2026-04-12T10:11:08.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-orch-read-pkg",
      title: "Read package.json",
      kind: "read",
      status: "completed",
      rawInput: { path: "package.json" },
      content: [{ type: "content", content: { type: "text", text: '{"name":"deskfleet","version":"0.30.1"}' } }],
    }),
    acpEvent(3, "2026-04-12T10:11:30.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-orch-local-create",
      title: "mcp.deskfleet.deskfleet_session_create",
      kind: "other",
      status: "completed",
      rawInput: {
        server: "deskfleet",
        tool: "deskfleet_session_create",
        arguments: {
          provider: "claude-code",
          workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
          title: "Audit sidebar state & session links",
          prompt: "Audit sidebar collapse state and verify deskfleet:// session reference navigation across local and remote machines.",
        },
      },
      rawOutput: {
        result: {
          content: [{
            type: "text",
            text: JSON.stringify({
              session: {
                id: DEV_SHOWCASE_CHILD_SESSION_ID,
                title: "Audit sidebar state & session links",
                workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
              },
            }),
          }],
        },
        error: null,
      },
    }),
    acpEvent(4, "2026-04-12T10:12:00.000Z", {
      sessionUpdate: "tool_call",
      toolCallId: "tool-orch-remote-create",
      title: "mcp.deskfleet.deskfleet_remote_session_create",
      kind: "other",
      status: "completed",
      rawInput: {
        server: "deskfleet",
        tool: "deskfleet_remote_session_create",
        arguments: {
          machineId: DEV_SHOWCASE_REMOTE_MACHINE_ID,
          workspaceId: "201",
          provider: "codex",
          title: "Verify Linux x86_64 release artifacts",
          prompt: "Check cargo build --release artifacts on Build Runner us-east and verify binary signatures.",
        },
      },
      rawOutput: {
        result: {
          content: [{
            type: "text",
            text: JSON.stringify({
              session: {
                id: DEV_SHOWCASE_REMOTE_SESSION_ID,
                title: "Verify Linux x86_64 release artifacts",
                workspaceId: "201",
              },
            }),
          }],
        },
        error: null,
      },
    }),
    acpEvent(5, "2026-04-12T10:16:20.000Z", {
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "text",
        text: [
          "Both verification workers completed and are linked below:",
          "",
          "- Local audit: [Audit sidebar state & session links](deskfleet://sessions/sess-child-audit)",
          "- Remote release build: [Verify Linux x86_64 release artifacts](deskfleet://machines/machine-runner/sessions/sess-remote-build)",
        ].join("\n"),
      },
    }),
    { sessionId, seq: "6", kind: "turn", turnId: turn.id, runGeneration: 1, createdAt: turn.endedAt!, payload: turn },
  ]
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

export function createDevShowcaseLongOutlineSnapshot(): AgentSnapshot {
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
      sessionId: DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID,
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
    seq += 1
    turns.push({
      id: turnId,
      sessionId: DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID,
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
      id: DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID,
      workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
      provider: "claude-code",
      providerSessionId,
      title: "Optimize Dynamic Hue & Audio-Reactive Outline",
      context: "worktree",
      lifecycle: "ready",
      archiveState: "active",
      capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
      configuration: createDevShowcaseConfiguration("claude-code"),
      lastEventSeq: lastSeq,
      lastCompletedSeq: lastSeq,
      lastReadSeq: lastSeq,
      createdAt: "2026-04-12T10:00:00.000Z",
      updatedAt: lastTs,
    },
    runs: [{
      sessionId: DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID,
      generation: 1,
      providerSessionId,
      pid: 48299,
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

export function createDevShowcaseLongOutlineEvents(snapshot = createDevShowcaseLongOutlineSnapshot()): AgentEvent[] {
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

export const DEV_SHOWCASE_ACCOUNT: AccountState = {
  serverUrl: "https://fleet.deskfleet.dev",
  siteAdmin: true,
  user: { id: "user-ada", name: "Ada Lovelace", email: "ada@deskfleet.dev" },
}

export const DEV_SHOWCASE_SITE: SiteSettings = {
  siteName: "DeskFleet",
  announcement: "",
  allowTeamCreation: true,
  termsOfServiceUrl: "",
  privacyTermsUrl: "",
}

export const DEV_SHOWCASE_TEAMS: Team[] = [
  { id: DEV_SHOWCASE_TEAM_ID, name: "DeskFleet Core", role: "owner" },
  { id: DEV_SHOWCASE_SECONDARY_TEAM_ID, name: "Design Systems", role: "admin" },
]

export const DEV_SHOWCASE_MEMBERS: TeamMember[] = [
  { userId: "user-ada", name: "Ada Lovelace", email: "ada@deskfleet.dev", role: "owner" },
  { userId: "user-linus", name: "Linus Torvalds", email: "linus@deskfleet.dev", role: "admin" },
  { userId: "user-grace", name: "Grace Hopper", email: "grace@deskfleet.dev", role: "member" },
]

export const DEV_SHOWCASE_MACHINES: Machine[] = [
  {
    id: DEV_SHOWCASE_LOCAL_MACHINE_ID,
    teamId: DEV_SHOWCASE_TEAM_ID,
    name: "Studio MacBook Pro",
    originId: "origin-showcase-studio",
    localMachineId: "1",
    online: true,
    lastSeenAt: "2026-04-12T10:18:00.000Z",
    capabilities: {
      desktop: true,
      platform: "darwin",
      mux: MUX_PROFILE,
      muxServer: MUX_PROFILE,
      superAgent: true,
      remoteAgent: { read: true, operate: true, session: true },
    },
  },
  {
    id: DEV_SHOWCASE_REMOTE_MACHINE_ID,
    teamId: DEV_SHOWCASE_TEAM_ID,
    name: "Build Runner us-east",
    originId: "origin-showcase-runner",
    localMachineId: "2",
    online: true,
    lastSeenAt: "2026-04-12T10:17:50.000Z",
    capabilities: {
      desktop: true,
      platform: "linux",
      mux: MUX_PROFILE,
      muxServer: MUX_PROFILE,
      superAgent: true,
      remoteAgent: { read: true, operate: true, session: true },
    },
  },
  {
    id: DEV_SHOWCASE_OFFLINE_MACHINE_ID,
    teamId: DEV_SHOWCASE_TEAM_ID,
    name: "Lab Workstation",
    originId: "origin-showcase-lab",
    localMachineId: "3",
    online: false,
    lastSeenAt: "2026-04-11T22:14:00.000Z",
    capabilities: {
      desktop: true,
      platform: "win32",
    },
  },
]

export const DEV_SHOWCASE_LOCAL_ENROLLMENT: LocalMachineStatus = {
  machineName: "Studio MacBook Pro",
  registrations: [
    {
      configured: true,
      connected: true,
      revoked: false,
      serverUrl: "https://fleet.deskfleet.dev",
      teamId: DEV_SHOWCASE_TEAM_ID,
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      machineName: "Studio MacBook Pro",
      identity: { originId: "origin-showcase-studio", machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID },
    },
  ],
}

export const DEV_SHOWCASE_PROVIDER_SNAPSHOT: ProviderSnapshot = {
  revision: "rev-showcase-1",
  shellEnvironmentDefault: true,
  templates: [
    { id: "claude-code", name: "Claude Code", defaultBinaryPath: "claude" },
    { id: "codex", name: "Codex", defaultBinaryPath: "codex" },
    { id: "cursor", name: "Cursor", defaultBinaryPath: "cursor-agent" },
    { id: "antigravity", name: "Antigravity", defaultBinaryPath: "agy" },
  ],
  providers: [
    { id: "claude-code", template: "claude-code", name: "Claude Code", binaryPath: "/opt/homebrew/bin/claude", env: {} },
    { id: "codex", template: "codex", name: "Codex", binaryPath: "/opt/homebrew/bin/codex", env: {} },
    { id: "cursor", template: "cursor", name: "Cursor Agent", binaryPath: "/usr/local/bin/cursor-agent", env: {} },
  ],
}

export const DEV_SHOWCASE_CATALOGS: Record<string, CatalogSnapshot> = {
  [DEV_SHOWCASE_LOCAL_MACHINE_ID]: {
    teamId: DEV_SHOWCASE_TEAM_ID,
    machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
    machineName: "Studio MacBook Pro",
    sessionIds: [
      DEV_SHOWCASE_SESSION_ID,
      DEV_SHOWCASE_ORCHESTRATION_SESSION_ID,
      DEV_SHOWCASE_CHILD_SESSION_ID,
      DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID,
      DEV_SHOWCASE_MACHINE_SESSION_ID,
      DEV_SHOWCASE_ERROR_SESSION_ID,
      DEV_SHOWCASE_ARCHIVED_SESSION_ID,
    ],
    sessions: [],
    githubBranches: [
      {
        sessionId: DEV_SHOWCASE_SESSION_ID,
        repositories: [{ repository: "yet-another-ai/deskfleet", headRepository: "yet-another-ai/deskfleet", branch: "feat/dev-showcase" }],
      },
    ],
    workspaces: [
      {
        id: DEV_SHOWCASE_WORKSPACE_ID,
        name: "deskfleet",
        worktrees: [
          { id: "wt-main-101", workspaceId: DEV_SHOWCASE_WORKSPACE_ID, directories: [{ path: "/workspace/deskfleet" }] },
          { id: "wt-sess-showcase", workspaceId: DEV_SHOWCASE_WORKSPACE_ID, sessionId: DEV_SHOWCASE_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/feat-dev-showcase" }] },
          { id: "wt-sess-orchestration", workspaceId: DEV_SHOWCASE_WORKSPACE_ID, sessionId: DEV_SHOWCASE_ORCHESTRATION_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/feat-session-references" }] },
          { id: "wt-sess-child-audit", workspaceId: DEV_SHOWCASE_WORKSPACE_ID, sessionId: DEV_SHOWCASE_CHILD_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/audit-sidebar" }] },
          { id: "wt-sess-long-outline", workspaceId: DEV_SHOWCASE_WORKSPACE_ID, sessionId: DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/perf-dynamic-hue" }] },
          { id: "wt-sess-error", workspaceId: DEV_SHOWCASE_WORKSPACE_ID, sessionId: DEV_SHOWCASE_ERROR_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/fix-legacy-auth" }] },
        ],
      },
      {
        id: DEV_SHOWCASE_SECONDARY_WORKSPACE_ID,
        name: "cloud-runtime",
        worktrees: [
          { id: "wt-main-102", workspaceId: DEV_SHOWCASE_SECONDARY_WORKSPACE_ID, directories: [{ path: "/workspace/cloud-runtime" }, { path: "/workspace/cloud-protocol" }] },
        ],
      },
    ],
  },
  [DEV_SHOWCASE_REMOTE_MACHINE_ID]: {
    teamId: DEV_SHOWCASE_TEAM_ID,
    machineId: DEV_SHOWCASE_REMOTE_MACHINE_ID,
    machineName: "Build Runner us-east",
    sessionIds: [DEV_SHOWCASE_REMOTE_SESSION_ID],
    sessions: [],
    workspaces: [
      {
        id: "201",
        name: "release-pipeline",
        worktrees: [
          { id: "wt-main-201", workspaceId: "201", directories: [{ path: "/srv/deskfleet/release-pipeline" }] },
        ],
      },
    ],
  },
}

export const DEV_SHOWCASE_GIT_STATUS: GitStatusSnapshot = {
  sessionId: DEV_SHOWCASE_SESSION_ID,
  directories: [{ path: "/workspace/deskfleet/.worktrees/feat-dev-showcase", repositoryId: "repo-deskfleet" }],
  repositories: [
    {
      id: "repo-deskfleet",
      root: "/workspace/deskfleet/.worktrees/feat-dev-showcase",
      branch: "feat/dev-showcase",
      head: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
      changes: [
        { path: "packages/components/src/views/SessionView.vue", kind: "unstaged", status: "modified", additions: 18, deletions: 4 },
        { path: "packages/components/src/dev-showcase.ts", kind: "untracked", status: "untracked", additions: 142, deletions: 0 },
        { path: "apps/desktop/scripts/dev.ts", kind: "staged", status: "modified", additions: 14, deletions: 2 },
      ],
    },
  ],
}

export const DEV_SHOWCASE_GIT_BRANCHES: GitBranchesSnapshot = {
  workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
  currentBranch: "main",
  branches: ["main", "feat/dev-showcase", "release/0.13"],
}

export const DEV_SHOWCASE_GIT_PREPARATION: GitPreparationSnapshot = {
  workspaceId: DEV_SHOWCASE_WORKSPACE_ID,
  context: "worktree",
  status: "ready",
  repositories: [{ root: "/workspace/deskfleet", branch: "main", changes: [] }],
  baseRevisions: [{ path: "/workspace/deskfleet", revision: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" }],
}

export function createDevShowcaseGitDiff(request: { sessionId: string; repositoryId: string; path: string; kind: "staged" | "unstaged" | "untracked" }): GitFileDiff {
  return {
    ...request,
    binary: false,
    truncated: false,
    patch: [
      `--- a/${request.path}`,
      `+++ b/${request.path}`,
      "@@ -46,4 +46,6 @@",
      " const reading = useConversationReadingStore()",
      "+// Pre-expand showcase disclosures when DESKFLEET_DEV_SHOWCASE=1 is active.",
      " provide(conversationReadingKey, () => reading.session(props.sessionId))",
    ].join("\n"),
  }
}

export const DEV_SHOWCASE_SCHEDULES: ScheduleSnapshot = {
  tasks: [],
  lastObservedAt: "2026-04-12T10:00:00.000Z",
}

export function createDevShowcaseSuperAgentSnapshot(workspaceId: SuperWorkspaceId): SuperSnapshot {
  const isPrimary = workspaceId === DEV_SHOWCASE_WORKSPACE_ID
  const tickets: SuperSnapshot["tickets"] = isPrimary
    ? [
        {
          id: "ticket-ui-unify",
          title: "Unify sidebar & composer UI",
          scope: "Align Owner Agent sidebar rows and session composer with classic mode while keeping workspace agent navigation.",
          summary: "Unified MachineSection, restored full SessionComposer on active sessions, and shared SessionConversationPane.",
          accentSlot: 4,
          provider: "claude-code",
          sessionId: DEV_SHOWCASE_SESSION_ID,
          workerContext: "worktree",
          updatedAt: "2026-04-12T10:15:00.000Z",
        },
        {
          id: "ticket-verify-checks",
          title: "Verify renderer tests & typechecks",
          scope: "Run full renderer Vitest suite, web/desktop vue-tsc typechecks, and package boundary checks.",
          summary: "256 test files (2,706 tests) and both typechecks passed with 0 errors.",
          accentSlot: 18,
          provider: "codex",
          updatedAt: "2026-04-12T10:17:00.000Z",
        },
      ]
    : []

  const messages: SuperSnapshot["messages"] = isPrimary
    ? [
        {
          id: "sa-msg-1",
          role: "user",
          text: "Let's unify the sidebar UI between classic mode and Owner Agent mode so sessions keep the clean classic look, and workspace clicks open the Owner Agent while the right chevron toggles sessions.",
          createdAt: "2026-04-12T10:02:00.000Z",
          state: "answered",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
        },
        {
          id: "sa-msg-2",
          role: "worker",
          text: [
            "### Sidebar Unification Summary",
            "",
            "- Unified `MachineSection.vue` and `SidebarSessionRow.vue` so both Classic and Owner Agent modes share identical row height, hover-reveal actions, drag reorder, and hover tooltips.",
            "- Removed leading provider/bot icons on session rows and restored the **New session** button in the sidebar header and workspace rows.",
            "- Kept Owner Agent workspace navigation: clicking the workspace title opens `WorkspaceAgentView`, while clicking the right chevron expands or collapses its sessions.",
          ].join("\n"),
          createdAt: "2026-04-12T10:05:00.000Z",
          state: "answered",
          workerEvent: "result",
          sourceMessageId: "sa-msg-1",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
          sessionId: DEV_SHOWCASE_SESSION_ID,
          turnId: SHOWCASE_TURN_ID,
          visibleSeq: 1,
        },
        {
          id: "sa-msg-3",
          role: "user",
          text: "Also restore the full composer on session pages in Owner Agent mode with a Worker badge in the header, and share SessionHeader + SessionConversationPane in WorkspaceAgentView.",
          createdAt: "2026-04-12T10:08:00.000Z",
          state: "answered",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
        },
        {
          id: "sa-msg-4",
          role: "worker",
          text: [
            "### Session & Workspace Agent View Parity",
            "",
            "- Removed the read-only `WorkerControls` replacement bar in `SessionView.vue`; active sessions now always render the full `SessionComposer` while Owner Agent Workers show a lightweight **Worker** badge alongside **Back to workspace** in the header.",
            "- Switched `WorkspaceAgentView.vue` to reuse `SessionHeader` (with `ResourcePath`) and `SessionConversationPane` so both views share the same floating gradient composer overlay, reading spotlight, and scroll-to-bottom spring button.",
            "- Trimmed redundant prop-drilling wrappers for a net reduction across the branch.",
          ].join("\n"),
          createdAt: "2026-04-12T10:12:00.000Z",
          state: "answered",
          workerEvent: "result",
          sourceMessageId: "sa-msg-3",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
          sessionId: DEV_SHOWCASE_SESSION_ID,
          turnId: SHOWCASE_TURN_ID,
          visibleSeq: 2,
        },
        {
          id: "sa-msg-5",
          role: "user",
          text: "Run the full renderer tests, web and desktop typechecks, and package boundary verification.",
          createdAt: "2026-04-12T10:14:00.000Z",
          state: "answered",
          ticketId: "ticket-verify-checks",
          ticketIds: ["ticket-verify-checks"],
        },
        {
          id: "sa-msg-6",
          role: "assistant",
          text: [
            "### Verification Results",
            "",
            "| Check | Result |",
            "| :--- | :--- |",
            "| Renderer Vitest (`--project renderer`) | **256 / 256 files, 2,706 tests passed** |",
            "| `@deskfleet/web` (`vue-tsc --noEmit`) | **0 errors** |",
            "| `@deskfleet/desktop` (`vue-tsc --noEmit`) | **0 errors** |",
            "| `scripts/check-package-boundaries.ts` | **Passed across 1,645 files in 22 packages** |",
            "",
            "All checks are green and ready for visual before/after verification.",
          ].join("\n"),
          createdAt: "2026-04-12T10:17:00.000Z",
          state: "answered",
          sourceMessageId: "sa-msg-5",
          ticketId: "ticket-verify-checks",
          ticketIds: ["ticket-verify-checks"],
          visibleSeq: 3,
        },
      ]
    : [
        {
          id: "sa-default-1",
          role: "assistant",
          text: "Ready to coordinate tasks across your workspaces. Ask a question or pick a workspace from the sidebar.",
          createdAt: "2026-04-12T10:00:00.000Z",
          state: "answered",
          visibleSeq: 1,
        },
      ]

  const messageTicketLinks: NonNullable<SuperSnapshot["messageTicketLinks"]> = {}
  for (const msg of messages) {
    if (msg.ticketIds?.length) messageTicketLinks[msg.id] = [...msg.ticketIds]
  }

  return {
    workspaceId,
    messages,
    tickets,
    messageTicketLinks,
    provider: "claude-code",
    coordinator: "claude-code",
    coordinatorProviders: [
      { id: "claude-code", name: "Claude Code" },
      { id: "codex", name: "Codex" },
    ],
    workerProviders: [
      { id: "claude-code", name: "Claude Code" },
      { id: "codex", name: "Codex" },
    ],
    coordinatorUsage: { used: 42800, size: 200000 },
    supportsAttachments: true,
    supportsTicketLinks: true,
    supportsTicketArchive: true,
    supportsStop: true,
    supportsReplyFeedback: true,
    lastRead: isPrimary ? { key: "sa-msg-6", order: 3, messageId: "sa-msg-6", createdAt: "2026-04-12T10:17:00.000Z" } : undefined,
  }
}
