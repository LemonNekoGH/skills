import type { PlanCatalogEntry } from "@deskfleet-repo/packages/client/src/billing.ts"
import type {
  AccountState,
  CentralApi,
  CentralEvent,
  LocalMachineStatus,
  Machine,
  SiteSettings,
  Team,
  TeamMember,
} from "@deskfleet-repo/packages/client/src/central.ts"
import type { ScheduleSnapshot } from "@deskfleet-repo/packages/client/src/search.ts"
import type {
  DroppedFileTransfer,
  FileEntry,
  FileListing,
  FileLocation,
  FilesApi,
  FileTarget,
  FileTransfer,
  FileTransferRequest,
} from "@deskfleet-repo/packages/client/src/files.ts"
import type { LocalChannelEvent, LocalChannelsApi } from "@deskfleet-repo/packages/client/src/local-channels.ts"
import type { ProviderDisplaySnapshot } from "@deskfleet-repo/packages/client/src/providers.ts"
import type { SuperAgentSession } from "@deskfleet-repo/packages/client/src/super-agent.ts"
import type { AgentEvent, AgentSnapshot } from "@deskfleet-repo/packages/protocol/src/agent.ts"
import type { CatalogSnapshot } from "@deskfleet-repo/packages/protocol/src/catalog.ts"
import type { HostSettingsPatch, HostSettingsSnapshot } from "@deskfleet-repo/packages/protocol/src/host-settings.ts"
import { createShowcaseRemoteDesktopPeers } from "./handlers/remote-desktop.ts"

export interface ShowcaseBootstrapInfo {
  teamId: string
  localMachineId: string
  remoteMachineId: string
  offlineMachineId: string
  workspaceId: string
  secondaryWorkspaceId: string
  primaryRepoDir: string
  scheduleId: string
  sessions: {
    primary: string
    machine: string
    elicitation: string
    archived: string
    longOutline: string
    error: string
  }
  defaultDisclosures: Record<string, boolean>
}

interface BridgeRpcEnvelope<T> {
  ok: boolean
  result?: T
  error?: string
}

type ShowcaseSsePayload =
  | { kind: "ready"; clientId: string }
  | { kind: "central"; event: CentralEvent }
  | {
    kind: "channel"
    event:
      | { connectionId: string; kind: "message"; isString: boolean; data: string }
      | { connectionId: string; kind: "closed"; error?: string }
  }

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize)
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

const SHOWCASE_PLAN_CATALOG: PlanCatalogEntry[] = [
  {
    plan: "free",
    maxActiveSessions: 5,
    maxTurnsPerSession: 50,
    maxMembers: 3,
    turnBytes: 5_368_709_120,
    superAgentTokens: 50_000,
    teamTurnServers: false,
  },
  {
    plan: "go",
    maxActiveSessions: 20,
    maxTurnsPerSession: null,
    maxMembers: 10,
    turnBytes: 26_843_545_600,
    superAgentTokens: 500_000,
    teamTurnServers: true,
  },
  {
    plan: "pro",
    maxActiveSessions: 50,
    maxTurnsPerSession: null,
    maxMembers: 25,
    turnBytes: 107_374_182_400,
    superAgentTokens: 2_000_000,
    teamTurnServers: true,
  },
  {
    plan: "enterprise",
    maxActiveSessions: null,
    maxTurnsPerSession: null,
    maxMembers: null,
    turnBytes: null,
    superAgentTokens: null,
    teamTurnServers: true,
  },
]

const SHOWCASE_ACCOUNT: AccountState = {
  user: { id: "user-ada", name: "Ada Lovelace", email: "ada@deskfleet.dev" },
  serverUrl: "https://showcase.deskfleet.local",
  siteAdmin: false,
}

const SHOWCASE_SITE: SiteSettings = {
  siteName: "DeskFleet Showcase",
  announcement: "",
  allowTeamCreation: true,
  termsOfServiceUrl: "",
  privacyTermsUrl: "",
  telemetryEnabled: false,
}

const SHOWCASE_MEMBERS: TeamMember[] = [
  { userId: "user-ada", name: "Ada Lovelace", email: "ada@deskfleet.dev", role: "owner" },
  { userId: "user-linus", name: "Linus Torvalds", email: "linus@deskfleet.dev", role: "admin" },
  { userId: "user-grace", name: "Grace Hopper", email: "grace@deskfleet.dev", role: "member" },
]

