import { randomUUID } from "node:crypto"

export const SHOWCASE_SVG_BASE64 = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="220" viewBox="0 0 480 220" fill="none">`
  + `<rect width="480" height="220" rx="16" fill="#0F172A"/>`
  + `<rect x="24" y="24" width="432" height="172" rx="12" fill="#1E293B" stroke="#334155"/>`
  + `<circle cx="64" cy="64" r="14" fill="#38BDF8"/>`
  + `<rect x="92" y="54" width="180" height="20" rx="6" fill="#E2E8F0"/>`
  + `<rect x="48" y="98" width="384" height="12" rx="6" fill="#64748B"/>`
  + `<rect x="48" y="122" width="312" height="12" rx="6" fill="#475569"/>`
  + `<rect x="48" y="152" width="120" height="24" rx="6" fill="#22C55E"/>`
  + `</svg>`,
).toString("base64")

// Minimal valid 1-sample 8kHz mono PCM WAV header + sample (46 bytes) for the audio player block.
export const SHOWCASE_WAV_BASE64 = "UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAA="

export const SHOWCASE_TERMINAL_OUTPUT = [
  "$ pnpm --filter @deskfleet/desktop typecheck && pnpm --filter @deskfleet/web typecheck\r\n",
  "\u001B[36m> @deskfleet/desktop typecheck\u001B[0m\r\n",
  "\u001B[36m> vue-tsc --noEmit\u001B[0m\r\n",
  "\u001B[32m✓\u001B[0m Checked 182 desktop renderer & main-process modules in 2.18s\r\n",
  "\u001B[36m> @deskfleet/web typecheck\u001B[0m\r\n",
  "\u001B[36m> vue-tsc --noEmit\u001B[0m\r\n",
  "\u001B[32m✓\u001B[0m Checked 164 shared Vue 3.6 Vapor components in 1.94s\r\n",
  "$ node scripts/check-package-boundaries.ts\r\n",
  "\u001B[32m✓\u001B[0m Package boundaries hold across 1,641 files in 22 packages\r\n",
].join("")

const BASE_CONFIG_OPTIONS = [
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

const AVAILABLE_COMMANDS = [
  { name: "plan", description: "Draft a step-by-step execution plan before editing files", input: { hint: "<task summary>" } },
  { name: "review", description: "Review unstaged Git changes for regressions", input: { hint: "[path]" } },
  { name: "compact", description: "Summarize earlier turns to free context window space" },
  { name: "test", description: "Run targeted unit tests for modified packages", input: { hint: "<filter>" } },
]

function promptText(promptBlocks) {
  return (promptBlocks ?? [])
    .filter(block => block && block.type === "text" && typeof block.text === "string")
    .map(block => block.text)
    .join("\n")
}

/**
 * Deterministic in-process ACP AgentProvider injected into real `startDaemon()`.
 * The real DeskFleet daemon handles all SQLite persistence, event sequencing,
 * permissions, elicitations, backlog dispatch, Git status/diff, and channels.
 */
export function createShowcaseAgentProvider({ repoDir, remoteMachineId = "machine-runner" }) {
  const sessionOptions = new Map()

  const getOptions = (sessionId) => {
    let options = sessionOptions.get(sessionId)
    if (!options) {
      options = structuredClone(BASE_CONFIG_OPTIONS)
      sessionOptions.set(sessionId, options)
    }
    return options
  }

  return {
    id: "showcase",
    async readUsage() {
      const now = Date.now()
      return [
        { id: "session-5h", label: "5-hour window", remaining: 0.78, resetsAt: new Date(now + 2.5 * 3_600_000).toISOString() },
        { id: "weekly", label: "Weekly allowance", remaining: 0.86, resetsAt: new Date(now + 4 * 86_400_000).toISOString() },
      ]
    },
    async connect(_config, client) {
      const activeAborts = new Map()
      const emit = async (sessionId, update) => {
        await client.onUpdate({ sessionId, update })
      }

      return {
        initialization: {
          protocolVersion: 1,
          agentInfo: { name: "DeskFleet Showcase Agent", version: "1.0.0" },
          agentCapabilities: {
            loadSession: true,
            promptCapabilities: { image: true, embeddedContext: true },
            sessionCapabilities: { fork: {}, resume: {} },
          },
          _meta: {
            steering: { supported: true, supportsPromptRequired: true },
          },
        },
        async newSession() {
          const sessionId = `prov-${randomUUID().slice(0, 8)}`
          const configOptions = structuredClone(getOptions(sessionId))
          queueMicrotask(() => {
            void emit(sessionId, {
              sessionUpdate: "available_commands_update",
              availableCommands: structuredClone(AVAILABLE_COMMANDS),
            }).catch(() => {})
          })
          return { sessionId, configOptions }
        },
        async forkSession() {
          const sessionId = `prov-${randomUUID().slice(0, 8)}`
          const configOptions = structuredClone(getOptions(sessionId))
          return { sessionId, configOptions }
        },
        async resume(params) {
          const sessionId = params.sessionId
          const configOptions = structuredClone(getOptions(sessionId))
          queueMicrotask(() => {
            void emit(sessionId, {
              sessionUpdate: "available_commands_update",
              availableCommands: structuredClone(AVAILABLE_COMMANDS),
            }).catch(() => {})
          })
          return { configOptions }
        },
        async setConfigOption(params) {
          const options = getOptions(params.sessionId)
          const target = options.find(opt => opt.id === params.configId)
          if (target) target.currentValue = params.value
          return { configOptions: structuredClone(options) }
        },
        async steer(params) {
          const text = promptText(params.prompt)
          await emit(params.sessionId, {
            sessionUpdate: "agent_thought_chunk",
            content: { type: "text", text: `Received steering note: ${text}` },
          })
          return { outcome: "injected" }
        },
        async cancel(sessionId) {
          activeAborts.get(sessionId)?.abort()
        },
        async close() {
          for (const controller of activeAborts.values()) controller.abort()
          activeAborts.clear()
        },
        async prompt(params) {
          const { sessionId } = params
          const text = promptText(params.prompt)
          const controller = new AbortController()
          activeAborts.set(sessionId, controller)

          try {
            if (text.includes("Audit the session disclosure hierarchy first")) {
              await emitPriorDisclosureTurn(emit, sessionId, repoDir)
              return { stopReason: "end_turn" }
            }

            if (text.includes("renders every core session UI element")) {
              await emitPrimaryShowcaseTurn(emit, client, sessionId, repoDir, remoteMachineId, controller.signal)
              return { stopReason: controller.signal.aborted ? "cancelled" : "end_turn" }
            }

            if (text.includes("worktree recovery options") || text.includes("OAuth token schema migration")) {
              await emitElicitationTurn(emit, client, sessionId, controller.signal)
              return { stopReason: controller.signal.aborted ? "cancelled" : "end_turn" }
            }

            if (text.includes("Check free disk space")) {
              await emit(sessionId, {
                sessionUpdate: "agent_message_chunk",
                content: {
                  type: "text",
                  text: "Checked local disk space (**412 GiB free** of 1 TiB) and Docker build cache (**14.6 GiB reclaimable** across 38 dangling layers).",
                },
              })
              return { stopReason: "end_turn" }
            }

            if (text.includes("TURN relay fallback latency")) {
              await emit(sessionId, {
                sessionUpdate: "agent_message_chunk",
                content: {
                  type: "text",
                  text: "TURN relay fallback p95 latency stayed under 82ms across us-east and eu-central. Zero dropped peer sessions were observed during the 24-hour failover window.",
                },
              })
              return { stopReason: "end_turn" }
            }

            if (text.includes("Verify production database schema migration")) {
              await emit(sessionId, {
                sessionUpdate: "agent_thought_chunk",
                content: {
                  type: "text",
                  text: "Connecting to staging schema snapshot to validate migration ordering before dry-run.",
                },
              })
              throw new Error("Upstream model gateway returned HTTP 503 (simulated showcase turn failure for error-state inspection).")
            }

            const outlineMatch = /^\[outline-(\d+)\]\s*(.+?)\n---\n([\s\S]+)$/u.exec(text)
            if (outlineMatch) {
              const turnIndex = Number(outlineMatch[1])
              const reply = outlineMatch[3]
              if (turnIndex === 1) {
                await emit(sessionId, {
                  sessionUpdate: "agent_thought_chunk",
                  content: {
                    type: "text",
                    text: "Audited hidden token contrast and virtualized offscreen row pinning before enabling hue throttle.",
                  },
                })
                await emit(sessionId, {
                  sessionUpdate: "tool_call",
                  toolCallId: "tool-outline-tokens",
                  title: "Inspect styles.css",
                  kind: "read",
                  status: "completed",
                  locations: [{ path: `${repoDir}/packages/components/src/styles.css`, line: 1 }],
                  rawInput: { file: "styles.css", focus: "hue" },
                  content: [{
                    type: "diff",
                    path: "packages/components/src/styles.css",
                    oldText: "--ui-hue-step: 1;",
                    newText: "--ui-hue-step: 1.8;",
                  }],
                })
              }
              await emit(sessionId, {
                sessionUpdate: "agent_message_chunk",
                content: { type: "text", text: reply },
              })
              return { stopReason: "end_turn" }
            }

            // Interactive response for live user prompts typed in the showcase UI.
            await emit(sessionId, {
              sessionUpdate: "agent_thought_chunk",
              content: { type: "text", text: `Processing live showcase prompt through the real local daemon: "${text.slice(0, 120)}"` },
            })
            await emit(sessionId, {
              sessionUpdate: "agent_message_chunk",
              content: {
                type: "text",
                text: `Handled by the real DeskFleet daemon in showcase mode.\n\n> ${text.replaceAll("\n", "\n> ")}`,
              },
            })
            return { stopReason: "end_turn" }
          } finally {
            activeAborts.delete(sessionId)
          }
        },
      }
    },
  }
}

async function emitPriorDisclosureTurn(emit, sessionId, repoDir) {
  await emit(sessionId, {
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
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-prior-read",
    title: "Read SessionView.vue",
    kind: "read",
    status: "completed",
    locations: [{ path: `${repoDir}/packages/components/src/views/SessionView.vue`, line: 1 }],
    rawInput: { path: "packages/components/src/views/SessionView.vue", startLine: 1, endLine: 24 },
    content: [{
      type: "content",
      content: { type: "text", text: "Verified `[data-session-scroll-viewport]` scroll area and top scroll-fade layering above conversation entries." },
    }],
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-prior-search",
    title: "Search CollapsibleRoot across session components",
    kind: "search",
    status: "completed",
    locations: [{ path: `${repoDir}/packages/components/src/styles.css`, line: 1 }],
    content: [{
      type: "content",
      content: { type: "text", text: "Matched 4 disclosure boundaries (`turn`, `activity`, standalone `thought`, and `tool`) sharing `SpringCollapse` and Reka `CollapsibleRoot`." },
    }],
  })
  await emit(sessionId, {
    sessionUpdate: "agent_thought_chunk",
    content: {
      type: "text",
      text: "Clearing `overflow: hidden` once `SpringCollapse` settles open (`data-settled=\"true\"`) lets nested `AgentToolCall` headers stick cleanly beneath `AgentActivityGroup` and `Worked for …` without clipping animations.",
    },
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-prior-diff",
    title: "Draft multi-level sticky disclosure layout in styles.css",
    kind: "edit",
    status: "completed",
    locations: [{ path: `${repoDir}/packages/components/src/styles.css`, line: 1 }],
    content: [{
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
        ":where(.session-turn-work-group, .session-activity-group, .session-tool-group)[data-state=\"open\"] > .session-sticky-header {",
        "  position: sticky;",
        "  display: flex;",
        "  align-items: center;",
        "  background-color: var(--ui-color-canvas);",
        "}",
      ].join("\n"),
    }],
  })
  await emit(sessionId, {
    sessionUpdate: "agent_message_chunk",
    content: {
      type: "text",
      text: [
        "Audited the three-level conversation disclosure hierarchy (`Worked for …` → `3 tool calls · 2 thoughts` → individual tool details):",
        "",
        "- Scoped sticky headers to `[data-state=\"open\"]` so collapsed rows add zero sticky layers, and placed the final assistant answer outside the work group.",
        "- Verified scroll-offset preservation on mid-scroll collapse.",
      ].join("\n"),
    },
  })
}

