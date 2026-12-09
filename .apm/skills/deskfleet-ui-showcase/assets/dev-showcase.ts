import type * as acp from "@agentclientprotocol/sdk/unstable"
import { agentComposerCatalog, agentConfiguration, type AgentConfiguration } from "@deskfleet-repo/packages/protocol/src/agent-configuration.ts"
import { AGENT_CHUNK_BYTES, type AgentEvent, type AgentInput, type AgentReceipt, type AgentSnapshot } from "@deskfleet-repo/packages/protocol/src/agent.ts"
import type { CatalogSnapshot } from "@deskfleet-repo/packages/protocol/src/catalog.ts"
import type { GitDiffRequest } from "@deskfleet-repo/packages/protocol/src/git.ts"
import type { AgentProviderConfig, AgentProviderInput, AgentProviderSettings, ProviderSnapshot } from "@deskfleet-repo/packages/protocol/src/provider.ts"
import { DEFAULT_APPEARANCE_SETTINGS } from "@deskfleet-repo/packages/client/src/appearance.ts"
import type { CentralApi, CentralEvent, Machine, Team } from "@deskfleet-repo/packages/client/src/central.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import { DEFAULT_LOCALE } from "@deskfleet-repo/packages/client/src/i18n.ts"
import type { LocalChannelEvent, LocalChannelOpen, LocalChannelsApi } from "@deskfleet-repo/packages/client/src/local-channels.ts"
import type { PortForward, PortForwardRequest, PortsApi } from "@deskfleet-repo/packages/client/src/ports.ts"
import type { SpeechApi, SpeechEvent } from "@deskfleet-repo/packages/client/src/speech.ts"
import type { SystemStatus } from "@deskfleet-repo/packages/protocol/src/system.ts"
import {
  createDevShowcaseArchivedEvents,
  createDevShowcaseArchivedSnapshot,
  createDevShowcaseChildEvents,
  createDevShowcaseChildSnapshot,
  createDevShowcaseConfiguration,
  createDevShowcaseErrorEvents,
  createDevShowcaseErrorSnapshot,
  createDevShowcaseEvents,
  createDevShowcaseGitDiff,
  createDevShowcaseLongOutlineEvents,
  createDevShowcaseLongOutlineSnapshot,
  createDevShowcaseMachineSnapshot,
  createDevShowcaseOrchestrationEvents,
  createDevShowcaseOrchestrationSnapshot,
  createDevShowcaseRemoteEvents,
  createDevShowcaseRemoteSnapshot,
  createDevShowcaseSnapshot,
  createDevShowcaseSuperAgentSnapshot,
  DEV_SHOWCASE_ACCOUNT,
  DEV_SHOWCASE_ARCHIVED_SESSION_ID,
  DEV_SHOWCASE_AVAILABLE_COMMANDS,
  DEV_SHOWCASE_CATALOGS,
  DEV_SHOWCASE_CHILD_SESSION_ID,
  DEV_SHOWCASE_CONFIG_OPTIONS,
  DEV_SHOWCASE_ERROR_SESSION_ID,
  DEV_SHOWCASE_GIT_BRANCHES,
  DEV_SHOWCASE_GIT_PREPARATION,
  DEV_SHOWCASE_GIT_STATUS,
  DEV_SHOWCASE_LOCAL_ENROLLMENT,
  DEV_SHOWCASE_LOCAL_MACHINE_ID,
  DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID,
  DEV_SHOWCASE_MACHINE_SESSION_ID,
  DEV_SHOWCASE_MACHINES,
  DEV_SHOWCASE_MEMBERS,
  DEV_SHOWCASE_ORCHESTRATION_SESSION_ID,
  DEV_SHOWCASE_PROVIDER_SNAPSHOT,
  DEV_SHOWCASE_REMOTE_MACHINE_ID,
  DEV_SHOWCASE_REMOTE_SESSION_ID,
  DEV_SHOWCASE_SCHEDULES,
  DEV_SHOWCASE_SESSION_ID,
  DEV_SHOWCASE_SITE,
  DEV_SHOWCASE_TEAM_ID,
  DEV_SHOWCASE_TEAMS,
  DEV_SHOWCASE_TERMINAL_OUTPUT,
  DEV_SHOWCASE_VIRTUAL_FILES,
  type DevShowcaseVirtualFile,
} from "./dev-showcase-fixtures.ts"

export * from "./dev-showcase-fixtures.ts"

function normalizeShowcasePath(baseDir: string, relativePath: string): string {
  const combined = relativePath.startsWith("/") ? relativePath : `${baseDir}/${relativePath}`
  const parts: string[] = []
  for (const part of combined.split("/")) {
    if (!part || part === ".") continue
    if (part === "..") parts.pop()
    else parts.push(part)
  }
  return `/${parts.join("/")}`
}

function resolveShowcaseVirtualFile(uri: string, basePath?: string): DevShowcaseVirtualFile | undefined {
  const withoutHash = uri.split("#", 1)[0] ?? ""
  const withoutLine = withoutHash.replace(/:[1-9]\d*(?::[1-9]\d*)?$/u, "")
  const rawPath = withoutLine.startsWith("file://") ? decodeURIComponent(withoutLine.slice("file://".length)) : decodeURIComponent(withoutLine)
  const baseDir = basePath ? basePath.replace(/\/[^/]*$/u, "") || "/" : "/workspace/deskfleet"
  return DEV_SHOWCASE_VIRTUAL_FILES[normalizeShowcasePath(baseDir, rawPath)]
}

interface SessionRecordState {
  machineId: string
  snapshot: AgentSnapshot
  events: AgentEvent[]
  configuration: AgentConfiguration
  configOptions: acp.SessionConfigOption[]
}