export interface ShowcaseDaemonBridge {
  bootstrap: ShowcaseBootstrapInfo
  call<T>(action: string, params?: Record<string, unknown>): Promise<T>
  rpc<T>(method: string, params?: unknown): Promise<T>
  channels: LocalChannelsApi
  central: CentralApi
  files: FilesApi
  getHostSettings(): Promise<HostSettingsSnapshot>
  patchHostSettings(patch: HostSettingsPatch): Promise<HostSettingsSnapshot>
  onCatalogChanged(listener: () => void): () => void
}

export async function fetchShowcaseBootstrap(): Promise<ShowcaseBootstrapInfo> {
  const response = await fetch("/__showcase/bootstrap", { cache: "no-store" })
  if (!response.ok) {
    throw new Error(`Failed to fetch showcase bootstrap info (${response.status})`)
  }
  return await response.json() as ShowcaseBootstrapInfo
}

export async function connectShowcaseDaemonBridge(options: {
  bootstrap?: ShowcaseBootstrapInfo
  emptyCatalog?: boolean
  offlineLocalMachine?: boolean
} = {}): Promise<ShowcaseDaemonBridge> {
  const bootstrap = options.bootstrap ?? await fetchShowcaseBootstrap()
  const emptyCatalog = Boolean(options.emptyCatalog)
  const offlineLocalMachine = Boolean(options.offlineLocalMachine)
  const clientId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `showcase-${Date.now()}-${Math.random().toString(16).slice(2)}`

  const centralListeners = new Set<(event: CentralEvent) => void>()
  const channelListeners = new Set<(event: LocalChannelEvent) => void>()
  const catalogListeners = new Set<() => void>()

  const emitCentral = (event: CentralEvent) => {
    for (const listener of centralListeners) listener(event)
    if (event.type === "catalogChanged") {
      for (const listener of catalogListeners) listener()
    }
  }

  const eventSource = new EventSource(`/__showcase/events?clientId=${encodeURIComponent(clientId)}`)
  if (typeof window !== "undefined") {
    const cleanupSse = () => {
      eventSource.close()
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon(`/__showcase/disconnect?clientId=${encodeURIComponent(clientId)}`)
      }
    }
    window.addEventListener("pagehide", cleanupSse, { once: true })
    window.addEventListener("beforeunload", cleanupSse, { once: true })
  }
  await new Promise<void>((resolveReady) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      resolveReady()
    }
    const timer = setTimeout(finish, 3_000)
    eventSource.onmessage = messageEvent => {
      try {
        const payload = JSON.parse(messageEvent.data) as ShowcaseSsePayload
        if (payload.kind === "ready") {
          clearTimeout(timer)
          finish()
          return
        }
        if (payload.kind === "central") {
          emitCentral(payload.event)
          return
        }
        if (payload.kind === "channel") {
          const ev = payload.event
          const localEvent: LocalChannelEvent = ev.kind === "closed"
            ? { connectionId: ev.connectionId, kind: "closed", ...(ev.error ? { error: ev.error } : {}) }
            : {
                connectionId: ev.connectionId,
                kind: "message",
                data: ev.isString ? ev.data : base64ToBytes(ev.data),
              }
          for (const listener of channelListeners) listener(localEvent)
        }
      } catch {
        // Ignore malformed SSE keep-alive frames.
      }
    }
    eventSource.onerror = () => {
      clearTimeout(timer)
      finish()
    }
  })

  async function call<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
    const response = await fetch("/__showcase/rpc", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId, action, params }),
    })
    if (!response.ok) {
      throw new Error(`Showcase bridge HTTP ${response.status} for ${action}`)
    }
    const envelope = await response.json() as BridgeRpcEnvelope<T>
    if (!envelope.ok) {
      throw new Error(envelope.error || `Showcase bridge error for ${action}`)
    }
    return envelope.result as T
  }

  const rpc = <T>(method: string, params: unknown = {}): Promise<T> =>
    call<T>("rpc", { method, params })

  const channels: LocalChannelsApi = {
    open: async channelOptions => {
      await call("channel.open", {
        connectionId: channelOptions.connectionId,
        purpose: channelOptions.purpose,
      })
    },
    send: async (connectionId, data) => {
      const isString = typeof data === "string"
      await call("channel.send", {
        connectionId,
        isString,
        data: isString ? data : bytesToBase64(data),
      })
    },
    close: async connectionId => {
      await call("channel.close", { connectionId })
    },
    onEvent: listener => {
      channelListeners.add(listener)
      return () => { channelListeners.delete(listener) }
    },
  }

  // Thin account/team shell for cloud-only CentralApi surfaces not owned by apps/daemon.
  const teams: Team[] = [
    { id: bootstrap.teamId, name: "DeskFleet Core", role: "owner" },
    { id: "team-design", name: "Design Systems", role: "admin" },
  ]
  const machines: Machine[] = [
    {
      id: bootstrap.localMachineId,
      teamId: bootstrap.teamId,
      name: "Studio MacBook Pro",
      originId: "origin-showcase-studio",
      localMachineId: "1",
      online: !offlineLocalMachine,
      lastSeenAt: new Date().toISOString(),
      capabilities: { desktop: true, terminal: true, agent: true, files: true, platform: "darwin" },
    },
    {
      id: bootstrap.remoteMachineId,
      teamId: bootstrap.teamId,
      name: "Build Runner (us-east)",
      originId: "origin-showcase-runner",
      localMachineId: "2",
      online: true,
      lastSeenAt: new Date().toISOString(),
      capabilities: { desktop: true, terminal: true, agent: true, files: true, platform: "linux" },
    },
    {
      id: bootstrap.offlineMachineId,
      teamId: bootstrap.teamId,
      name: "Lab Linux Box",
      originId: "origin-showcase-lab",
      localMachineId: "3",
      online: false,
      lastSeenAt: new Date(Date.now() - 86_400_000).toISOString(),
      capabilities: { desktop: false, terminal: true, agent: true, files: true, platform: "linux" },
    },
  ]
  const localEnrollment: LocalMachineStatus = {
    machineName: "Studio MacBook Pro",
    registrations: [
      {
        configured: true,
        connected: !offlineLocalMachine,
        revoked: false,
        serverUrl: SHOWCASE_ACCOUNT.serverUrl,
        teamId: bootstrap.teamId,
        machineId: bootstrap.localMachineId,
        identity: { originId: "origin-showcase-studio", machineId: "1" },
        machineName: "Studio MacBook Pro",
      },
    ],
  }
  const superAgentSessions: SuperAgentSession[] = [
    { sessionId: "sa-release-plan", title: "Plan sidebar redesign rollout", lastActiveAt: Date.now() - 120_000, engine: "hosted" },
    { sessionId: "sa-triage", title: "Cross-machine build runner triage", lastActiveAt: Date.now() - 3_600_000, engine: "hosted" },
  ]
  const remoteDesktop = createShowcaseRemoteDesktopPeers(emitCentral)

  const central: CentralApi = {
    superAgentAvailability: async () => ({ enabled: true }),
    superAgentConclusions: async () => [],
    superAgentConfig: async () => ({ mode: "hosted", hostedConfigured: true, canConfigure: true, byoa: null }),
    updateSuperAgentConfig: async (_teamId, config) => ({
      mode: config.mode,
      hostedConfigured: true,
      canConfigure: true,
      byoa: null,
    }),
    superAgentSessions: async () => structuredClone(superAgentSessions),
    archiveSuperAgentSession: async (_teamId, sessionId) => {
      const target = superAgentSessions.find(item => item.sessionId === sessionId)
      if (target) target.archived = true
    },
    restoreSuperAgentSession: async (_teamId, sessionId) => {
      const target = superAgentSessions.find(item => item.sessionId === sessionId)
      if (target) target.archived = false
    },
    deleteSuperAgentSession: async (_teamId, sessionId) => {
      const index = superAgentSessions.findIndex(item => item.sessionId === sessionId)
      if (index >= 0) superAgentSessions.splice(index, 1)
    },
    registerSuperAgentMachineSession: async (_teamId, input) => {
      const created: SuperAgentSession = {
        sessionId: input.sessionId || `sa-${Date.now()}`,
        title: input.title ?? "Super Agent",
        lastActiveAt: input.lastActiveAt ?? Date.now(),
        engine: "byoa",
        machineId: input.machineId,
        providerId: input.providerId,
        providerName: input.providerName ?? null,
      }
      superAgentSessions.unshift(created)
      return structuredClone(created)
    },
    superAgentUsage: async () => ({
      start: "2026-04-01T00:00:00.000Z",
      end: "2026-05-01T00:00:00.000Z",
      plan: "pro",
      usedCredits: "120",
      includedCredits: 1000,
      usedTokens: 240_000,
      includedTokens: 2_000_000,
      runtimeConfigured: true,
      admitted: true,
    }),
    createSuperAgentSession: async () => {
      const sessionId = `sa-${Date.now()}`
      superAgentSessions.unshift({ sessionId, title: "New Super Agent conversation", lastActiveAt: Date.now(), engine: "hosted" })
      return { sessionId }
    },
    sendSuperAgentMessage: async (_teamId, sessionId) => ({ sessionId, deliveryId: `del-${Date.now()}` }),
    cancelSuperAgentTurn: async () => {},
    superAgentHistory: async (_teamId, sessionId) => ({
      nextIndex: 2,
      status: "idle",
      messages: [
        {
          id: `${sessionId}-m1`,
          role: "user",
          text: "Summarize the real-daemon showcase architecture.",
          at: "2026-04-12T10:12:00.000Z",
          senderId: "user-ada",
        },
        {
          id: `${sessionId}-m2`,
          role: "assistant",
          text: "Sessions, Git diffs, file previews, PTY terminals, host settings, and schedules are all served by the checkout's real @deskfleet/daemon in an isolated temporary directory.",
          at: "2026-04-12T10:12:18.000Z",
        },
      ],
    }),
    status: async () => structuredClone(SHOWCASE_ACCOUNT),
    login: async () => {},
    logout: async () => {},
    openAccountSettings: async () => {},
    githubSettings: async () => ({
      configured: true,
      manageUrl: "https://github.com/apps/deskfleet",
      authorized: true,
      login: "ada-lovelace",
      actAsYou: true,
    }),
    manageGithub: async () => {},
    authorizeGithubApp: async () => {},
    setGithubActAsYou: async enabled => ({
      configured: true,
      manageUrl: "https://github.com/apps/deskfleet",
      authorized: true,
      login: "ada-lovelace",
      actAsYou: enabled,
    }),
    githubPullRequest: async () => ({
      pullRequest: {
        number: 412,
        title: "feat(components): polish session sticky disclosures and preview toolbar",
        url: "https://github.com/yet-another-ai/deskfleet/pull/412",
        state: "open",
      },
    }),
    githubRepositoryItems: async query => ({
      items: query.kind === "pullRequest"
        ? [{
            kind: "pullRequest",
            state: "open",
            repository: `${query.owner}/${query.repo}`,
            number: 412,
            title: "feat(components): polish session sticky disclosures and preview toolbar",
            url: `https://github.com/${query.owner}/${query.repo}/pull/412`,
            body: "Refines sticky disclosure layering and unified preview controls across desktop and mobile.",
          }]
        : [{
            kind: "issue",
            state: "open",
            repository: `${query.owner}/${query.repo}`,
            number: 398,
            title: "Keep expanded tool call headers pinned while scrolling long transcripts",
            url: `https://github.com/${query.owner}/${query.repo}/issues/398`,
            body: "Ensure nested disclosure headers stay visible under the turn summary bar.",
          }],
      nextCursor: null,
    }),
    billing: async () => ({
      prices: [
        { plan: "go", interval: "month", unitAmount: 2000, currency: "usd" },
        { plan: "pro", interval: "month", unitAmount: 6000, currency: "usd" },
      ],
      plan: "pro",
      limits: structuredClone(SHOWCASE_PLAN_CATALOG[2]!),
      planCatalog: structuredClone(SHOWCASE_PLAN_CATALOG),
      usage: { activeSessionCount: 6, memberCount: SHOWCASE_MEMBERS.length, relayedBytes: "10485760" },
      period: { start: "2026-04-01T00:00:00.000Z", end: "2026-05-01T00:00:00.000Z" },
      nextResetAt: "2026-05-01T00:00:00.000Z",
      enterpriseOverride: false,
      subscription: { plan: "pro", status: "active", paidThrough: "2026-05-01T00:00:00.000Z", cancelAtPeriodEnd: false },
      paymentsAvailable: true,
      canManageBilling: true,
    }),
    checkout: async () => {},
    billingPortal: async () => {},
    site: async () => structuredClone(SHOWCASE_SITE),
    updateTelemetryConsent: async () => {},
    teams: async () => structuredClone(teams),
    createTeam: async (name: string): Promise<Team> => {
      const created: Team = { id: `team-${Date.now()}`, name, role: "owner" }
      teams.push(created)
      return structuredClone(created)
    },
    deleteTeam: async teamId => {
      const index = teams.findIndex(item => item.id === teamId)
      if (index >= 0) teams.splice(index, 1)
    },
    renameTeam: async (teamId, name) => {
      const target = teams.find(item => item.id === teamId) ?? teams[0]!
      target.name = name
      return structuredClone(target)
    },
    members: async () => structuredClone(SHOWCASE_MEMBERS),
    teamUsage: async () => ({
      relayedBytes: "10485760",
      activeSessionCount: 6,
      memberCount: SHOWCASE_MEMBERS.length,
    }),
    teamTurnSettings: async () => ({ availability: "available", urls: [], secretConfigured: false }),
    updateTeamTurnSettings: async (_teamId, settings) => ({
      availability: "available",
      urls: settings.urls,
      secretConfigured: settings.urls.length > 0,
    }),
    aiUsage: async (_teamId, query) => ({
      period: query.period,
      timeZone: query.timeZone,
      from: "2026-04-01",
      to: "2026-04-14",
      lastSyncedAt: new Date().toISOString(),
      totals: {
        totalTokens: 68_400,
        inputTokens: 54_200,
        outputTokens: 14_200,
        cachedReadTokens: 12_000,
        cachedWriteTokens: 0,
        thoughtTokens: 4_100,
        turnCount: 18,
        reportedTurnCount: 18,
      },
      buckets: [
        { start: "2026-04-08T00:00:00.000Z", totalTokens: 14_200, turnCount: 4, reportedTurnCount: 4, models: { "claude-sonnet-4-5": 14_200 }, members: { "user-ada": 14_200 } },
        { start: "2026-04-10T00:00:00.000Z", totalTokens: 26_400, turnCount: 7, reportedTurnCount: 7, models: { "claude-sonnet-4-5": 26_400 }, members: { "user-ada": 26_400 } },
        { start: "2026-04-12T00:00:00.000Z", totalTokens: 27_800, turnCount: 7, reportedTurnCount: 7, models: { "claude-sonnet-4-5": 27_800 }, members: { "user-ada": 27_800 } },
      ],
      heatmap: Array.from({ length: 371 }, (_, idx) => {
        const d = new Date(Date.parse("2026-04-14T00:00:00.000Z") - (370 - idx) * 86_400_000)
        const date = d.toISOString().slice(0, 10)
        if ((idx * 13 + 5) % 9 === 0) return { date, totalTokens: 0, turnCount: 0, reportedTurnCount: 0 }
        const levelTokens = ((idx * 7 + 3) % 4 + 1) * 6_500
        return { date, totalTokens: levelTokens, turnCount: 2, reportedTurnCount: 2 }
      }),
      models: [{ id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", totalTokens: 68_400, turnCount: 18, reportedTurnCount: 18 }],
      members: [{ id: "user-ada", name: "Ada Lovelace", totalTokens: 68_400, turnCount: 18, reportedTurnCount: 18 }],
    }),
    aiUsageSessions: async (_teamId, query) => ({
      date: query.date,
      timeZone: query.timeZone,
      sessions: [
        {
          machineId: bootstrap.localMachineId,
          machineName: "Studio MacBook Pro",
          sessionId: bootstrap.sessions.primary,
          title: "Implement UI Showcase & Session Inspector",
          totalTokens: 27_800,
          inputTokens: 21_600,
          outputTokens: 6_200,
          cachedReadTokens: 4_800,
          cachedWriteTokens: 0,
          thoughtTokens: 1_900,
          turnCount: 7,
          reportedTurnCount: 7,
        },
      ],
      truncated: false,
    }),
    search: async (_teamId, query) => {
      const needle = query.q.trim().toLowerCase()
      if (!needle) return { results: [] }
      const list = await call<Array<{ session: AgentSnapshot["session"] }>>("sessions")
      return {
        results: list
          .filter(item => (item.session.title ?? "").toLowerCase().includes(needle))
          .map(item => ({
            kind: "chat" as const,
            machineId: bootstrap.localMachineId,
            machineName: "Studio MacBook Pro",
            ...(item.session.workspaceId ? { workspaceId: item.session.workspaceId, workspaceName: "deskfleet" } : {}),
            resourceId: item.session.id,
            title: item.session.title ?? `Session ${item.session.id}`,
            snippet: `Matched "${query.q}" in real showcase daemon`,
            updatedAt: item.session.updatedAt,
          })),
      }
    },
    invite: async () => ({ token: "invite-showcase-token", expiresAt: "2026-04-19T00:00:00.000Z" }),
    acceptInvite: async () => structuredClone(teams[0]!),
    setMemberRole: async () => {},
    removeMember: async () => {},
    transferOwnership: async () => {},
    machines: async teamId =>
      structuredClone(machines.filter(item => item.teamId === teamId || teamId === bootstrap.teamId)),
    renameMachine: async (_teamId, machineId, name): Promise<Machine> => {
      const target = machines.find(item => item.id === machineId) ?? machines[0]!
      target.name = name
      return structuredClone(target)
    },
    removeMachine: async () => {},
    enrollHeadless: async (_teamId, request) => ({
      machine: {
        id: `machine-${Date.now()}`,
        teamId: bootstrap.teamId,
        name: request.name,
        originId: request.originId,
        localMachineId: request.localMachineId,
        online: true,
        capabilities: {},
      },
      token: "showcase-enrollment-token",
    }),
    localEnrollment: async () => structuredClone(localEnrollment),
    enrollLocal: async () => structuredClone(localEnrollment.registrations[0]!),

    // Real daemon backed CentralApi methods:
    catalog: async (_teamId, machineId) => {
      const real = await call<{
        machineId: string
        snapshot: CatalogSnapshot
        lastObservedAt: string
        providers?: ProviderDisplaySnapshot
      }>("catalog")
      if (machineId !== bootstrap.localMachineId) {
        const machine = machines.find(item => item.id === machineId)
        return {
          machineId,
          snapshot: {
            machineId: machine?.localMachineId ?? machineId,
            machineName: machine?.name ?? machineId,
            teamId: bootstrap.teamId,
            revision: 1,
            workspaces: [],
            worktrees: [],
            sessionIds: [],
            sessions: [],
          },
          lastObservedAt: real.lastObservedAt,
          providers: real.providers,
        }
      }
      if (emptyCatalog) {
        return {
          ...real,
          snapshot: {
            ...real.snapshot,
            workspaces: [],
            worktrees: [],
          },
        }
      }
      return real
    },
    sessions: async (_teamId, machineId, filterSessionId) => {
      if (emptyCatalog || machineId !== bootstrap.localMachineId) return []
      return call("sessions", filterSessionId ? { sessionId: filterSessionId } : {})
    },
    session: async (_teamId, _machineId, sessionId) =>
      call<{ snapshot: AgentSnapshot; lastEventSeq: string; lastObservedAt: string }>("session", { sessionId }),
    events: async (_teamId, _machineId, sessionId, after, limit) =>
      call<{ events: AgentEvent[]; lastEventSeq: string }>("events", { sessionId, after, limit }),
    scheduleSnapshot: async (_teamId, machineId) => {
      if (machineId !== bootstrap.localMachineId) {
        return { tasks: [], lastObservedAt: new Date().toISOString() }
      }
      return call<ScheduleSnapshot>("schedules")
    },
    rpc: (_teamId, _machineId, method, params) => rpc(method, params),

    createPeer: async (_teamId, machineId, purpose) => ({
      peerId: `peer-${machineId}-${purpose}`,
      authorization: {
        peerId: `peer-${machineId}-${purpose}`,
        serverId: "server-showcase",
        teamId: bootstrap.teamId,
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
    offerPeer: remoteDesktop.offerPeer,
    startPeer: async () => {},
    candidatePeer: remoteDesktop.candidatePeer,
    closePeer: remoteDesktop.closePeer,
    onEvent: listener => {
      centralListeners.add(listener)
      return () => { centralListeners.delete(listener) }
    },
  }

  // FilesApi: list, resolveResource, readResource, uploadAttachment backed by real FilesService;
  // transfer queue stays lightweight in-memory for drag-and-drop UI inspection.
  const transferQueue: FileTransfer[] = []
  const transferListeners = new Set<(transfers: FileTransfer[]) => void>()
  const emitTransfers = () => {
    const snapshot = structuredClone(transferQueue)
    for (const listener of transferListeners) listener(snapshot)
  }
  const enqueueTransfer = async (request: FileTransferRequest): Promise<string> => {
    const name = request.source.path.split(/[\\/]/u).filter(Boolean).at(-1) ?? request.source.path
    const id = `transfer-showcase-${transferQueue.length + 1}`
    const task: FileTransfer = {
      id,
      name,
      kind: request.kind ?? "file",
      source: structuredClone(request.source),
      destination: structuredClone(request.destination),
      state: "transferring",
      transferredBytes: 8_192,
      totalBytes: 16_384,
      bytesPerSecond: 32_768,
    }
    transferQueue.push(task)
    emitTransfers()
    setTimeout(() => {
      if (task.state !== "transferring") return
      task.transferredBytes = task.totalBytes ?? 16_384
      task.bytesPerSecond = 0
      task.state = "completed"
      emitTransfers()
    }, 240)
    return id
  }

  const files: FilesApi = {
    list: async (target: FileTarget, path?: string) => {
      const listing = await call<FileListing>("files.list", { path: path ?? bootstrap.primaryRepoDir })
      return target.kind === "local" ? { ...listing, grantId: "showcase-local-grant" } : listing
    },
    chooseLocalDirectory: async () => null,
    enqueue: enqueueTransfer,
    enqueueDropped: async (dataTransfer: DroppedFileTransfer, destination: FileLocation) => {
      const ids: string[] = []
      for (const file of Array.from(dataTransfer.files)) {
        ids.push(await enqueueTransfer({
          source: { target: { kind: "local" }, path: `${bootstrap.primaryRepoDir}/${file.name}` },
          destination,
        }))
      }
      return ids
    },
    transfers: async () => structuredClone(transferQueue),
    cancel: async id => {
      const task = transferQueue.find(item => item.id === id)
      if (task && task.state !== "completed") {
        task.state = "cancelled"
        task.bytesPerSecond = 0
        emitTransfers()
      }
    },
    retry: async id => {
      const task = transferQueue.find(item => item.id === id)
      if (task) {
        task.state = "completed"
        task.transferredBytes = task.totalBytes ?? 0
        emitTransfers()
      }
    },
    onChanged: listener => {
      transferListeners.add(listener)
      return () => { transferListeners.delete(listener) }
    },
    resolveResource: request =>
      call<FileEntry>("files.resolveResource", {
        sessionId: request.sessionId,
        uri: request.uri,
        ...(request.basePath ? { basePath: request.basePath } : {}),
      }),
    readResource: async (request, readOptions) => {
      const reply = await call<{ name: string; mimeType: string; dataBase64: string }>("files.readResource", {
        sessionId: request.sessionId,
        uri: request.uri,
        ...(request.basePath ? { basePath: request.basePath } : {}),
      })
      const data = base64ToBytes(reply.dataBase64)
      readOptions?.onProgress?.({ transferredBytes: data.byteLength, totalBytes: data.byteLength })
      return { name: reply.name, mimeType: reply.mimeType, data }
    },
    saveResource: async () => null,
    uploadAttachment: async (request, uploadOptions) => {
      if (uploadOptions?.signal?.aborted) {
        throw new DOMException("Attachment upload cancelled", "AbortError")
      }
      uploadOptions?.onProgress?.({ transferredBytes: 0, totalBytes: request.data.byteLength })
      const uploaded = await call<{
        path: string
        uri: string
        name: string
        size: number
        attachmentGrant?: string
      }>("files.uploadAttachment", {
        ...(request.sessionId ? { sessionId: request.sessionId } : {}),
        ...(request.draftId ? { draftId: request.draftId } : {}),
        name: request.name,
        dataBase64: bytesToBase64(request.data),
      })
      uploadOptions?.onProgress?.({ transferredBytes: request.data.byteLength, totalBytes: request.data.byteLength })
      return uploaded
    },
  }

  return {
    bootstrap,
    call,
    rpc,
    channels,
    central,
    files,
    getHostSettings: () => call<HostSettingsSnapshot>("hostSettings.get"),
    patchHostSettings: patch => call<HostSettingsSnapshot>("hostSettings.patch", { patch }),
    onCatalogChanged: listener => {
      catalogListeners.add(listener)
      return () => { catalogListeners.delete(listener) }
    },
  }
}
