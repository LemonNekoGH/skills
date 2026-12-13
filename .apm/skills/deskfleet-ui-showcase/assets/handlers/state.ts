import type * as acp from "@agentclientprotocol/sdk/unstable"
import type { CentralEvent, Machine, Team } from "@deskfleet-repo/packages/client/src/central.ts"
import type { LocalChannelEvent, LocalChannelOpen } from "@deskfleet-repo/packages/client/src/local-channels.ts"
import type { AgentConfiguration } from "@deskfleet-repo/packages/protocol/src/agent-configuration.ts"
import { AGENT_CHUNK_BYTES, type AgentEvent, type AgentSnapshot } from "@deskfleet-repo/packages/protocol/src/agent.ts"
import type { CatalogSnapshot } from "@deskfleet-repo/packages/protocol/src/catalog.ts"
import type { McpServerConfig } from "@deskfleet-repo/packages/protocol/src/mcp-servers.ts"
import type { ProviderSnapshot } from "@deskfleet-repo/packages/protocol/src/provider.ts"
import type { ScheduledTask } from "@deskfleet-repo/packages/protocol/src/schedule.ts"
import { emptySessionDefaultsSnapshot, type SessionDefaultsSnapshot } from "@deskfleet-repo/packages/protocol/src/session-defaults.ts"
import type { SuperSnapshot } from "@deskfleet-repo/packages/protocol/src/super-agent.ts"
import {
  SHOWCASE_ARCHIVED_SESSION_ID,
  SHOWCASE_ERROR_SESSION_ID,
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_LONG_OUTLINE_SESSION_ID,
  SHOWCASE_MACHINE_SESSION_ID,
  SHOWCASE_REMOTE_MACHINE_ID,
  SHOWCASE_REMOTE_SESSION_ID,
  SHOWCASE_SESSION_ID,
} from "../fixtures/constants.ts"
import {
  createShowcaseConfiguration,
  SHOWCASE_CATALOGS,
  SHOWCASE_CONFIG_OPTIONS,
  SHOWCASE_MACHINES,
  SHOWCASE_PROVIDER_SNAPSHOT,
  SHOWCASE_TEAMS,
} from "../fixtures/fleet.ts"
import { createInitialShowcaseSchedules } from "../fixtures/schedules.ts"
import {
  createShowcaseArchivedEvents,
  createShowcaseArchivedSnapshot,
  createShowcaseErrorEvents,
  createShowcaseErrorSnapshot,
  createShowcaseEvents,
  createShowcaseLongOutlineEvents,
  createShowcaseLongOutlineSnapshot,
  createShowcaseMachineEvents,
  createShowcaseMachineSnapshot,
  createShowcaseRemoteEvents,
  createShowcaseRemoteSnapshot,
  createShowcaseSnapshot,
} from "../fixtures/sessions.ts"
import {
  createInitialShowcaseTerminals,
  createInitialShowcaseTerminalTranscripts,
  type ShowcaseTerminalRecord,
} from "../fixtures/terminals.ts"

export interface SessionRecordState {
  machineId: string
  snapshot: AgentSnapshot
  events: AgentEvent[]
  configuration: AgentConfiguration
  configOptions: acp.SessionConfigOption[]
}

export interface ShowcaseStateOptions {
  emptyCatalog: boolean
  offlineLocalMachine: boolean
}

export interface ShowcaseState {
  readonly offlineLocalMachine: boolean
  teams: Team[]
  machines: Machine[]
  catalogs: Record<string, CatalogSnapshot>
  providerState: ProviderSnapshot
  mcpServers: McpServerConfig[]
  sessions: Map<string, SessionRecordState>
  stoppedSessions: Set<string>
  sessionDefaults: SessionDefaultsSnapshot
  superAgentRooms: Map<string, SuperSnapshot>
  schedules: Record<string, ScheduledTask[]>
  terminalsByMachine: Record<string, ShowcaseTerminalRecord[]>
  terminalTranscripts: Map<string, string>
  openChannels: Map<string, LocalChannelOpen & { buffer: string }>
  centralListeners: Set<(event: CentralEvent) => void>
  channelListeners: Set<(event: LocalChannelEvent) => void>
  emitCentral(event: CentralEvent): void
  emitChannelMessage(connectionId: string, payload: unknown): void
  broadcastAgentNotification(machineId: string, method: string, params: unknown): void
  appendSessionEvent(state: SessionRecordState, draft: Omit<AgentEvent, "seq">): AgentEvent
  fallbackSnapshot(): AgentSnapshot
  terminalsForMachine(machineId: string): ShowcaseTerminalRecord[]
  findTerminal(termId: string, machineId: string): ShowcaseTerminalRecord
}

