import type { PlanCatalogEntry } from "@deskfleet-repo/packages/client/src/billing.ts"
import type { CentralApi, Machine, Team } from "@deskfleet-repo/packages/client/src/central.ts"
import type { SuperAgentSession } from "@deskfleet-repo/packages/client/src/super-agent.ts"
import {
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_SESSION_ID,
  SHOWCASE_TEAM_ID,
  SHOWCASE_WORKSPACE_ID,
} from "../fixtures/constants.ts"
import {
  SHOWCASE_ACCOUNT,
  SHOWCASE_LOCAL_ENROLLMENT,
  SHOWCASE_MEMBERS,
  SHOWCASE_SITE,
} from "../fixtures/fleet.ts"
import { createShowcaseRemoteDesktopPeers } from "./remote-desktop.ts"
import type { ShowcaseState } from "./state.ts"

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

export function createShowcaseCentralApi(
  store: ShowcaseState,
  handleRpc: <T>(machineId: string, method: string, params: unknown) => Promise<T>,
): CentralApi {
  const remoteDesktop = createShowcaseRemoteDesktopPeers(store.emitCentral)
  const superAgentSessions: SuperAgentSession[] = [
    { sessionId: "sa-release-plan", title: "Plan sidebar redesign rollout", lastActiveAt: Date.now() - 120_000, engine: "hosted" },
    { sessionId: "sa-triage", title: "Cross-machine build runner triage", lastActiveAt: Date.now() - 3_600_000, engine: "hosted" },
  ]

  return {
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
          text: "Summarize the mobile search and selection quote rollout checklist.",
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
      usage: { activeSessionCount: store.sessions.size, memberCount: SHOWCASE_MEMBERS.length, relayedBytes: "10485760" },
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
    teams: async () => structuredClone(store.teams),
    createTeam: async (name: string): Promise<Team> => {
      const created: Team = { id: `team-${Date.now()}`, name, role: "owner" }
      store.teams.push(created)
      return structuredClone(created)
    },
    deleteTeam: async teamId => {
      const index = store.teams.findIndex(item => item.id === teamId)
      if (index >= 0) store.teams.splice(index, 1)
    },
    members: async () => structuredClone(SHOWCASE_MEMBERS),
    teamUsage: async () => ({
      relayedBytes: "10485760",
      activeSessionCount: store.sessions.size,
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
      lastSyncedAt: "2026-04-12T10:18:00.000Z",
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
    aiUsageSessions: async (_teamId, query) => ({
      date: query.date,
      timeZone: query.timeZone,
      sessions: [
        {
          machineId: SHOWCASE_LOCAL_MACHINE_ID,
          machineName: "Studio MacBook Pro",
          sessionId: SHOWCASE_SESSION_ID,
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
    search: async (_teamId, query) => ({
      results: query.q.trim()
        ? [{
            kind: "chat",
            machineId: SHOWCASE_LOCAL_MACHINE_ID,
            machineName: "Studio MacBook Pro",
            workspaceId: SHOWCASE_WORKSPACE_ID,
            workspaceName: "deskfleet",
            resourceId: SHOWCASE_SESSION_ID,
            title: "Implement UI Showcase & Session Inspector",
            snippet: `Matched "${query.q}" in showcase conversation transcript`,
            updatedAt: "2026-04-12T10:18:00.000Z",
          }]
        : [],
    }),
    scheduleSnapshot: async (_teamId, machineId) => ({
      tasks: structuredClone(store.schedules[machineId] ?? []),
      lastObservedAt: "2026-04-12T10:18:00.000Z",
    }),
    renameTeam: async (teamId, name) => {
      const target = store.teams.find(item => item.id === teamId) ?? store.teams[0]!
      target.name = name
      return structuredClone(target)
    },
    invite: async () => ({ token: "invite-showcase-token", expiresAt: "2026-04-19T00:00:00.000Z" }),
    acceptInvite: async () => structuredClone(store.teams[0]!),
    setMemberRole: async () => {},
    removeMember: async () => {},
    transferOwnership: async () => {},
    machines: async teamId =>
      structuredClone(store.machines.filter(item => item.teamId === teamId || teamId === SHOWCASE_TEAM_ID)),
    renameMachine: async (_teamId, machineId, name): Promise<Machine> => {
      const target = store.machines.find(item => item.id === machineId) ?? store.machines[0]!
      target.name = name
      if (store.catalogs[machineId]) store.catalogs[machineId]!.machineName = name
      return structuredClone(target)
    },
    removeMachine: async () => {},
    enrollHeadless: async (_teamId, request) => ({
      machine: {
        id: `machine-${Date.now()}`,
        teamId: SHOWCASE_TEAM_ID,
        name: request.name,
        originId: request.originId,
        localMachineId: request.localMachineId,
        online: true,
        capabilities: {},
      },
      token: "showcase-enrollment-token",
    }),
    localEnrollment: async () => structuredClone(SHOWCASE_LOCAL_ENROLLMENT),
    enrollLocal: async () => structuredClone(SHOWCASE_LOCAL_ENROLLMENT.registrations[0]!),
    catalog: async (_teamId, machineId) => {
      const snapshot = store.catalogs[machineId] ?? store.catalogs[SHOWCASE_LOCAL_MACHINE_ID]!
      return {
        machineId,
        snapshot: structuredClone(snapshot),
        lastObservedAt: "2026-04-12T10:18:00.000Z",
        providers: {
          revision: store.providerState.revision,
          providers: store.providerState.providers.map(({ id, name, icon, template }) => ({ id, name, icon, template })),
        },
      }
    },
    sessions: async (_teamId, machineId, filterSessionId) =>
      [...store.sessions.values()]
        .filter(item => item.machineId === machineId && (!filterSessionId || item.snapshot.session.id === filterSessionId))
        .map(({ snapshot }) => ({
          session: structuredClone(snapshot.session),
          turns: snapshot.turns.map(({ id, state, endedAt }) => ({ id, state, endedAt })),
          permissions: snapshot.permissions.map(({ id, state, createdAt }) => ({ id, state, createdAt })),
          elicitations: snapshot.elicitations.map(({ id, state, createdAt }) => ({ id, state, createdAt })),
        })),
    session: async (_teamId, _machineId, sessionId) => {
      const snapshot = store.sessions.get(sessionId)?.snapshot ?? store.fallbackSnapshot()
      return {
        snapshot: structuredClone(snapshot),
        lastEventSeq: snapshot.session.lastEventSeq,
        lastObservedAt: "2026-04-12T10:18:00.000Z",
      }
    },
    events: async (_teamId, _machineId, sessionId, after, limit) => {
      const state = store.sessions.get(sessionId)
      if (!state) return { events: [], lastEventSeq: "0" }
      const afterSeq = BigInt(after || "0")
      const page = state.events.filter(event => BigInt(event.seq) > afterSeq).slice(0, limit)
      return {
        events: structuredClone(page),
        lastEventSeq: state.snapshot.session.lastEventSeq,
      }
    },
    rpc: (_teamId, machineId, method, params) => handleRpc(machineId, method, params),
    createPeer: async (_teamId, machineId, purpose) => ({
      peerId: `peer-${machineId}-${purpose}`,
      authorization: {
        peerId: `peer-${machineId}-${purpose}`,
        serverId: "server-showcase",
        teamId: SHOWCASE_TEAM_ID,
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
    onEvent(listener) {
      store.centralListeners.add(listener)
      return () => { store.centralListeners.delete(listener) }
    },
  }
}