function createInitialSessions(): Map<string, SessionRecordState> {
  const showcaseSnapshot = createDevShowcaseSnapshot()
  const orchestrationSnapshot = createDevShowcaseOrchestrationSnapshot()
  const childSnapshot = createDevShowcaseChildSnapshot()
  const longOutlineSnapshot = createDevShowcaseLongOutlineSnapshot()
  const machineSnapshot = createDevShowcaseMachineSnapshot()
  const errorSnapshot = createDevShowcaseErrorSnapshot()
  const archivedSnapshot = createDevShowcaseArchivedSnapshot()
  const remoteSnapshot = createDevShowcaseRemoteSnapshot()
  return new Map<string, SessionRecordState>([
    [DEV_SHOWCASE_SESSION_ID, {
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: showcaseSnapshot,
      events: createDevShowcaseEvents(showcaseSnapshot),
      configuration: createDevShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
    [DEV_SHOWCASE_ORCHESTRATION_SESSION_ID, {
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: orchestrationSnapshot,
      events: createDevShowcaseOrchestrationEvents(orchestrationSnapshot),
      configuration: createDevShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
    [DEV_SHOWCASE_CHILD_SESSION_ID, {
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: childSnapshot,
      events: createDevShowcaseChildEvents(childSnapshot),
      configuration: createDevShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
    [DEV_SHOWCASE_LONG_OUTLINE_SESSION_ID, {
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: longOutlineSnapshot,
      events: createDevShowcaseLongOutlineEvents(longOutlineSnapshot),
      configuration: createDevShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
    [DEV_SHOWCASE_MACHINE_SESSION_ID, {
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: machineSnapshot,
      events: [],
      configuration: createDevShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
    [DEV_SHOWCASE_ERROR_SESSION_ID, {
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: errorSnapshot,
      events: createDevShowcaseErrorEvents(errorSnapshot),
      configuration: createDevShowcaseConfiguration("codex"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
    [DEV_SHOWCASE_ARCHIVED_SESSION_ID, {
      machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: archivedSnapshot,
      events: createDevShowcaseArchivedEvents(archivedSnapshot),
      configuration: createDevShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
    [DEV_SHOWCASE_REMOTE_SESSION_ID, {
      machineId: DEV_SHOWCASE_REMOTE_MACHINE_ID,
      snapshot: remoteSnapshot,
      events: createDevShowcaseRemoteEvents(remoteSnapshot),
      configuration: createDevShowcaseConfiguration("codex"),
      configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
    }],
  ])
}

/** In-memory Central + ACP host for DeskFleet UI Showcase without a daemon or account login. */
export function createDevShowcaseDesktopApi(base?: Partial<DeskfleetDesktopApi>): DeskfleetDesktopApi {
  const search = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : undefined
  const emptyCatalog = search?.get("emptyCatalog") === "1" || search?.get("emptyCatalog") === "true"
  const offlineLocalMachine = search?.get("offline") === "1" || search?.get("offline") === "true"
  if (typeof window !== "undefined") {
    if (emptyCatalog && (!window.location.hash || window.location.hash === "#")) {
      window.location.hash = "#/"
    } else if (!emptyCatalog && search?.get("route") !== "new" && (!window.location.hash || window.location.hash === "#" || window.location.hash === "#/")) {
      window.location.hash = `#/sessions/${DEV_SHOWCASE_SESSION_ID}`
    }
  }

  const centralListeners = new Set<(event: CentralEvent) => void>()
  const channelListeners = new Set<(event: LocalChannelEvent) => void>()
  const speechListeners = new Set<(event: SpeechEvent) => void>()
  const activeSpeech = new Map<string, ReturnType<typeof setInterval>>()
  const emitSpeech = (event: SpeechEvent) => {
    for (const listener of speechListeners) listener(event)
  }
  const speech: SpeechApi = {
    async status() {
      return { supported: true }
    },
    async start(request) {
      const existing = activeSpeech.get(request.sessionId)
      if (existing) clearInterval(existing)
      emitSpeech({ sessionId: request.sessionId, type: "started" })
      let step = 0
      const timer = setInterval(() => {
        step += 1
        const level = 0.2 + 0.65 * Math.abs(Math.sin(step * 0.7))
        emitSpeech({ sessionId: request.sessionId, type: "level", level })
        if (step === 6) {
          emitSpeech({
            sessionId: request.sessionId,
            type: "result",
            text: "Check the composer icon alignment in dark and light themes.",
            final: false,
          })
        }
      }, 120)
      activeSpeech.set(request.sessionId, timer)
    },
    async stop(sessionId) {
      const timer = activeSpeech.get(sessionId)
      if (timer) {
        clearInterval(timer)
        activeSpeech.delete(sessionId)
      }
      emitSpeech({
        sessionId,
        type: "result",
        text: "Check the composer icon alignment in dark and light themes.",
        final: true,
      })
      emitSpeech({ sessionId, type: "ended" })
    },
    async cancel(sessionId) {
      const timer = activeSpeech.get(sessionId)
      if (timer) {
        clearInterval(timer)
        activeSpeech.delete(sessionId)
      }
      emitSpeech({ sessionId, type: "ended" })
    },
    onEvent(listener) {
      speechListeners.add(listener)
      return () => { speechListeners.delete(listener) }
    },
  }
  const openChannels = new Map<string, LocalChannelOpen & { buffer: string }>()
  const teams = structuredClone(DEV_SHOWCASE_TEAMS)
  const machines = structuredClone(DEV_SHOWCASE_MACHINES).map(machine =>
    offlineLocalMachine && machine.id === DEV_SHOWCASE_LOCAL_MACHINE_ID
      ? { ...machine, online: false }
      : machine,
  )
  const catalogs: Record<string, CatalogSnapshot> = structuredClone(DEV_SHOWCASE_CATALOGS)
  if (emptyCatalog) {
    for (const catalog of Object.values(catalogs)) {
      catalog.sessionIds = []
      catalog.sessions = []
      catalog.githubBranches = []
      for (const workspace of catalog.workspaces) {
        workspace.worktrees = workspace.worktrees.filter(worktree => !worktree.sessionId)
      }
    }
  }
  const providerState: ProviderSnapshot = structuredClone(DEV_SHOWCASE_PROVIDER_SNAPSHOT)
  const mcpServers: Array<{ id: string; name: string; enabled: boolean; builtIn?: boolean; transport: string; command?: string; args?: string[]; env?: Record<string, string>; url?: string; headers?: Record<string, string> }> = [
    { id: "auv", name: "auv", enabled: true, builtIn: true, transport: "stdio", command: "auv", args: ["mcp"], env: {} },
    { id: "github", name: "GitHub MCP", enabled: true, transport: "http", url: "https://api.githubcopilot.com/mcp/", headers: {} },
    { id: "sqlite", name: "SQLite Inspector", enabled: false, transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-sqlite"], env: {} },
  ]
  const sessions = emptyCatalog ? new Map<string, SessionRecordState>() : createInitialSessions()
  const fallbackSnapshot = () => sessions.get(DEV_SHOWCASE_SESSION_ID)?.snapshot ?? createDevShowcaseSnapshot()
  const stoppedSessions = new Set<string>()
  const showcaseTerminalTranscripts = new Map<string, string>()
  const initialShellOutput = [
    DEV_SHOWCASE_TERMINAL_OUTPUT,
    "$ git log --oneline -n 12\r\n",
    "\u001B[33m3ceb94e4\u001B[0m fix(ui): fix sidebar items requiring two taps on touchscreens (#680)\r\n",
    "\u001B[33me95215da\u001B[0m refactor(protocol,daemon): extract wire contracts and organize daemon by feature (#672)\r\n",
    "\u001B[33m708cda4e\u001B[0m fix(mobile): restore keyboard and pointer input on iOS and Android (#659)\r\n",
    "\u001B[33m2af03d52\u001B[0m style(components): unify four-state interactive and active icon colors (#602)\r\n",
    "\u001B[33m8b9092ed\u001B[0m feat(terminal): copy selection on Ctrl+C when text is selected (#588)\r\n",
    "\u001B[33m5920094f\u001B[0m feat(components): add interruptible spring motion across UI (#513)\r\n",
    "\u001B[33m4376e59d\u001B[0m feat(components): add auxiliary terminal keypad for touch and keyboardless input (#511)\r\n",
    "\u001B[33m9c755f73\u001B[0m style(components): refine chromatic accent saturation and unify sidebar/tab nav styling (#469)\r\n",
    "\u001B[33mcb11018d\u001B[0m fix(ui): cap tab widths and fade overflowing titles (#398)\r\n",
    "\u001B[33mc157055a\u001B[0m style(components): refine card, button, and machine indicator styles (#372)\r\n",
    "\u001B[33mcc0b332d\u001B[0m fix(ci): harden remote terminal PTY smoke against connected-before-stdin race (#326)\r\n",
    "\u001B[33m3ebb6ccb\u001B[0m feat(components): add motion, depth, and effects to the design system (#318)\r\n",
    "$ curl -s https://example.com/deskfleet/releases/v0.25.0/artifacts/deskfleet-terminal-preview-long-url-for-soft-wrap-selection-verification.tar.gz\r\n",
    "\u001B[32m200 OK\u001B[0m · 4.2 MB verified (sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08)\r\n",
    "$ pnpm --filter @deskfleet/desktop exec vitest run --project renderer ../../packages/components/src/components/terminal/\r\n",
    "\u001B[32m ✓\u001B[0m TerminalSurface.test.ts (19 tests) 67ms\r\n",
    "\u001B[32m ✓\u001B[0m TerminalToolbar.test.ts (11 tests) 137ms\r\n",
    "\u001B[32m ✓\u001B[0m TerminalTextOverlay.test.ts (2 tests) 26ms\r\n",
    "\u001B[32m ✓\u001B[0m TerminalSearch.test.ts (9 tests) 103ms\r\n",
    "\u001B[32m ✓\u001B[0m LiveTerminal.test.ts (16 tests) 76ms\r\n",
    "\u001B[32m ✓\u001B[0m TerminalWorkspace.test.ts (8 tests) 106ms\r\n",
    "\u001B[32m ✓\u001B[0m useTerminalAddons.test.ts (4 tests) 35ms\r\n",
    "\u001B[32m ✓\u001B[0m TerminalSurface.lifecycle.test.ts (2 tests) 145ms\r\n",
    "\r\n",
    " Test Files  \u001B[32m8 passed\u001B[0m (8)\r\n",
    "      Tests  \u001B[32m71 passed\u001B[0m (71)\r\n",
    "\r\n",
    "\u001B[1;34mada@studio\u001B[0m \u001B[36mdeskfleet\u001B[0m % ",
  ].join("")
  const superAgentRooms = new Map<string, ReturnType<typeof createDevShowcaseSuperAgentSnapshot>>()
  type ShowcaseTerminalRecord = {
    id: string
    title: string
    cwd: string
    cols: number
    rows: number
    status: "running"
    worktreeId?: string
    createdAt: string
  }
  const showcaseTerminalsByMachine: Record<string, ShowcaseTerminalRecord[]> = {
    [DEV_SHOWCASE_LOCAL_MACHINE_ID]: [
      {
        id: "term-1",
        title: "zsh",
        cwd: "/workspace/deskfleet/.worktrees/feat-dev-showcase",
        worktreeId: "wt-sess-showcase",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: "2026-04-12T10:00:00.000Z",
      },
      {
        id: "term-2",
        title: "cargo watch",
        cwd: "/workspace/deskfleet",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: "2026-04-12T10:02:00.000Z",
      },
    ],
    [DEV_SHOWCASE_REMOTE_MACHINE_ID]: [
      {
        id: "term-runner-1",
        title: "release-watch",
        cwd: "/srv/deskfleet/release-pipeline",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: "2026-04-12T10:04:00.000Z",
      },
    ],
  }
  const runnerInitialOutput = [
    "$ systemctl --user status deskfleet-runner.service\r\n",
    "\u001B[32m●\u001B[0m deskfleet-runner.service - DeskFleet Remote Build Runner (us-east)\r\n",
    "     Active: \u001B[32mactive (running)\u001B[0m since Sun 2026-04-12 08:00:00 UTC; 2h 18min ago\r\n",
    "$ ss -tlnp | grep -E '5173|5432'\r\n",
    "LISTEN 0      511        127.0.0.1:5173       0.0.0.0:*    users:((\"vite\",pid=4182,fd=19))\r\n",
    "LISTEN 0      244        127.0.0.1:5432       0.0.0.0:*    users:((\"postgres\",pid=1904,fd=7))\r\n",
    "\u001B[1;32mrunner@us-east\u001B[0m \u001B[36mrelease-pipeline\u001B[0m % ",
  ].join("")
  showcaseTerminalTranscripts.set("term-1", initialShellOutput)
  showcaseTerminalTranscripts.set("term-2", `${DEV_SHOWCASE_TERMINAL_OUTPUT}\u001B[1;34mada@studio\u001B[0m \u001B[36mdeskfleet\u001B[0m % `)
  showcaseTerminalTranscripts.set("term-runner-1", runnerInitialOutput)
  const promptForMachine = (machineId: string) =>
    machineId === DEV_SHOWCASE_REMOTE_MACHINE_ID
      ? "\u001B[1;32mrunner@us-east\u001B[0m \u001B[36mrelease-pipeline\u001B[0m % "
      : "\u001B[1;34mada@studio\u001B[0m \u001B[36mdeskfleet\u001B[0m % "
  const terminalsForMachine = (machineId: string): ShowcaseTerminalRecord[] => {
    showcaseTerminalsByMachine[machineId] ??= []
    return showcaseTerminalsByMachine[machineId]!
  }
  const findShowcaseTerminal = (termId: string, machineId: string): ShowcaseTerminalRecord => {
    const localList = terminalsForMachine(machineId)
    const direct = localList.find(item => item.id === termId)
    if (direct) return direct
    for (const list of Object.values(showcaseTerminalsByMachine)) {
      const match = list.find(item => item.id === termId)
      if (match) return match
    }
    return localList[0] ?? showcaseTerminalsByMachine[DEV_SHOWCASE_LOCAL_MACHINE_ID]![0]!
  }
  let createdSessionSeq = 0
  let systemSampleStep = 0
  let nextForwardSeq = 3
  const showcaseForwards: PortForward[] = [
    {
      id: "fwd-showcase-1",
      target: { teamId: DEV_SHOWCASE_TEAM_ID, machineId: DEV_SHOWCASE_REMOTE_MACHINE_ID },
      localHost: "127.0.0.1",
      localPort: 5173,
      targetHost: "127.0.0.1",
      targetPort: 5173,
    },
    {
      id: "fwd-showcase-2",
      target: { teamId: DEV_SHOWCASE_TEAM_ID, machineId: DEV_SHOWCASE_REMOTE_MACHINE_ID },
      localHost: "127.0.0.1",
      localPort: 15432,
      targetHost: "127.0.0.1",
      targetPort: 5432,
    },
  ]
  const ports: PortsApi = {
    async list() {
      return structuredClone(showcaseForwards)
    },
    async start(request: PortForwardRequest) {
      const requestedLocal = request.localPort && request.localPort > 0 ? request.localPort : 49150 + nextForwardSeq
      const created: PortForward = {
        id: `fwd-showcase-${nextForwardSeq++}`,
        target: { teamId: request.target.teamId, machineId: request.target.machineId },
        localHost: "127.0.0.1",
        localPort: requestedLocal,
        targetHost: request.targetHost ?? "127.0.0.1",
        targetPort: request.targetPort,
      }
      showcaseForwards.push(created)
      return structuredClone(created)
    },
    async stop(id: string) {
      const index = showcaseForwards.findIndex(item => item.id === id)
      if (index >= 0) showcaseForwards.splice(index, 1)
    },
  }

  const emitCentral = (event: CentralEvent) => {
    for (const listener of centralListeners) listener(event)
  }
  const emitChannelMessage = (connectionId: string, payload: unknown) => {
    const bytes = new TextEncoder().encode(`${JSON.stringify(payload)}\n`)
    for (let offset = 0; offset < bytes.byteLength; offset += AGENT_CHUNK_BYTES) {
      const chunk = bytes.slice(offset, offset + AGENT_CHUNK_BYTES)
      for (const listener of channelListeners) listener({ connectionId, kind: "message", data: chunk })
    }
  }
  const broadcastAgentNotification = (machineId: string, method: string, params: unknown) => {
    for (const [connectionId, channel] of openChannels) {
      if (channel.purpose === "agent" && channel.machineId === machineId) {
        emitChannelMessage(connectionId, { jsonrpc: "2.0", method, params })
      }
    }
  }

  function appendSessionEvent(state: SessionRecordState, draft: Omit<AgentEvent, "seq">): AgentEvent {
    const nextSeq = (BigInt(state.snapshot.session.lastEventSeq || "0") + 1n).toString()
    const event: AgentEvent = { ...draft, seq: nextSeq }
    state.snapshot.session.lastEventSeq = nextSeq
    state.snapshot.session.updatedAt = draft.createdAt
    state.events.push(event)
    broadcastAgentNotification(state.machineId, "_deskfleet/session/event", event)
    return event
  }

  function applyConfigSelection(state: SessionRecordState, params: Record<string, unknown>): AgentConfiguration {
    for (const option of state.configOptions) {
      if (option.id === "model" && typeof params.model === "string") option.currentValue = params.model
      if (option.id === "reasoning_effort" && typeof params.reasoningEffort === "string") option.currentValue = params.reasoningEffort
      if (option.id === "mode" && typeof params.mode === "string") option.currentValue = params.mode
      if (params.configValues && typeof params.configValues === "object" && !Array.isArray(params.configValues)) {
        const nextValue = (params.configValues as Record<string, unknown>)[option.id]
        if (typeof nextValue === "string" && option.type === "select") option.currentValue = nextValue
        if (typeof nextValue === "boolean" && option.type === "boolean") option.currentValue = nextValue
      }
    }
    const nextOptions = structuredClone(state.configOptions)
    state.configuration = {
      provider: state.snapshot.session.provider,
      ...agentConfiguration(nextOptions),
      ...agentComposerCatalog(nextOptions, DEV_SHOWCASE_AVAILABLE_COMMANDS),
      updatedAt: new Date().toISOString(),
    }
    return structuredClone(state.configuration)
  }

  async function handleAgentMethod(machineId: string, method: string, rawParams: unknown): Promise<unknown> {
    const params = (rawParams && typeof rawParams === "object" ? rawParams : {}) as Record<string, unknown>
    const sessionId = typeof params.sessionId === "string" ? params.sessionId : DEV_SHOWCASE_SESSION_ID
    const state = sessions.get(sessionId)

    switch (method) {
      case "initialize":
        return { protocolVersion: 1, agentCapabilities: { loadSession: true } }
      case "_deskfleet/agent/configuration": {
        const providerId = typeof params.provider === "string" ? params.provider : "claude-code"
        return createDevShowcaseConfiguration(providerId)
      }
      case "_deskfleet/session/configuration":
        return structuredClone((state ?? sessions.get(DEV_SHOWCASE_SESSION_ID))?.configuration ?? createDevShowcaseConfiguration())
      case "_deskfleet/session/configure":
        return state ? applyConfigSelection(state, params) : createDevShowcaseConfiguration()
      case "_deskfleet/session/switch-agent": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        const providerId = typeof params.provider === "string" ? params.provider : state.snapshot.session.provider
        state.snapshot.session.provider = providerId
        applyConfigSelection(state, {})
        return structuredClone(state.snapshot)
      }
      case "_deskfleet/session/list":
        return [...sessions.values()]
          .filter(item => item.machineId === machineId)
          .map(item => structuredClone(item.snapshot.session))
      case "_deskfleet/session/create": {
        const now = new Date().toISOString()
        const newId = `90${++createdSessionSeq}`
        const workspaceId = typeof params.workspaceId === "string" && params.workspaceId ? params.workspaceId : undefined
        const providerId = typeof params.provider === "string" ? params.provider : "claude-code"
        const context = params.context === "worktree" ? "worktree" : "directory"
        const title = typeof params.title === "string" && params.title.trim() ? params.title.trim() : "New session"
        const deferStartup = params.deferStartup === true
        const catalog = catalogs[machineId] ?? catalogs[DEV_SHOWCASE_LOCAL_MACHINE_ID]!
        catalog.sessionIds.unshift(newId)
        const workspace = workspaceId ? catalog.workspaces.find(item => item.id === workspaceId) : undefined
        if (workspace) {
          workspace.worktrees.push({
            id: `wt-${newId}`,
            sessionId: newId,
            workspaceId: workspace.id,
            directories: [{ path: "/workspace/deskfleet" }],
          })
        }
        const initialSnapshot: AgentSnapshot = {
          session: {
            id: newId,
            ...(workspaceId ? { workspaceId } : {}),
            title,
            provider: providerId,
            context,
            lifecycle: deferStartup ? "provisioning" : "ready",
            archiveState: "active",
            capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
            lastEventSeq: "0",
            createdAt: now,
            updatedAt: now,
          },
          runs: deferStartup
            ? []
            : [{ generation: 1, sessionId: newId, state: "starting", startedAt: now }],
          turns: [],
          inputs: [],
          permissions: [],
          elicitations: [],
        }
        const record: SessionRecordState = {
          machineId,
          snapshot: initialSnapshot,
          events: [],
          configuration: createDevShowcaseConfiguration(providerId),
          configOptions: structuredClone(DEV_SHOWCASE_CONFIG_OPTIONS),
        }
        applyConfigSelection(record, params)
        sessions.set(newId, record)
        emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId, sessionId: newId })
        if (!deferStartup) {
          await new Promise(resolve => setTimeout(resolve, 1600))
          return structuredClone(record.snapshot)
        }
        setTimeout(() => {
          if (stoppedSessions.has(newId)) return
          const createdAt = new Date().toISOString()
          record.snapshot.session.lifecycle = "ready"
          appendSessionEvent(record, {
            sessionId: newId,
            kind: "session",
            createdAt,
            payload: structuredClone(record.snapshot.session),
          })
          const startingRun = {
            generation: 1,
            sessionId: newId,
            state: "starting" as const,
            startedAt: createdAt,
          }
          record.snapshot.runs = [startingRun]
          appendSessionEvent(record, {
            sessionId: newId,
            kind: "run",
            runGeneration: 1,
            createdAt,
            payload: structuredClone(startingRun),
          })
        }, 1400)
        return structuredClone(record.snapshot)
      }
      case "_deskfleet/session/stop": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        stoppedSessions.add(sessionId)
        const now = new Date().toISOString()
        if (state.snapshot.session.lifecycle === "provisioning") {
          state.snapshot.session.lifecycle = "ready"
          appendSessionEvent(state, {
            sessionId,
            kind: "session",
            createdAt: now,
            payload: structuredClone(state.snapshot.session),
          })
        }
        const existingRun = state.snapshot.runs.at(-1)
        const stoppedRun = {
          generation: existingRun?.generation ?? 1,
          sessionId,
          state: "stopped" as const,
          startedAt: existingRun?.startedAt ?? now,
          endedAt: now,
        }
        if (existingRun) {
          state.snapshot.runs[state.snapshot.runs.length - 1] = stoppedRun
        } else {
          state.snapshot.runs.push(stoppedRun)
        }
        appendSessionEvent(state, {
          sessionId,
          kind: "run",
          runGeneration: stoppedRun.generation,
          createdAt: now,
          payload: structuredClone(stoppedRun),
        })
        return structuredClone(state.snapshot)
      }
      case "_deskfleet/session/subscribe":
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        return structuredClone(state.snapshot)
      case "_deskfleet/session/history": {
        if (!state) return []
        const after = BigInt(typeof params.afterSeq === "string" ? params.afterSeq : "0")
        const limit = typeof params.limit === "number" ? params.limit : 200
        return structuredClone(state.events.filter(event => BigInt(event.seq) > after).slice(0, limit))
      }
      case "_deskfleet/session/read":
        if (state && typeof params.throughSeq === "string") {
          state.snapshot.session.lastReadSeq = params.throughSeq
        }
        return structuredClone(state?.snapshot ?? fallbackSnapshot())
      case "_deskfleet/session/unread":
        if (state) state.snapshot.session.lastReadSeq = "0"
        return structuredClone(state?.snapshot ?? fallbackSnapshot())
      case "_deskfleet/session/rename":
        if (state && typeof params.title === "string") {
          state.snapshot.session.title = params.title
          state.snapshot.session.titleCustomized = true
        }
        return structuredClone(state?.snapshot ?? fallbackSnapshot())
      case "_deskfleet/session/yolo": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        if (typeof params.enabled !== "boolean") throw new Error("Invalid YOLO flag")
        const now = new Date().toISOString()
        const actor = { kind: "user" as const, userId: "user-ada" }
        state.snapshot.session.yolo = params.enabled
        state.snapshot.session.yoloActor = params.enabled ? actor : undefined
        state.snapshot.session.updatedAt = now
        appendSessionEvent(state, {
          sessionId,
          kind: "session",
          createdAt: now,
          payload: structuredClone(state.snapshot.session),
        })
        if (params.enabled) {
          for (const permission of state.snapshot.permissions) {
            if (permission.state !== "pending") continue
            const option = permission.request.options.find(item => item.kind === "allow_always")
              ?? permission.request.options.find(item => item.kind === "allow_once")
              ?? permission.request.options[0]
            if (!option) continue
            permission.state = "resolved"
            permission.optionId = option.optionId
            permission.resolvedAt = now
            appendSessionEvent(state, {
              sessionId,
              kind: "permission",
              turnId: permission.turnId,
              runGeneration: permission.runGeneration,
              createdAt: now,
              payload: structuredClone(permission),
            })
          }
        }
        emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId, sessionId })
        return structuredClone(state.snapshot)
      }
      case "_deskfleet/session/archive":
        if (state) state.snapshot.session.archiveState = "archived"
        return structuredClone(state?.snapshot ?? fallbackSnapshot())
      case "_deskfleet/session/restore":
        if (state) state.snapshot.session.archiveState = "active"
        return structuredClone(state?.snapshot ?? fallbackSnapshot())
      case "_deskfleet/session/delete":
        sessions.delete(sessionId)
        return null
      case "_deskfleet/session/attend":
      case "_deskfleet/session/leave":
      case "_deskfleet/git/subscribe":
      case "_deskfleet/git/unsubscribe":
        return null
      case "_deskfleet/git/branches":
        return structuredClone(DEV_SHOWCASE_GIT_BRANCHES)
      case "_deskfleet/git/prepare":
        return structuredClone(DEV_SHOWCASE_GIT_PREPARATION)
      case "_deskfleet/git/status":
        return { ...structuredClone(DEV_SHOWCASE_GIT_STATUS), sessionId }
      case "_deskfleet/git/diff":
        return createDevShowcaseGitDiff(params as unknown as GitDiffRequest)
      case "_deskfleet/composer/references":
        return {
          files: [
            { path: "packages/components/src/views/SessionView.vue" },
            { path: "packages/components/src/dev-showcase.ts" },
            { path: "apps/desktop/scripts/dev.ts" },
          ],
        }
      case "_deskfleet/composer/resolve":
        return []
      case "_deskfleet/permission/respond": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        const permission = state.snapshot.permissions.find(item => item.id === params.permissionId)
        if (!permission) throw new Error("Permission not found")
        permission.state = "resolved"
        permission.optionId = typeof params.optionId === "string" ? params.optionId : "allow_once"
        permission.resolvedAt = new Date().toISOString()
        appendSessionEvent(state, {
          sessionId,
          kind: "permission",
          turnId: permission.turnId,
          runGeneration: permission.runGeneration,
          createdAt: permission.resolvedAt,
          payload: structuredClone(permission),
        })
        emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId, sessionId })
        return structuredClone(permission)
      }
      case "_deskfleet/input/withdraw": {
        if (state && typeof params.inputId === "string") {
          const input = state.snapshot.inputs.find(item => item.id === params.inputId)
          if (input) {
            input.state = "withdrawn"
            appendSessionEvent(state, {
              sessionId,
              kind: "input",
              inputId: input.id,
              createdAt: new Date().toISOString(),
              payload: structuredClone(input),
            })
          }
        }
        return {
          operationId: String(params.operationId ?? "op-withdraw"),
          commandId: `cmd-${Date.now()}`,
          inputId: typeof params.inputId === "string" ? params.inputId : undefined,
          sessionId,
        } satisfies AgentReceipt
      }
      case "_deskfleet/input/steer": {
        const operationId = String(params.operationId ?? `op-${Date.now()}`)
        const commandId = `cmd-${Date.now()}`
        const inputId = typeof params.inputId === "string" ? params.inputId : undefined
        if (state && inputId) {
          const input = state.snapshot.inputs.find(item => item.id === inputId)
          const activeTurn = state.snapshot.turns.findLast(item => item.state === "running" || item.state === "starting")
          if (input && activeTurn) {
            const now = new Date().toISOString()
            input.state = "delivered"
            input.actualDelivery = "steer"
            input.turnId = activeTurn.id
            input.deliveredAt = now
            appendSessionEvent(state, {
              sessionId,
              kind: "input",
              turnId: activeTurn.id,
              inputId: input.id,
              commandId,
              runGeneration: activeTurn.runGeneration,
              createdAt: now,
              payload: structuredClone(input),
            })
          }
        }
        return { operationId, commandId, inputId, sessionId } satisfies AgentReceipt
      }
      case "_deskfleet/input/retry":
      case "_deskfleet/input/submit": {
        const operationId = String(params.operationId ?? `op-${Date.now()}`)
        const commandId = `cmd-${Date.now()}`
        const inputId = typeof params.inputId === "string" ? params.inputId : `input-${Date.now()}`
        if (state && method === "_deskfleet/input/submit" && Array.isArray(params.content)) {
          const now = new Date().toISOString()
          const latestRun = state.snapshot.runs.at(-1)
          const activeTurn = state.snapshot.turns.findLast(item => item.state === "running" || item.state === "starting")
          const delivery = params.delivery === "steer" ? "steer" : "backlog"
          if (!activeTurn && state.snapshot.session.lifecycle === "ready") {
            stoppedSessions.delete(sessionId)
            const runGeneration = latestRun && ["starting", "running"].includes(latestRun.state)
              ? latestRun.generation
              : (latestRun?.generation ?? 0) + 1
            if (!latestRun || !["starting", "running"].includes(latestRun.state)) {
              const nextRun = {
                generation: runGeneration,
                sessionId,
                state: "running" as const,
                startedAt: now,
              }
              state.snapshot.runs.push(nextRun)
              appendSessionEvent(state, {
                sessionId,
                kind: "run",
                runGeneration,
                createdAt: now,
                payload: structuredClone(nextRun),
              })
            }
            const turnId = `turn-${Date.now()}`
            const created: AgentInput = {
              id: inputId,
              sessionId,
              submissionCommandId: commandId,
              author: { kind: "user", userId: "user-ada" },
              content: params.content as AgentInput["content"],
              acceptedSeq: (BigInt(state.snapshot.session.lastEventSeq || "0") + 1n).toString(),
              state: "delivered",
              requestedDelivery: delivery,
              actualDelivery: "turn_start",
              turnId,
              createdAt: now,
              deliveredAt: now,
            }
            state.snapshot.inputs.push(created)
            appendSessionEvent(state, {
              sessionId,
              kind: "input",
              turnId,
              inputId,
              commandId,
              runGeneration,
              createdAt: now,
              payload: structuredClone(created),
            })
            const nextTurn = {
              id: turnId,
              sessionId,
              initialInputId: inputId,
              dispatchCommandId: commandId,
              runGeneration,
              state: "running" as const,
              consumed: false,
              startedAt: now,
            }
            state.snapshot.turns.push(nextTurn)
            appendSessionEvent(state, {
              sessionId,
              kind: "turn",
              turnId,
              runGeneration,
              createdAt: now,
              payload: structuredClone(nextTurn),
            })
            emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId, sessionId })
          } else {
            const steerIntoActive = Boolean(activeTurn && delivery === "steer")
            const created: AgentInput = {
              id: inputId,
              sessionId,
              submissionCommandId: commandId,
              author: { kind: "user", userId: "user-ada" },
              content: params.content as AgentInput["content"],
              acceptedSeq: (BigInt(state.snapshot.session.lastEventSeq || "0") + 1n).toString(),
              state: steerIntoActive ? "delivered" : "pending",
              requestedDelivery: delivery,
              ...(steerIntoActive && activeTurn ? { actualDelivery: "steer" as const, turnId: activeTurn.id, deliveredAt: now } : {}),
              createdAt: now,
            }
            state.snapshot.inputs.push(created)
            appendSessionEvent(state, {
              sessionId,
              kind: "input",
              ...(steerIntoActive && activeTurn ? { turnId: activeTurn.id, runGeneration: activeTurn.runGeneration } : {}),
              inputId,
              commandId,
              createdAt: now,
              payload: structuredClone(created),
            })
          }
        }
        return { operationId, commandId, inputId, sessionId } satisfies AgentReceipt
      }
      case "_deskfleet/turn/cancel": {
        const operationId = String(params.operationId ?? `op-${Date.now()}`)
        const commandId = `cmd-${Date.now()}`
        if (state) {
          const now = new Date().toISOString()
          const activeTurn = state.snapshot.turns.findLast(item => item.state === "running" || item.state === "starting")
          if (activeTurn) {
            activeTurn.state = "cancelled"
            activeTurn.endedAt = now
            activeTurn.stopReason = "cancelled"
            appendSessionEvent(state, {
              sessionId,
              kind: "turn",
              turnId: activeTurn.id,
              runGeneration: activeTurn.runGeneration,
              createdAt: now,
              payload: structuredClone(activeTurn),
            })
            for (const permission of state.snapshot.permissions) {
              if (permission.turnId === activeTurn.id && permission.state === "pending") {
                permission.state = "cancelled"
                permission.resolvedAt = now
                appendSessionEvent(state, {
                  sessionId,
                  kind: "permission",
                  turnId: activeTurn.id,
                  runGeneration: activeTurn.runGeneration,
                  createdAt: now,
                  payload: structuredClone(permission),
                })
              }
            }
            emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId, sessionId })
          }
        }
        return { operationId, commandId, sessionId } satisfies AgentReceipt
      }
      case "_deskfleet/command/get":
        return null
      case "_deskfleet/super-agent/summary":
        return {
          workspaces: [
            { workspaceId: null, working: false, saActive: false, activeDelegatedSessionIds: [], delegatedCompletedSeqs: {} },
            {
              workspaceId: "101",
              working: false,
              saActive: false,
              activeDelegatedSessionIds: [],
              delegatedCompletedSeqs: {},
              workerSessionIds: [DEV_SHOWCASE_SESSION_ID],
            },
            { workspaceId: "102", working: false, saActive: false, activeDelegatedSessionIds: [], delegatedCompletedSeqs: {} },
          ],
          generatedAt: "2026-04-12T10:17:00.000Z",
        }
      case "_deskfleet/super-agent/snapshot": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        const key = wsId ?? "__default__"
        if (!superAgentRooms.has(key)) superAgentRooms.set(key, createDevShowcaseSuperAgentSnapshot(wsId))
        return structuredClone(superAgentRooms.get(key)!)
      }
      case "_deskfleet/super-agent/send": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        const key = wsId ?? "__default__"
        const room = superAgentRooms.get(key) ?? createDevShowcaseSuperAgentSnapshot(wsId)
        superAgentRooms.set(key, room)
        const text = String(params.text ?? "")
        const msgId = String(params.messageId ?? `sa-user-${Date.now()}`)
        const replyId = `sa-reply-${Date.now()}`
        const now = new Date().toISOString()
        room.messages.push(
          { id: msgId, role: "user", text, createdAt: now, state: "answered" },
          { id: replyId, role: "assistant", sourceMessageId: msgId, text: `Acknowledged: "${text}"`, createdAt: now, state: "answered" },
        )
        return structuredClone(room)
      }
      case "_deskfleet/super-agent/settings": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        const key = wsId ?? "__default__"
        const room = superAgentRooms.get(key) ?? createDevShowcaseSuperAgentSnapshot(wsId)
        superAgentRooms.set(key, room)
        return structuredClone(room)
      }
      case "_deskfleet/super-agent/markRead": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        return {
          workspaceId: wsId,
          working: false,
          saActive: false,
          activeDelegatedSessionIds: [],
          delegatedCompletedSeqs: {},
          ...(wsId === "101" ? { workerSessionIds: [DEV_SHOWCASE_SESSION_ID] } : {}),
        }
      }
      case "_deskfleet/super-agent/followUpRuns":
        return { runs: [] }
      case "_deskfleet/super-agent/feedbackSubscribe":
        return { subscriptionId: `sub-${Date.now()}`, items: [], process: {} }
      case "_deskfleet/super-agent/feedbackUnsubscribe":
        return null
      case "_deskfleet/super-agent/linkMessage":
      case "_deskfleet/super-agent/createTicket":
      case "_deskfleet/super-agent/correct":
      case "_deskfleet/super-agent/archiveTicket": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        const key = wsId ?? "__default__"
        const room = superAgentRooms.get(key) ?? createDevShowcaseSuperAgentSnapshot(wsId)
        superAgentRooms.set(key, room)
        return structuredClone(room)
      }
      default:
        return null
    }
  }

  const nowMs = Date.now()
  const isoOffset = (hours: number) => new Date(nowMs + hours * 3_600_000).toISOString()
  const showcaseSchedules: Record<string, Array<Record<string, unknown>>> = {
    [DEV_SHOWCASE_LOCAL_MACHINE_ID]: [
      {
        id: "sched-nightly-triage",
        title: "Nightly CI & PR triage",
        prompt: "Review failed CI checks across open pull requests and post a summary.",
        workspaceId: "101",
        enabled: true,
        target: { kind: "new", provider: "claude-code", context: "worktree" },
        trigger: { kind: "daily", time: "09:00", timeZone: "Asia/Shanghai" },
        createdAt: isoOffset(-240),
        updatedAt: isoOffset(-2),
        nextRunAt: isoOffset(14),
        lastRun: {
          id: "run-101",
          state: "completed",
          scheduledFor: isoOffset(-2),
          startedAt: isoOffset(-2),
          endedAt: isoOffset(-1.9),
          sessionId: DEV_SHOWCASE_SESSION_ID,
        },
        runs: [
          {
            id: "run-101",
            state: "completed",
            scheduledFor: isoOffset(-2),
            startedAt: isoOffset(-2),
            endedAt: isoOffset(-1.9),
            sessionId: DEV_SHOWCASE_SESSION_ID,
          },
        ],
      },
      {
        id: "sched-weekly-deps",
        title: "Weekly dependency audit",
        prompt: "Check outdated Rust and pnpm packages and prepare a summary.",
        workspaceId: "101",
        enabled: false,
        target: { kind: "new", provider: "codex", context: "directory" },
        trigger: { kind: "weekly", time: "10:30", timeZone: "Asia/Shanghai", weekdays: [1, 4] },
        createdAt: isoOffset(-360),
        updatedAt: isoOffset(-48),
        runs: [],
      },
      {
        id: "sched-release-notes",
        title: "Draft release changelog",
        prompt: "Summarize merged PRs since the latest git tag into release notes.",
        workspaceId: "102",
        enabled: true,
        target: { kind: "new", provider: "claude-code", context: "directory" },
        trigger: { kind: "manual" },
        createdAt: isoOffset(-120),
        updatedAt: isoOffset(-12),
        runs: [],
      },
    ],
    [DEV_SHOWCASE_REMOTE_MACHINE_ID]: [
      {
        id: "sched-runner-smoke",
        title: "Staging smoke verification",
        prompt: "Run smoke checks on staging and report any latency regressions.",
        workspaceId: "201",
        enabled: true,
        target: { kind: "new", provider: "codex", context: "worktree" },
        trigger: { kind: "interval", minutes: 360 },
        createdAt: isoOffset(-180),
        updatedAt: isoOffset(-4),
        nextRunAt: isoOffset(2),
        runs: [],
      },
    ],
  }

  async function handleRpc<T>(machineId: string, method: string, params: unknown): Promise<T> {
    if (method.startsWith("_deskfleet/")) {
      return await handleAgentMethod(machineId, method, params) as T
    }
    const record = (params && typeof params === "object" ? params : {}) as Record<string, unknown>
    switch (method) {
      case "terminalList":
        return structuredClone(terminalsForMachine(machineId)) as unknown as T
      case "terminalDial": {
        const machineTerminals = terminalsForMachine(machineId)
        const terminalId = typeof record.terminalId === "string" ? record.terminalId : `term-${Date.now()}`
        let found = machineTerminals.find(item => item.id === terminalId)
        if (!found) {
          const worktreeId = typeof record.worktreeId === "string" ? record.worktreeId : undefined
          const defaultCwd = machineId === DEV_SHOWCASE_REMOTE_MACHINE_ID ? "/srv/deskfleet/release-pipeline" : "/workspace/deskfleet"
          found = {
            id: terminalId,
            title: "zsh",
            cwd: typeof record.cwd === "string" ? record.cwd : defaultCwd,
            ...(worktreeId ? { worktreeId } : {}),
            cols: typeof record.cols === "number" ? record.cols : 80,
            rows: typeof record.rows === "number" ? record.rows : 24,
            status: "running" as const,
            createdAt: new Date().toISOString(),
          }
          machineTerminals.push(found)
          const initialBanner = machineId === DEV_SHOWCASE_REMOTE_MACHINE_ID ? runnerInitialOutput : `${DEV_SHOWCASE_TERMINAL_OUTPUT}${promptForMachine(machineId)}`
          showcaseTerminalTranscripts.set(terminalId, initialBanner)
        }
        return structuredClone(found) as unknown as T
      }
      case "terminalHangup": {
        const machineTerminals = terminalsForMachine(machineId)
        const idx = machineTerminals.findIndex(item => item.id === record.terminalId)
        if (idx >= 0) machineTerminals.splice(idx, 1)
        if (typeof record.terminalId === "string") showcaseTerminalTranscripts.delete(record.terminalId)
        return null as unknown as T
      }
      case "scheduleList":
        return structuredClone(showcaseSchedules[machineId] ?? []) as unknown as T
      case "scheduleCreate": {
        const schedule = (record.schedule ?? {}) as Record<string, unknown>
        const created = {
          ...schedule,
          id: `sched-${Date.now()}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          runs: [],
        }
        showcaseSchedules[machineId] ??= []
        showcaseSchedules[machineId]!.unshift(created)
        emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId })
        return structuredClone(created) as unknown as T
      }
      case "scheduleUpdate": {
        const list = showcaseSchedules[machineId] ?? []
        const target = list.find(item => item.id === record.scheduleId)
        if (target && record.changes && typeof record.changes === "object") {
          Object.assign(target, record.changes, { updatedAt: new Date().toISOString() })
        }
        emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId })
        return structuredClone(target ?? list[0]) as unknown as T
      }
      case "scheduleDelete": {
        showcaseSchedules[machineId] = (showcaseSchedules[machineId] ?? []).filter(item => item.id !== record.scheduleId)
        emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId })
        return null as unknown as T
      }
      case "scheduleRun": {
        const run = {
          id: `run-${Date.now()}`,
          state: "running",
          scheduledFor: new Date().toISOString(),
          startedAt: new Date().toISOString(),
          sessionId: DEV_SHOWCASE_SESSION_ID,
        }
        return run as unknown as T
      }
      case "providerList":
        return structuredClone(providerState) as unknown as T
      case "mcpServerList":
        return { revision: "rev-mcp-1", servers: structuredClone(mcpServers) } as unknown as T
      case "mcpServerCreate": {
        const input = record.server as Record<string, unknown>
        const created = { ...input, id: `mcp-${Date.now()}` } as (typeof mcpServers)[number]
        mcpServers.push(created)
        return structuredClone(created) as unknown as T
      }
      case "mcpServerUpdate": {
        const target = mcpServers.find(item => item.id === record.serverId)
        if (target && record.changes && typeof record.changes === "object") {
          Object.assign(target, record.changes)
        }
        return structuredClone(target ?? mcpServers[0]!) as unknown as T
      }
      case "mcpServerRemove": {
        const index = mcpServers.findIndex(item => item.id === record.serverId)
        if (index >= 0) mcpServers.splice(index, 1)
        return null as unknown as T
      }
      case "providerCreate": {
        const input = record.provider as AgentProviderInput
        const created: AgentProviderConfig = { ...input, id: `${input.template}-${Date.now()}` }
        providerState.providers.push(created)
        return structuredClone(created) as unknown as T
      }
      case "providerUpdate": {
        const target = providerState.providers.find(item => item.id === record.providerId)
        if (target && record.changes && typeof record.changes === "object") {
          Object.assign(target, record.changes as AgentProviderSettings)
        }
        return structuredClone(target ?? providerState.providers[0]!) as unknown as T
      }
      case "providerRemove":
        providerState.providers = providerState.providers.filter(item => item.id !== record.providerId)
        return null as unknown as T
      case "providerProbe":
        return {
          status: "found",
          binaryPath: "/opt/homebrew/bin/claude",
          version: "1.0.24",
          auth: "authenticated",
          installable: false,
          loginAvailable: true,
        } as unknown as T
      case "providerTest":
        return { agentName: "Claude Code (Showcase)" } as unknown as T
      case "systemStatus": {
        const step = ++systemSampleStep
        const isLocal = machineId === DEV_SHOWCASE_LOCAL_MACHINE_ID
        const cpuWave = isLocal
          ? 24.5 + 6.8 * Math.sin(step * 0.65)
          : 41.2 + 10.4 * Math.sin(step * 0.75)
        const memUsedGiB = isLocal
          ? 18.4 + 0.35 * Math.cos(step * 0.45)
          : 26.8 + 0.65 * Math.sin(step * 0.5)
        const status: SystemStatus = {
          sampledAt: Date.now(),
          cpuUsagePercent: Math.round(cpuWave * 10) / 10,
          memoryUsedBytes: Math.round(memUsedGiB * 1024 ** 3),
          memoryTotalBytes: (isLocal ? 36 : 64) * 1024 ** 3,
          swapUsedBytes: isLocal ? 512 * 1024 ** 2 : 0,
          swapTotalBytes: isLocal ? 8 * 1024 ** 3 : 0,
          cpuModel: isLocal ? "Apple M3 Max" : "AMD EPYC 9R14 16-Core Processor",
          logicalCpuCount: isLocal ? 14 : 16,
          os: isLocal ? "macOS 15.4" : "Ubuntu 24.04.2 LTS",
          arch: isLocal ? "arm64" : "x86_64",
          uptimeSeconds: (isLocal ? 184_320 : 612_900) + step * 2,
          daemonVersion: "0.29.0",
          ...(isLocal ? { battery: { percent: 84, state: "charging" } } : {}),
        }
        return status as unknown as T
      }
      case "capabilities":
        return {
          audio: false,
          displays: [
            { id: 1, width: 1920, height: 1080, refreshRateHz: 60, codecs: ["av1", "h265", "h264"] },
            { id: 2, width: 2560, height: 1440, refreshRateHz: 120, codecs: ["av1", "h265", "h264"] },
          ],
        } as unknown as T
      case "directoryList":
        return {
          path: typeof record.path === "string" ? record.path : "/workspace",
          parentPath: "/",
          entries: [
            { name: "deskfleet", path: "/workspace/deskfleet" },
            { name: "cloud-runtime", path: "/workspace/cloud-runtime" },
          ],
        } as unknown as T
      case "workspaceCreate": {
        const catalog = catalogs[machineId] ?? catalogs[DEV_SHOWCASE_LOCAL_MACHINE_ID]!
        const workspaceId = String(100 + catalog.workspaces.length + 1)
        const created = {
          id: workspaceId,
          name: String(record.name ?? "new-workspace"),
          worktrees: [{ id: `wt-${Date.now()}`, workspaceId, directories: Array.isArray(record.directories) ? record.directories as { path: string }[] : [{ path: "/workspace/new" }] }],
        }
        catalog.workspaces.push(created)
        emitCentral({ type: "catalogChanged", teamId: DEV_SHOWCASE_TEAM_ID, machineId })
        return structuredClone(created) as unknown as T
      }
      default:
        return null as unknown as T
    }
  }

  const channels: LocalChannelsApi = {
    async open(options) {
      openChannels.set(options.connectionId, { ...options, buffer: "" })
    },
    async send(connectionId, data) {
      const channel = openChannels.get(connectionId)
      if (!channel) return
      const chunk = typeof data === "string" ? data : new TextDecoder().decode(data)
      if (channel.purpose === "terminal") {
        const message = JSON.parse(chunk) as { id?: number | string; method?: string; params?: Record<string, unknown> }
        const emitTerminal = (payload: unknown) => {
          const text = JSON.stringify(payload)
          for (const listener of channelListeners) listener({ connectionId, kind: "message", data: text })
        }
        const encodeText = (text: string) => {
          const bytes = new TextEncoder().encode(text)
          let binary = ""
          for (const byte of bytes) binary += String.fromCharCode(byte)
          return btoa(binary)
        }
        if (message.method && message.id !== undefined) {
          const termId = typeof message.params?.sessionId === "string" ? message.params.sessionId : "term-1"
          const term = findShowcaseTerminal(termId, channel.machineId)
          const prompt = promptForMachine(channel.machineId)
          if (message.method === "attach") {
            const transcript = showcaseTerminalTranscripts.get(term.id) ?? `${DEV_SHOWCASE_TERMINAL_OUTPUT}${prompt}`
            emitTerminal({ id: message.id, result: structuredClone(term) })
            const output = encodeText(transcript)
            queueMicrotask(() => {
              emitTerminal({ event: { kind: "output", sessionId: term.id, data: output, offset: transcript.length } })
              emitTerminal({ event: { kind: "ready", sessionId: term.id } })
            })
          } else if (message.method === "input" && typeof message.params?.data === "string") {
            const rawBytes = Uint8Array.from(atob(message.params.data), ch => ch.charCodeAt(0))
            const decoded = new TextDecoder().decode(rawBytes)
            // Strip bracketed paste markers when echoing in the mock shell.
            const cleaned = decoded.replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "")
            const echoed = cleaned
              .replaceAll("\r\n", `\r\n${prompt}`)
              .replaceAll("\r", `\r\n${prompt}`)
              .replaceAll("\n", "\r\n")
              .replaceAll("\x7f", "\b \b")
            const prev = showcaseTerminalTranscripts.get(term.id) ?? ""
            const next = prev + echoed
            showcaseTerminalTranscripts.set(term.id, next)
            emitTerminal({ id: message.id, result: null })
            if (echoed) {
              queueMicrotask(() => {
                emitTerminal({ event: { kind: "output", sessionId: term.id, data: encodeText(echoed), offset: next.length } })
              })
            }
          } else if (message.method === "resize") {
            if (typeof message.params?.cols === "number") term.cols = message.params.cols
            if (typeof message.params?.rows === "number") term.rows = message.params.rows
            emitTerminal({ id: message.id, result: null })
          } else {
            emitTerminal({ id: message.id, result: null })
          }
        }
        return
      }
      channel.buffer += chunk
      const lines = channel.buffer.split("\n")
      channel.buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        const message = JSON.parse(line) as { id?: number | string; method?: string; params?: Record<string, unknown> }
        if (message.method && message.id !== undefined) {
          if (channel.purpose === "terminal") {
            const termId = typeof message.params?.sessionId === "string" ? message.params.sessionId : "term-1"
            const term = findShowcaseTerminal(termId, channel.machineId)
            if (message.method === "attach") {
              emitChannelMessage(connectionId, { id: message.id, result: structuredClone(term) })
              const output = btoa(String.fromCharCode(...new TextEncoder().encode(DEV_SHOWCASE_TERMINAL_OUTPUT)))
              queueMicrotask(() => {
                emitChannelMessage(connectionId, { event: { kind: "output", sessionId: term.id, data: output, offset: DEV_SHOWCASE_TERMINAL_OUTPUT.length } })
                emitChannelMessage(connectionId, { event: { kind: "ready", sessionId: term.id } })
              })
            } else {
              emitChannelMessage(connectionId, { id: message.id, result: null })
            }
            continue
          }
          try {
            const result = await handleAgentMethod(channel.machineId, message.method, message.params)
            emitChannelMessage(connectionId, { jsonrpc: "2.0", id: message.id, result })
          } catch (error) {
            emitChannelMessage(connectionId, {
              jsonrpc: "2.0",
              id: message.id,
              error: { code: -32000, message: error instanceof Error ? error.message : String(error) },
            })
          }
        }
      }
    },
    async close(connectionId) {
      openChannels.delete(connectionId)
    },
    onEvent(listener) {
      channelListeners.add(listener)
      return () => { channelListeners.delete(listener) }
    },
  }

  const central: CentralApi = {
    superAgentAvailability: async () => ({ enabled: true }),
    superAgentConclusions: async () => ([] as never),
    superAgentConfig: async () => ({ mode: "hosted", hostedConfigured: true, canConfigure: true, byoa: null }) as never,
    updateSuperAgentConfig: async () => ({ mode: "hosted", hostedConfigured: true, canConfigure: true, byoa: null }) as never,
    superAgentSessions: async () => ([
      { sessionId: "sa-release-plan", title: "Plan v0.24 sidebar redesign rollout", lastActiveAt: Date.now() - 120_000, engine: "hosted" },
      { sessionId: "sa-triage", title: "Cross-machine build runner triage", lastActiveAt: Date.now() - 3_600_000, engine: "hosted" },
    ]) as never,
    registerSuperAgentMachineSession: async (_teamId, input) => ({
      sessionId: `sa-${Date.now()}`,
      title: input.title ?? "Super Agent",
      lastActiveAt: Date.now(),
      engine: "byoa",
    }) as never,
    superAgentUsage: async () => ({ admitted: true, runtimeConfigured: true, includedCredits: 1000, usedCredits: 120 }) as never,
    createSuperAgentSession: async () => ({ sessionId: `sa-${Date.now()}` }),
    sendSuperAgentMessage: async (_teamId, sessionId) => ({ sessionId, deliveryId: `del-${Date.now()}` }),
    cancelSuperAgentTurn: async () => {},
    superAgentHistory: async (_teamId, sessionId) => ({
      nextIndex: 2,
      status: "idle",
      messages: [
        {
          id: `${sessionId}-m1`,
          role: "user",
          text: "Summarize the v0.28 mobile search and selection quote rollout checklist.",
          at: "2026-04-12T10:12:00.000Z",
          senderId: "user-ada",
        },
        {
          id: `${sessionId}-m2`,
          role: "assistant",
          text: "Rollout checklist ready: top-bar Find in session works offline and for archived sessions, and iOS/Android native selection menus expose Find in session and Quote selection.",
          at: "2026-04-12T10:12:18.000Z",
        },
      ],
    }) as never,
    status: async () => structuredClone(DEV_SHOWCASE_ACCOUNT),
    login: async () => {},
    logout: async () => {},
    openAccountSettings: async () => {},
    githubSettings: async () => ({ configured: true, manageUrl: "https://github.com/apps/deskfleet", authorized: true, login: "ada-lovelace", actAsYou: true }),
    manageGithub: async () => {},
    authorizeGithubApp: async () => {},
    setGithubActAsYou: async enabled => ({ configured: true, manageUrl: "https://github.com/apps/deskfleet", authorized: true, login: "ada-lovelace", actAsYou: enabled }),
    githubPullRequest: async () => ({
      pullRequest: {
        number: 412,
        title: "feat(desktop): add login-free Dev Showcase mode",
        url: "https://github.com/yet-another-ai/deskfleet/pull/412",
        state: "open",
      },
    }),
    githubRepositoryItems: async () => ({ items: [], hasMore: false }) as never,
    billing: async () => ({
      prices: [
        { plan: "go", interval: "month", unitAmount: 2000, currency: "usd" },
        { plan: "pro", interval: "month", unitAmount: 6000, currency: "usd" },
      ],
      plan: "pro",
      limits: { maxActiveSessions: 50, maxTurnsPerSession: null, maxMembers: 25, turnBytes: 107_374_182_400 },
      usage: { activeSessionCount: 3, memberCount: 3, relayedBytes: "10485760" },
      period: { start: "2026-04-01T00:00:00.000Z", end: "2026-05-01T00:00:00.000Z" },
      nextResetAt: "2026-05-01T00:00:00.000Z",
      enterpriseOverride: false,
      subscription: { plan: "pro", status: "active", paidThrough: "2026-05-01T00:00:00.000Z", cancelAtPeriodEnd: false },
      paymentsAvailable: true,
      canManageBilling: true,
    }),
    checkout: async () => {},
    billingPortal: async () => {},
    site: async () => structuredClone(DEV_SHOWCASE_SITE),
    updateTelemetryConsent: async () => {},
    teams: async () => structuredClone(teams),
    createTeam: async (name: string): Promise<Team> => {
      const created: Team = { id: `team-${Date.now()}`, name, role: "owner" }
      teams.push(created)
      return structuredClone(created)
    },
    members: async () => structuredClone(DEV_SHOWCASE_MEMBERS),
    teamUsage: async () => ({ relayedBytes: "10485760", activeSessionCount: 3, memberCount: 3 }),
    teamTurnSettings: async () => ({ availability: "available", urls: [], secretConfigured: false }),
    updateTeamTurnSettings: async (_teamId, settings) => ({ availability: "available", urls: settings.urls, secretConfigured: settings.urls.length > 0 }),
    aiUsage: async (_teamId, query) => ({
      period: query.period,
      timeZone: query.timeZone,
      from: "2026-04-01",
      to: "2026-04-14",
      lastSyncedAt: "2026-04-12T10:18:00.000Z",
      totals: { totalTokens: 68_400, inputTokens: 54_200, outputTokens: 14_200, cachedReadTokens: 12_000, cachedWriteTokens: 0, thoughtTokens: 4_100, turnCount: 18, reportedTurnCount: 18 },
      buckets: [
        { start: "2026-04-08T00:00:00.000Z", totalTokens: 14_200, turnCount: 4, reportedTurnCount: 4, models: { "claude-sonnet-4-5": 14_200 }, members: { "user-ada": 14_200 } },
        { start: "2026-04-10T00:00:00.000Z", totalTokens: 26_400, turnCount: 7, reportedTurnCount: 7, models: { "claude-sonnet-4-5": 26_400 }, members: { "user-ada": 26_400 } },
        { start: "2026-04-12T00:00:00.000Z", totalTokens: 27_800, turnCount: 7, reportedTurnCount: 7, models: { "claude-sonnet-4-5": 27_800 }, members: { "user-ada": 27_800 } },
      ],
      heatmap: Array.from({ length: 371 }, (_, idx) => {
        const d = new Date(Date.parse("2026-04-14T00:00:00.000Z") - (370 - idx) * 86_400_000)
        const date = d.toISOString().slice(0, 10)
        if (date === "2026-04-05") return { date, totalTokens: 29_100, turnCount: 6, reportedTurnCount: 6 }
        if (date === "2026-04-08") return { date, totalTokens: 14_200, turnCount: 4, reportedTurnCount: 4 }
        if (date === "2026-04-10") return { date, totalTokens: 26_400, turnCount: 7, reportedTurnCount: 7 }
        if (date === "2026-04-12") return { date, totalTokens: 27_800, turnCount: 7, reportedTurnCount: 7 }
        if ((idx * 13 + 5) % 9 === 0) return { date, totalTokens: 0, turnCount: 0, reportedTurnCount: 0 }
        const levelTokens = ((idx * 7 + 3) % 4 + 1) * 6_500
        return { date, totalTokens: levelTokens, turnCount: 2, reportedTurnCount: 2 }
      }),
      models: [{ id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", totalTokens: 68_400, turnCount: 18, reportedTurnCount: 18 }],
      members: [{ id: "user-ada", name: "Ada Lovelace", totalTokens: 68_400, turnCount: 18, reportedTurnCount: 18 }],
    }),
    aiUsageSessions: async (_teamId, query) => ({ date: query.date, timeZone: query.timeZone, sessions: [], truncated: false }),
    search: async (_teamId, query) => ({
      results: query.q.trim()
        ? [{
          kind: "chat",
          machineId: DEV_SHOWCASE_LOCAL_MACHINE_ID,
          machineName: "Studio MacBook Pro",
          workspaceId: "101",
          workspaceName: "deskfleet",
          resourceId: DEV_SHOWCASE_SESSION_ID,
          title: "Implement Dev Showcase UI & session elements",
          snippet: `Matched "${query.q}" in showcase conversation transcript`,
          updatedAt: "2026-04-12T10:18:00.000Z",
        }]
        : [],
    }),
    scheduleSnapshot: async (_teamId, machineId) => ({
      tasks: structuredClone(showcaseSchedules[machineId] ?? []),
      lastObservedAt: "2026-04-12T10:18:00.000Z",
    }) as never,
    renameTeam: async (teamId, name) => {
      const target = teams.find(item => item.id === teamId) ?? teams[0]!
      target.name = name
      return structuredClone(target)
    },
    invite: async () => ({ token: "invite-showcase-token", expiresAt: "2026-04-19T00:00:00.000Z" }),
    acceptInvite: async () => structuredClone(teams[0]!),
    setMemberRole: async () => {},
    removeMember: async () => {},
    transferOwnership: async () => {},
    machines: async (teamId) => structuredClone(machines.filter(item => item.teamId === teamId || teamId === DEV_SHOWCASE_TEAM_ID)),
    renameMachine: async (_teamId, machineId, name): Promise<Machine> => {
      const target = machines.find(item => item.id === machineId) ?? machines[0]!
      target.name = name
      if (catalogs[machineId]) catalogs[machineId]!.machineName = name
      return structuredClone(target)
    },
    removeMachine: async () => {},
    enrollHeadless: async (_teamId, request) => ({
      machine: {
        id: `machine-${Date.now()}`,
        teamId: DEV_SHOWCASE_TEAM_ID,
        name: request.name,
        originId: request.originId,
        localMachineId: request.localMachineId,
        online: true,
        capabilities: {},
      },
      token: "showcase-enrollment-token",
    }),
    localEnrollment: async () => structuredClone(DEV_SHOWCASE_LOCAL_ENROLLMENT),
    enrollLocal: async () => structuredClone(DEV_SHOWCASE_LOCAL_ENROLLMENT.registrations[0]!),
    catalog: async (_teamId, machineId) => {
      const snapshot = catalogs[machineId] ?? catalogs[DEV_SHOWCASE_LOCAL_MACHINE_ID]!
      return {
        machineId,
        snapshot: structuredClone(snapshot),
        lastObservedAt: "2026-04-12T10:18:00.000Z",
        providers: {
          revision: providerState.revision,
          providers: providerState.providers.map(({ id, name, icon, template }) => ({ id, name, icon, template })),
        },
      }
    },
    sessions: async (_teamId, machineId, filterSessionId) => {
      return [...sessions.values()]
        .filter(item => item.machineId === machineId && (!filterSessionId || item.snapshot.session.id === filterSessionId))
        .map(({ snapshot }) => ({
          session: structuredClone(snapshot.session),
          turns: snapshot.turns.map(({ id, state, endedAt }) => ({ id, state, endedAt })),
          permissions: snapshot.permissions.map(({ id, state, createdAt }) => ({ id, state, createdAt })),
          elicitations: snapshot.elicitations.map(({ id, state, createdAt }) => ({ id, state, createdAt })),
        }))
    },
    session: async (_teamId, _machineId, sessionId) => {
      const snapshot = sessions.get(sessionId)?.snapshot ?? fallbackSnapshot()
      return {
        snapshot: structuredClone(snapshot),
        lastEventSeq: snapshot.session.lastEventSeq,
        lastObservedAt: "2026-04-12T10:18:00.000Z",
      }
    },
    events: async (_teamId, _machineId, sessionId, after, limit) => {
      const state = sessions.get(sessionId)
      if (!state) return { events: [], lastEventSeq: "0" }
      const afterSeq = BigInt(after || "0")
      const page = state.events.filter(event => BigInt(event.seq) > afterSeq).slice(0, limit)
      return {
        events: structuredClone(page),
        lastEventSeq: state.snapshot.session.lastEventSeq,
      }
    },
    rpc: <T = unknown>(_teamId: string, machineId: string, method: string, params: unknown) => handleRpc<T>(machineId, method, params),
    createPeer: async (_teamId, machineId, purpose) => ({
      peerId: `peer-${machineId}-${purpose}`,
      authorization: {
        peerId: `peer-${machineId}-${purpose}`,
        serverId: "server-showcase",
        teamId: DEV_SHOWCASE_TEAM_ID,
        actor: { kind: "user", userId: "user-ada", deviceId: "device-showcase" },
        targetMachine: { id: machineId, originId: "origin-showcase-studio", localMachineId: "1" },
        transport: "local",
        purpose,
        actions: ["*"],
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
      iceServers: [],
    }),
    offerPeer: async (peerId, sdp) => {
      const peer = new RTCPeerConnection()
      const canvas = document.createElement("canvas")
      canvas.width = 1280
      canvas.height = 720
      const ctx = canvas.getContext("2d")!
      const state = {
        scrollY: 160,
        lastDeltaX: 0,
        lastDeltaY: 0,
        wheelEvents: 0,
      };
      (window as unknown as Record<string, unknown>).__deskfleetShowcaseDesktop = state

      const draw = () => {
        ctx.fillStyle = "#0f172a"
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        // Top bar of simulated remote desktop
        ctx.fillStyle = "#1e293b"
        ctx.fillRect(0, 0, canvas.width, 36)
        ctx.fillStyle = "#94a3b8"
        ctx.font = "600 14px -apple-system, BlinkMacSystemFont, sans-serif"
        ctx.fillText("Build Runner us-east · Remote Desktop (1920 × 1080)", 18, 23)
        const now = new Date()
        const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(performance.now() * 0.005))
        ctx.fillStyle = `rgba(34, 197, 94, ${pulse.toFixed(2)})`
        ctx.beginPath()
        ctx.arc(canvas.width - 178, 18, 5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = "#e2e8f0"
        ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, monospace"
        ctx.fillText(`LIVE · ${now.toISOString().slice(11, 22)}Z`, canvas.width - 164, 23)

        // Simulated scrollable log/editor window on remote desktop
        const winX = 96
        const winY = 68
        const winW = 1088
        const winH = 592
        ctx.fillStyle = "#111827"
        ctx.fillRect(winX, winY, winW, winH)
        ctx.strokeStyle = "#334155"
        ctx.lineWidth = 2
        ctx.strokeRect(winX, winY, winW, winH)

        // Window header
        ctx.fillStyle = "#1f2937"
        ctx.fillRect(winX, winY, winW, 44)
        ctx.fillStyle = "#e2e8f0"
        ctx.font = "600 15px -apple-system, BlinkMacSystemFont, sans-serif"
        ctx.fillText("release-notes.md", winX + 20, winY + 28)

        // Status pill on the left side of the window header so Stream settings never covers it
        const badgeText = state.wheelEvents === 0
          ? `Scroll offset: ${Math.round(state.scrollY)} px · Ready`
          : state.lastDeltaY < 0
            ? `Scroll offset: ${Math.round(state.scrollY)} px · Wheel deltaY < 0 (Reversed ↑)`
            : `Scroll offset: ${Math.round(state.scrollY)} px · Wheel deltaY > 0 (Normal ↓)`
        ctx.fillStyle = state.lastDeltaY < 0 ? "#065f46" : state.lastDeltaY > 0 ? "#1e3a8a" : "#334155"
        ctx.fillRect(winX + 180, winY + 8, 460, 28)
        ctx.fillStyle = "#f8fafc"
        ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, monospace"
        ctx.fillText(badgeText, winX + 194, winY + 27)

        // Clip scrollable body
        ctx.save()
        ctx.beginPath()
        ctx.rect(winX + 2, winY + 45, winW - 20, winH - 47)
        ctx.clip()

        const rowHeight = 46
        for (let i = 1; i <= 40; i += 1) {
          const y = winY + 60 + (i - 1) * rowHeight - state.scrollY
          if (y + rowHeight < winY + 44 || y > winY + winH) continue
          ctx.fillStyle = i % 2 === 0 ? "#1e293b" : "#172033"
          ctx.fillRect(winX + 18, y, winW - 52, rowHeight - 8)
          ctx.fillStyle = "#38bdf8"
          ctx.font = "600 14px ui-monospace, SFMono-Regular, Menlo, monospace"
          ctx.fillText(`#${String(i).padStart(2, "0")}`, winX + 34, y + 24)
          ctx.fillStyle = "#e2e8f0"
          ctx.font = "500 14px -apple-system, BlinkMacSystemFont, sans-serif"
          ctx.fillText(`Remote workspace item ${i} — scroll wheel over stream to move viewport`, winX + 86, y + 24)
        }
        ctx.restore()

        // Scrollbar track & thumb
        const trackX = winX + winW - 14
        const trackY = winY + 48
        const trackH = winH - 52
        ctx.fillStyle = "#0f172a"
        ctx.fillRect(trackX, trackY, 8, trackH)
        const maxScroll = 800
        const thumbH = 96
        const thumbY = trackY + Math.max(0, Math.min(1, state.scrollY / maxScroll)) * (trackH - thumbH)
        ctx.fillStyle = "#60a5fa"
        ctx.fillRect(trackX, thumbY, 8, thumbH)
      }

      draw()
      const timer = setInterval(draw, 16)
      const stream = canvas.captureStream(60)
      for (const track of stream.getTracks()) {
        peer.addTrack(track, stream)
      }

      peer.ondatachannel = ({ channel }) => {
        channel.onopen = () => {
          channel.send(JSON.stringify({ type: "ready" }))
        }
        channel.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as { type?: string; requestId?: number; control?: boolean; deltaX?: number; deltaY?: number }
            if (msg.type === "configure") {
              channel.send(JSON.stringify({ type: "configured", requestId: msg.requestId, control: Boolean(msg.control) }))
            } else if (msg.type === "wheel") {
              const dx = Number(msg.deltaX ?? 0)
              const dy = Number(msg.deltaY ?? 0)
              state.lastDeltaX = dx
              state.lastDeltaY = dy
              state.wheelEvents += 1
              state.scrollY = Math.max(0, Math.min(800, state.scrollY + dy))
              draw()
            }
          } catch {
            // ignore
          }
        }
      }

      peer.onicecandidate = ({ candidate }) => {
        if (!candidate) return
        const json = candidate.toJSON()
        emitCentral({
          type: "peerEvent",
          peerId,
          event: {
            kind: "iceCandidate",
            candidate: {
              candidate: json.candidate ?? "",
              ...(json.sdpMid != null ? { sdpMid: json.sdpMid } : {}),
              ...(json.sdpMLineIndex != null ? { sdpMlineIndex: json.sdpMLineIndex } : {}),
              ...(json.usernameFragment != null ? { usernameFragment: json.usernameFragment } : {}),
            },
          },
        })
      }

      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "closed" || peer.connectionState === "failed") {
          clearInterval(timer)
        }
      }

      ;(central as unknown as { __peers?: Map<string, { peer: RTCPeerConnection; timer: ReturnType<typeof setInterval> }> }).__peers ??= new Map()
      ;(central as unknown as { __peers: Map<string, { peer: RTCPeerConnection; timer: ReturnType<typeof setInterval> }> }).__peers.set(peerId, { peer, timer })

      await peer.setRemoteDescription({ type: "offer", sdp })
      const answer = await peer.createAnswer()
      await peer.setLocalDescription(answer)
      return { sdp: answer.sdp ?? "" }
    },
    startPeer: async () => {},
    candidatePeer: async (peerId, candidate) => {
      const entry = (central as unknown as { __peers?: Map<string, { peer: RTCPeerConnection }> }).__peers?.get(peerId)
      if (!entry) return
      await entry.peer.addIceCandidate({
        candidate: candidate.candidate,
        ...(candidate.sdpMid != null ? { sdpMid: candidate.sdpMid } : {}),
        ...(candidate.sdpMlineIndex != null ? { sdpMLineIndex: candidate.sdpMlineIndex } : {}),
        ...(candidate.usernameFragment != null ? { usernameFragment: candidate.usernameFragment } : {}),
      })
    },
    closePeer: async (peerId) => {
      const peers = (central as unknown as { __peers?: Map<string, { peer: RTCPeerConnection; timer: ReturnType<typeof setInterval> }> }).__peers
      const entry = peers?.get(peerId)
      if (entry) {
        clearInterval(entry.timer)
        entry.peer.close()
        peers?.delete(peerId)
      }
    },
    onEvent(listener) {
      centralListeners.add(listener)
      return () => { centralListeners.delete(listener) }
    },
  }

  return {
    platform: base?.platform ?? "darwin",
    ...(base?.mobile !== undefined ? { mobile: base.mobile } : {}),
    ...(offlineLocalMachine ? { target: { id: DEV_SHOWCASE_LOCAL_MACHINE_ID, teamId: DEV_SHOWCASE_TEAM_ID, local: false } } : {}),
    locale: base?.locale ?? DEFAULT_LOCALE,
    googleTag: { send: async () => {} },
    central,
    localChannels: channels,
    muxChannels: channels,
    ...((base?.platform ?? "darwin") === "darwin" || base?.platform === "win32" ? { speech: base?.speech ?? speech } : {}),
    ...(base?.outlineAudio ? { outlineAudio: base.outlineAudio } : {}),
    onboarding: {
      get: async () => ({ step: "complete", permissionSteps: [] }),
      permissions: async () => ({}),
      requestPermission: async () => ({}),
      openLocalNetworkSettings: async () => {},
      advancePermission: async () => ({ step: "complete", permissionSteps: [] }),
      complete: async () => ({ step: "complete", permissionSteps: [] }),
    },
    appearance: base?.appearance ?? {
      get: async () => ({ ...DEFAULT_APPEARANCE_SETTINGS, theme: "dark" }),
      set: async settings => settings,
      onChanged: () => () => {},
    },
    applications: base?.applications ?? {
      scan: async () => [
        { id: "vscode", name: "VS Code" },
        { id: "cursor", name: "Cursor" },
        { id: "zed", name: "Zed" },
        { id: "ghostty", name: "Ghostty" },
      ],
      openWorkspace: async () => {},
    },
    updates: base?.updates ?? {
      get: async () => ({ status: "idle", currentVersion: "0.13.0" }),
      check: async () => ({ status: "idle", currentVersion: "0.13.0" }),
      install: async () => {},
      onChanged: () => () => {},
    },
    settings: base?.settings ?? {
      get: async () => ({ enabled: true, status: "running" }),
      setLocalAgentEnabled: async enabled => ({ enabled, status: enabled ? "running" : "stopped" }),
      getLaunchAtStartup: async () => ({ available: true, enabled: false }),
      setLaunchAtStartup: async enabled => ({ available: true, enabled }),
      getKeepAwake: async () => ({ enabled: false }),
      setKeepAwake: async enabled => ({ enabled }),
      getAutoDownloadUpdates: async () => ({ enabled: true }),
      setAutoDownloadUpdates: async enabled => ({ enabled }),
      getWorktreeRoot: async () => ({ root: "/workspace/deskfleet/.worktrees", defaultRoot: "/workspace/deskfleet/.worktrees" }),
      setWorktreeRoot: async root => ({ root: root ?? "/workspace/deskfleet/.worktrees", defaultRoot: "/workspace/deskfleet/.worktrees" }),
      chooseWorktreeRoot: async () => "/workspace/deskfleet/.worktrees",
      getNotifications: async () => ({ enabled: true, taskCompleted: true, taskNeedsInput: true }),
      setNotifications: async settings => settings,
      getRemoteAgentSettings: async () => ({ allowRead: true, allowOperate: true, allowSessions: true }),
      setRemoteAgentSettings: async settings => settings,
      onChanged: () => () => {},
    },
    catalog: {
      list: async () => structuredClone(catalogs[DEV_SHOWCASE_LOCAL_MACHINE_ID]!),
      createWorkspace: async (name, directories) => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "workspaceCreate", { name, directories }),
      updateWorkspace: async (workspaceId, name, directories) => ({ id: workspaceId, name, worktrees: [{ id: `wt-${workspaceId}`, workspaceId, directories }] }),
      deleteWorkspace: async () => {},
      onChanged: () => () => {},
    },
    filesystem: {
      listDirectories: path => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "directoryList", { path }),
    },
    files: base?.files ?? (() => {
      type ShowcaseEntry = { name: string; path: string; kind: "file" | "directory"; size: number; modifiedAt: number }
      const localDirs = new Map<string, ShowcaseEntry[]>([
        ["/Users/ada/Projects/deskfleet", [
          { name: "README.md", path: "/Users/ada/Projects/deskfleet/README.md", kind: "file", size: 4096, modifiedAt: Date.now() },
          { name: "ScreenRecording_11-11.mp4", path: "/Users/ada/Projects/deskfleet/ScreenRecording_11-11.mp4", kind: "file", size: 69_206_016, modifiedAt: Date.now() },
        ]],
      ])
      const remoteDirs = new Map<string, ShowcaseEntry[]>([
        ["/srv/runner", [
          { name: "logs", path: "/srv/runner/logs", kind: "directory", size: 0, modifiedAt: Date.now() },
        ]],
        ["/srv/runner/logs", []],
      ])
      const droppedSizes = new Map<string, { size: number; kind: "file" | "directory" }>()
      const transferQueue: import("@deskfleet-repo/packages/client/src/files.ts").FileTransfer[] = []
      const transferListeners = new Set<(transfers: import("@deskfleet-repo/packages/client/src/files.ts").FileTransfer[]) => void>()
      const emitTransfers = () => {
        const snapshot = structuredClone(transferQueue)
        for (const listener of transferListeners) listener(snapshot)
      }
      const enqueueShowcaseTransfer = async (request: import("@deskfleet-repo/packages/client/src/files.ts").FileTransferRequest) => {
        const name = request.source.path.split(/[\\/]/u).filter(Boolean).at(-1) ?? request.source.path
        const dropped = droppedSizes.get(request.source.path)
        const kind = request.kind ?? dropped?.kind ?? "file"
        const totalBytes = dropped?.size ?? 16_384
        const id = `transfer-showcase-${transferQueue.length + 1}`
        const task: import("@deskfleet-repo/packages/client/src/files.ts").FileTransfer = {
          id,
          name,
          kind,
          source: structuredClone(request.source),
          destination: structuredClone(request.destination),
          state: "transferring",
          transferredBytes: Math.round(totalBytes * 0.45),
          totalBytes,
          bytesPerSecond: Math.max(4096, Math.round(totalBytes * 2)),
        }
        transferQueue.push(task)
        emitTransfers()
        setTimeout(() => {
          if (task.state !== "transferring") return
          task.transferredBytes = totalBytes
          task.bytesPerSecond = 0
          task.state = "completed"
          const dirs = request.destination.target.kind === "local" ? localDirs : remoteDirs
          const destDir = request.destination.path.replace(/\/+$/u, "") || "/"
          const targetEntries = dirs.get(destDir) ?? []
          dirs.set(destDir, targetEntries)
          const itemPath = `${destDir}/${name}`
          if (!targetEntries.some(entry => entry.name === name)) {
            targetEntries.push({
              name,
              path: itemPath,
              kind,
              size: kind === "file" ? totalBytes : 0,
              modifiedAt: Date.now(),
            })
            targetEntries.sort((a, b) => Number(b.kind === "directory") - Number(a.kind === "directory") || a.name.localeCompare(b.name))
          }
          if (kind === "directory" && !dirs.has(itemPath)) dirs.set(itemPath, [])
          emitTransfers()
        }, 280)
        return id
      }
      const pathForFile = (file: File) => {
        const path = `/Users/ada/Drops/${file.name}`
        droppedSizes.set(path, { size: file.size || 4096, kind: file.type === "" && file.size === 0 ? "directory" : "file" })
        return path
      }
      const parentOf = (p: string) => {
        const idx = p.lastIndexOf("/")
        return idx <= 0 ? (p === "/" ? null : "/") : p.slice(0, idx)
      }
      return {
        list: async (target: import("@deskfleet-repo/packages/client/src/files.ts").FileTarget, path?: string) => {
          if (target.kind === "local") {
            const resolved = path ?? "/Users/ada/Projects/deskfleet"
            return {
              path: resolved,
              parentPath: parentOf(resolved),
              homePath: "/Users/ada/Projects/deskfleet",
              roots: [{ name: "/", path: "/" }],
              entries: structuredClone(localDirs.get(resolved) ?? []),
              grantId: "showcase-local-grant",
            }
          }
          const resolved = path ?? "/srv/runner"
          return {
            path: resolved,
            parentPath: parentOf(resolved),
            homePath: "/srv/runner",
            roots: [{ name: "/", path: "/" }],
            entries: structuredClone(remoteDirs.get(resolved) ?? []),
          }
        },
        chooseLocalDirectory: async () => null,
        pathForFile,
        enqueue: enqueueShowcaseTransfer,
        enqueueDropped: async (dataTransfer: import("@deskfleet-repo/packages/client/src/files.ts").DroppedFileTransfer, destination: import("@deskfleet-repo/packages/client/src/files.ts").FileLocation) => {
          const ids: string[] = []
          for (const file of Array.from(dataTransfer.files)) {
            const path = pathForFile(file as File)
            ids.push(await enqueueShowcaseTransfer({ source: { target: { kind: "local" }, path }, destination }))
          }
          return ids
        },
        transfers: async () => structuredClone(transferQueue),
        cancel: async (id: string) => {
          const task = transferQueue.find(item => item.id === id)
          if (task && task.state !== "completed") { task.state = "cancelled"; task.bytesPerSecond = 0; emitTransfers() }
        },
        retry: async (id: string) => {
          const task = transferQueue.find(item => item.id === id)
          if (task) { task.state = "completed"; task.transferredBytes = task.totalBytes ?? 0; emitTransfers() }
        },
        onChanged: (listener: (transfers: import("@deskfleet-repo/packages/client/src/files.ts").FileTransfer[]) => void) => {
          transferListeners.add(listener)
          return () => { transferListeners.delete(listener) }
        },
        resolveResource: async request => {
        const resolved = resolveShowcaseVirtualFile(request.uri, request.basePath)
        if (resolved) {
          const data = new TextEncoder().encode(resolved.content)
          return {
            path: resolved.path,
            name: resolved.name,
            kind: "file" as const,
            size: data.byteLength,
            modifiedAt: Date.now(),
          }
        }
        return {
          path: "/workspace/deskfleet/ScreenRecording_11-11.mp4",
          name: "ScreenRecording_11-11.mp4",
          kind: "file" as const,
          size: 69_206_016,
          modifiedAt: Date.now(),
        }
      },
      readResource: async request => {
        const resolved = resolveShowcaseVirtualFile(request.uri, request.basePath)
        if (resolved) {
          return {
            name: resolved.name,
            mimeType: resolved.mimeType,
            data: new TextEncoder().encode(resolved.content),
          }
        }
        throw new Error(`Showcase resource not found: ${request.uri}`)
      },
      saveResource: async () => null,
      abortAttachmentUpload: async () => {},
      uploadAttachment: async (
        request: { sessionId?: string; draftId?: string; name: string; data: Uint8Array },
        secondArg?: string | { onProgress?: (progress: { transferredBytes: number; totalBytes: number }) => void; signal?: AbortSignal },
        thirdArg?: (progress: { transferredBytes: number; totalBytes: number }) => void,
      ) => {
        const options = typeof secondArg === "string" ? { onProgress: thirdArg } : secondArg
        const totalBytes = request.data.byteLength || 69_206_016
        const steps = [0, 0.18, 0.42, 0.68, 0.88, 1]
        for (const ratio of steps) {
          if (options?.signal?.aborted) {
            throw new DOMException("Attachment upload cancelled", "AbortError")
          }
          options?.onProgress?.({
            transferredBytes: Math.round(totalBytes * ratio),
            totalBytes,
          })
          if (ratio < 1) {
            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(resolve, 380)
              options?.signal?.addEventListener("abort", () => {
                clearTimeout(timer)
                reject(new DOMException("Attachment upload cancelled", "AbortError"))
              }, { once: true })
            })
          }
        }
        const scope = request.sessionId ?? `.drafts/${request.draftId ?? "draft"}`
        const path = `/workspace/deskfleet/session-attachments/${scope}/${request.name}`
        return {
          path,
          uri: `file://${path}`,
          name: request.name,
          size: request.data.byteLength,
        }
      },
      }
    })() as DeskfleetDesktopApi["files"],
    ports: base?.ports ?? ports,
    system: {
      status: () => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "systemStatus", {}),
    },
    providers: {
      display: async () => ({
        revision: providerState.revision,
        providers: providerState.providers.map(({ id, name, icon, template }) => ({ id, name, icon, template })),
      }),
      list: () => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "providerList", {}),
      create: provider => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "providerCreate", { provider }),
      update: (providerId, changes) => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "providerUpdate", { providerId, changes }),
      remove: providerId => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "providerRemove", { providerId }),
      test: provider => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "providerTest", { provider }),
      probe: provider => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "providerProbe", { provider }),
      install: async () => ({ id: "term-install", title: "Install provider", cwd: "/workspace/deskfleet", cols: 80, rows: 24, status: "running", createdAt: new Date().toISOString() }),
      login: async () => ({ id: "term-login", title: "Provider login", cwd: "/workspace/deskfleet", cols: 80, rows: 24, status: "running", createdAt: new Date().toISOString() }),
      onChanged: () => () => {},
    },
    agent: {
      offer: async () => ({ sdp: "" }),
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
    terminal: {
      list: () => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "terminalList", {}),
      dial: options => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "terminalDial", options),
      hangup: terminalId => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "terminalHangup", { terminalId }),
      onSessionEvent: () => () => {},
      offer: async () => ({ sdp: "" }),
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
    desktop: {
      target: async () => ({ id: DEV_SHOWCASE_LOCAL_MACHINE_ID, name: "Studio MacBook Pro", online: !offlineLocalMachine, desktop: true, platform: "darwin" }),
      capabilities: () => handleRpc(DEV_SHOWCASE_LOCAL_MACHINE_ID, "capabilities", {}),
      offer: async () => ({ sdp: "" }),
      start: async () => {},
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
  }
}