async function emitPrimaryShowcaseTurn(emit, client, sessionId, repoDir, remoteMachineId, signal) {
  await emit(sessionId, {
    sessionUpdate: "available_commands_update",
    availableCommands: structuredClone(AVAILABLE_COMMANDS),
  })
  await emit(sessionId, {
    sessionUpdate: "usage_update",
    used: 68_420,
    size: 200_000,
    cost: { amount: 0.1845, currency: "USD" },
  })
  await emit(sessionId, {
    sessionUpdate: "agent_thought_chunk",
    content: {
      type: "text",
      text: [
        "This showcase session is backed by the real DeskFleet daemon from the target checkout, running inside an isolated temporary directory.",
        "",
        "- **Real daemon state**: SQLite journal, Git status/diff on a real temporary repo, real `FilesService` previews, real PTY terminals, real `HostSettings`, and real `Schedules`.",
        "- **Deterministic UI states**: Preloaded plan, thoughts, tool calls, diffs, media blocks, pending permission prompt, and queued backlog input.",
      ].join("\n"),
    },
  })
  await emit(sessionId, {
    sessionUpdate: "plan",
    entries: [
      { content: "Boot real DeskFleet daemon in an isolated temporary directory", priority: "high", status: "completed" },
      { content: "Stream deterministic ACP tool calls, diffs, media, and pending permission", priority: "high", status: "in_progress" },
      { content: "Approve permission in UI to observe real backlog dispatch", priority: "medium", status: "pending" },
    ],
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-search-1",
    title: "Search session components and projection types",
    kind: "search",
    status: "completed",
    locations: [{ path: `${repoDir}/packages/components/src/views/SessionView.vue`, line: 1 }],
    content: [{
      type: "content",
      content: { type: "text", text: "Found session components in packages/components/src/components/session/." },
    }],
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-cmd-check",
    title: "pnpm --filter @deskfleet/desktop typecheck",
    kind: "execute",
    status: "completed",
    rawInput: { command: "pnpm --filter @deskfleet/desktop typecheck", cwd: repoDir },
    rawOutput: { exitCode: 0, stdout: "Verified 148 components with 0 errors in 2.41s" },
    content: [{ type: "terminal", terminalId: "term-showcase-1" }],
    _meta: {
      terminal_info: { terminal_id: "term-showcase-1", cwd: repoDir },
      terminal_output: { terminal_id: "term-showcase-1", data: SHOWCASE_TERMINAL_OUTPUT },
      terminal_exit: { terminal_id: "term-showcase-1", exit_code: 0 },
    },
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-edit-session-view",
    title: "Update SessionView.vue reading disclosures",
    kind: "edit",
    status: "completed",
    locations: [{ path: `${repoDir}/packages/components/src/views/SessionView.vue`, line: 1 }],
    content: [{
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
        "const showcaseReady = computed(() => Boolean(props.sessionId))",
        "void showcaseReady",
      ].join("\n"),
    }],
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-mcp-query",
    title: "mcp: sqlite.query (SELECT id, title, lifecycle FROM agent_sessions LIMIT 3)",
    kind: "other",
    status: "completed",
    rawInput: { server: "sqlite-inspector", tool: "query", sql: "SELECT id, title, lifecycle FROM agent_sessions LIMIT 3;" },
    rawOutput: {
      rows: [
        { id: "1", title: "Implement UI Showcase & Session Inspector", lifecycle: "ready" },
        { id: "2", title: "Inspect system disk usage & Docker cache", lifecycle: "ready" },
      ],
    },
    content: [{ type: "content", content: { type: "text", text: "Returned 2 rows from real local SQLite catalog in 3.1ms." } }],
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-failed-probe",
    title: "curl --fail http://127.0.0.1:5999/healthz",
    kind: "execute",
    status: "failed",
    rawInput: { command: "curl --fail http://127.0.0.1:5999/healthz" },
    content: [{
      type: "content",
      content: { type: "text", text: "curl: (7) Failed to connect to 127.0.0.1 port 5999: Connection refused (expected probe failure demo)" },
    }],
  })
  await emit(sessionId, {
    sessionUpdate: "agent_message_chunk",
    content: { type: "image", mimeType: "image/svg+xml", data: SHOWCASE_SVG_BASE64, uri: `file://${repoDir}/docs/guide/architecture.svg` },
  })
  await emit(sessionId, {
    sessionUpdate: "agent_message_chunk",
    content: { type: "audio", mimeType: "audio/wav", data: SHOWCASE_WAV_BASE64 },
  })
  await emit(sessionId, {
    sessionUpdate: "agent_message_chunk",
    content: {
      type: "text",
      text: [
        "### Real-Daemon UI Showcase Summary",
        "",
        "This showcase is backed by the checkout's real `@deskfleet/daemon` in an isolated temporary directory:",
        "",
        "- **Real Daemon Services**: SQLite journal, real Git status/diff, real PTY terminals, real `FilesService`, real `HostSettings`, and real `Schedules`.",
        "- **Document & Web Previews**: Open [docs/guide/preview-guide.md](docs/guide/preview-guide.md), [docs/guide/architecture.svg](docs/guide/architecture.svg), [docs/guide/preview-flow.mmd](docs/guide/preview-flow.mmd), [docs/guide/preview-card.html](docs/guide/preview-card.html), [docs/guide/metrics.csv](docs/guide/metrics.csv), or preview loopback URL http://127.0.0.1:5173.",
        "",
        "```mermaid",
        "flowchart LR",
        "  Browser[\"Browser / Mobile\"] --> Vite[\"Vite WS/SSE Bridge\"]",
        "  Vite --> Daemon[\"Real @deskfleet/daemon\"]",
        "  Daemon --> Git[\"Temp Git Repo & PTY\"]",
        "```",
        "",
        "| Surface Area | Backing | Highlights |",
        "| :--- | :--- | :--- |",
        "| Sessions & Journal | Real `@deskfleet/daemon` | Permissions, elicitations, backlog, fork, archive |",
        "| Git & File Previews | Real `FilesService` + `git` | Live staged/unstaged/base diffs & real files |",
        "| Terminals | Real `TerminalChannel` | Interactive local PTY shell |",
        "| Host Settings & Schedules | Real `host-settings` & `ScheduledTasks` | Persisted inside temp directory |",
        "",
        "```ts",
        "const daemon = await startDaemon(0, { controlDirectory, workspaceDirectory, agentProvider })",
        "```",
      ].join("\n"),
    },
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-remote-mcp-screenshot",
    title: "mcp.deskfleet.deskfleet_remote_mcp_call",
    kind: "other",
    status: "completed",
    rawInput: {
      server: "deskfleet",
      tool: "deskfleet_remote_mcp_call",
      arguments: {
        machineId: remoteMachineId,
        serverId: "auv",
        name: "artifact_read_image",
        arguments: { run_id: "capture-run-412", artifact_id: "staging-dashboard" },
      },
    },
    rawOutput: {
      result: { content: [{ type: "image", mimeType: "image/svg+xml", data: SHOWCASE_SVG_BASE64 }] },
      error: null,
    },
    content: [{ type: "content", content: { type: "text", text: "Captured staging dashboard screenshot (480×220)." } }],
  })
  await emit(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: "tool-perm-deploy",
    title: "pnpm --filter @deskfleet/desktop verify --env staging",
    kind: "execute",
    status: "pending",
    locations: [{ path: `${repoDir}/packages/components/src/views/SessionView.vue`, line: 1 }],
  })

  if (client.requestPermission && !signal.aborted) {
    const decision = await client.requestPermission({
      sessionId,
      toolCall: {
        toolCallId: "tool-perm-deploy",
        title: "pnpm --filter @deskfleet/desktop verify --env staging",
        kind: "execute",
        status: "pending",
        locations: [{ path: `${repoDir}/packages/components/src/views/SessionView.vue`, line: 1 }],
      },
      options: [
        { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
        { optionId: "allow-always", name: "Always allow in session", kind: "allow_always" },
        { optionId: "reject-once", name: "Reject", kind: "reject_once" },
      ],
    }, signal)

    if (!signal.aborted) {
      const rejected = decision?.outcome?.outcome === "cancelled" || decision?.outcome?.optionId === "reject-once"
      await emit(sessionId, {
        sessionUpdate: "tool_call_update",
        toolCallId: "tool-perm-deploy",
        status: rejected ? "failed" : "completed",
        content: [{
          type: "content",
          content: {
            type: "text",
            text: rejected ? "Permission rejected by user." : "Staging verification completed cleanly after approval.",
          },
        }],
      })
    }
  }
}

async function emitElicitationTurn(emit, client, sessionId, signal) {
  await emit(sessionId, {
    sessionUpdate: "agent_thought_chunk",
    content: { type: "text", text: "Detected a dirty worktree state; requesting user recovery preferences via interactive elicitation." },
  })
  if (client.requestElicitation && !signal.aborted) {
    const response = await client.requestElicitation({
      sessionId,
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
    }, signal)

    if (!signal.aborted) {
      await emit(sessionId, {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: `Received elicitation response (${response?.action ?? "accept"}): \`${JSON.stringify(response?.content ?? {})}\`.`,
        },
      })
    }
  }
}