function createInitialSessions(): Map<string, SessionRecordState> {
  const showcaseSnapshot = createShowcaseSnapshot()
  const longOutlineSnapshot = createShowcaseLongOutlineSnapshot()
  const machineSnapshot = createShowcaseMachineSnapshot()
  const errorSnapshot = createShowcaseErrorSnapshot()
  const archivedSnapshot = createShowcaseArchivedSnapshot()
  const remoteSnapshot = createShowcaseRemoteSnapshot()

  return new Map<string, SessionRecordState>([
    [SHOWCASE_SESSION_ID, {
      machineId: SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: showcaseSnapshot,
      events: createShowcaseEvents(showcaseSnapshot),
      configuration: createShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(SHOWCASE_CONFIG_OPTIONS),
    }],
    [SHOWCASE_LONG_OUTLINE_SESSION_ID, {
      machineId: SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: longOutlineSnapshot,
      events: createShowcaseLongOutlineEvents(longOutlineSnapshot),
      configuration: createShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(SHOWCASE_CONFIG_OPTIONS),
    }],
    [SHOWCASE_MACHINE_SESSION_ID, {
      machineId: SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: machineSnapshot,
      events: createShowcaseMachineEvents(machineSnapshot),
      configuration: createShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(SHOWCASE_CONFIG_OPTIONS),
    }],
    [SHOWCASE_ERROR_SESSION_ID, {
      machineId: SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: errorSnapshot,
      events: createShowcaseErrorEvents(errorSnapshot),
      configuration: createShowcaseConfiguration("codex"),
      configOptions: structuredClone(SHOWCASE_CONFIG_OPTIONS),
    }],
    [SHOWCASE_ARCHIVED_SESSION_ID, {
      machineId: SHOWCASE_LOCAL_MACHINE_ID,
      snapshot: archivedSnapshot,
      events: createShowcaseArchivedEvents(archivedSnapshot),
      configuration: createShowcaseConfiguration("claude-code"),
      configOptions: structuredClone(SHOWCASE_CONFIG_OPTIONS),
    }],
    [SHOWCASE_REMOTE_SESSION_ID, {
      machineId: SHOWCASE_REMOTE_MACHINE_ID,
      snapshot: remoteSnapshot,
      events: createShowcaseRemoteEvents(remoteSnapshot),
      configuration: createShowcaseConfiguration("codex"),
      configOptions: structuredClone(SHOWCASE_CONFIG_OPTIONS),
    }],
  ])
}

export function createShowcaseState(options: ShowcaseStateOptions): ShowcaseState {
  const teams = structuredClone(SHOWCASE_TEAMS)
  const machines = structuredClone(SHOWCASE_MACHINES).map(machine =>
    options.offlineLocalMachine && machine.id === SHOWCASE_LOCAL_MACHINE_ID
      ? { ...machine, online: false }
      : machine,
  )
  const catalogs: Record<string, CatalogSnapshot> = structuredClone(SHOWCASE_CATALOGS)
  if (options.emptyCatalog) {
    for (const catalog of Object.values(catalogs)) {
      catalog.sessionIds = []
      catalog.sessions = []
      catalog.githubBranches = []
      for (const workspace of catalog.workspaces) {
        workspace.worktrees = workspace.worktrees.filter(worktree => !worktree.sessionId)
      }
    }
  }

  const providerState: ProviderSnapshot = structuredClone(SHOWCASE_PROVIDER_SNAPSHOT)
  const mcpServers: McpServerConfig[] = [
    { id: "auv", name: "auv", enabled: true, builtIn: true, transport: "stdio", command: "auv", args: ["mcp"], env: {} },
    { id: "github", name: "GitHub MCP", enabled: true, transport: "http", url: "https://api.githubcopilot.com/mcp/", headers: {} },
    { id: "sqlite", name: "SQLite Inspector", enabled: false, transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-sqlite"], env: {} },
  ]
  const sessions = options.emptyCatalog ? new Map<string, SessionRecordState>() : createInitialSessions()
  const stoppedSessions = new Set<string>()
  const sessionDefaults: SessionDefaultsSnapshot = emptySessionDefaultsSnapshot()
  const superAgentRooms = new Map<string, SuperSnapshot>()
  const schedules = createInitialShowcaseSchedules()
  const terminalsByMachine = createInitialShowcaseTerminals()
  const terminalTranscripts = createInitialShowcaseTerminalTranscripts()
  const openChannels = new Map<string, LocalChannelOpen & { buffer: string }>()
  const centralListeners = new Set<(event: CentralEvent) => void>()
  const channelListeners = new Set<(event: LocalChannelEvent) => void>()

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

  const appendSessionEvent = (state: SessionRecordState, draft: Omit<AgentEvent, "seq">): AgentEvent => {
    const nextSeq = (BigInt(state.snapshot.session.lastEventSeq || "0") + 1n).toString()
    const event: AgentEvent = { ...draft, seq: nextSeq }
    state.snapshot.session.lastEventSeq = nextSeq
    state.snapshot.session.updatedAt = draft.createdAt
    state.events.push(event)
    broadcastAgentNotification(state.machineId, "_deskfleet/session/event", event)
    return event
  }

  const terminalsForMachine = (machineId: string): ShowcaseTerminalRecord[] => {
    terminalsByMachine[machineId] ??= []
    return terminalsByMachine[machineId]!
  }

  const findTerminal = (termId: string, machineId: string): ShowcaseTerminalRecord => {
    const localList = terminalsForMachine(machineId)
    const direct = localList.find(item => item.id === termId)
    if (direct) return direct
    for (const list of Object.values(terminalsByMachine)) {
      const match = list.find(item => item.id === termId)
      if (match) return match
    }
    return localList[0] ?? terminalsByMachine[SHOWCASE_LOCAL_MACHINE_ID]![0]!
  }

  return {
    offlineLocalMachine: options.offlineLocalMachine,
    teams,
    machines,
    catalogs,
    providerState,
    mcpServers,
    sessions,
    stoppedSessions,
    sessionDefaults,
    superAgentRooms,
    schedules,
    terminalsByMachine,
    terminalTranscripts,
    openChannels,
    centralListeners,
    channelListeners,
    emitCentral,
    emitChannelMessage,
    broadcastAgentNotification,
    appendSessionEvent,
    fallbackSnapshot: () => sessions.get(SHOWCASE_SESSION_ID)?.snapshot ?? createShowcaseSnapshot(),
    terminalsForMachine,
    findTerminal,
  }
}
