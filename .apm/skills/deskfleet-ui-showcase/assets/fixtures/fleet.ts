import type * as acp from "@agentclientprotocol/sdk/unstable"
import type { AccountState, LocalMachineStatus, Machine, SiteSettings, Team, TeamMember } from "@deskfleet-repo/packages/client/src/central.ts"
import {
  agentComposerCatalog,
  agentConfiguration,
  type AgentChoice,
  type AgentConfiguration,
} from "@deskfleet-repo/packages/protocol/src/agent-configuration.ts"
import type { CatalogSnapshot } from "@deskfleet-repo/packages/protocol/src/catalog.ts"
import type {
  GitBranchesSnapshot,
  GitDiffRequest,
  GitFileDiff,
  GitPreparationSnapshot,
  GitStatusSnapshot,
} from "@deskfleet-repo/packages/protocol/src/git.ts"
import { MUX_PROFILE } from "@deskfleet-repo/packages/protocol/src/mux.ts"
import { AGENT_PROVIDER_TEMPLATES, type ProviderSnapshot } from "@deskfleet-repo/packages/protocol/src/provider.ts"
import {
  SHOWCASE_ARCHIVED_SESSION_ID,
  SHOWCASE_ERROR_SESSION_ID,
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_LONG_OUTLINE_SESSION_ID,
  SHOWCASE_MACHINE_SESSION_ID,
  SHOWCASE_OFFLINE_MACHINE_ID,
  SHOWCASE_REMOTE_MACHINE_ID,
  SHOWCASE_REMOTE_SESSION_ID,
  SHOWCASE_REMOTE_WORKSPACE_ID,
  SHOWCASE_SECONDARY_TEAM_ID,
  SHOWCASE_SECONDARY_WORKSPACE_ID,
  SHOWCASE_SESSION_ID,
  SHOWCASE_TEAM_ID,
  SHOWCASE_WORKSPACE_ID,
} from "./constants.ts"

export const SHOWCASE_CONFIG_OPTIONS: acp.SessionConfigOption[] = [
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

export const SHOWCASE_AVAILABLE_COMMANDS: acp.AvailableCommand[] = [
  { name: "plan", description: "Draft a step-by-step execution plan before editing files", input: { hint: "<task summary>" } },
  { name: "review", description: "Review unstaged Git changes for regressions", input: { hint: "[path]" } },
  { name: "compact", description: "Summarize earlier turns to free context window space" },
  { name: "test", description: "Run targeted unit tests for modified packages", input: { hint: "<filter>" } },
]

export const SHOWCASE_PROVIDER_SNAPSHOT: ProviderSnapshot = {
  revision: "rev-showcase-1",
  shellEnvironmentDefault: true,
  templates: [...AGENT_PROVIDER_TEMPLATES],
  providers: [
    { id: "claude-code", template: "claude-code", name: "Claude Code", binaryPath: "/opt/homebrew/bin/claude", env: {} },
    { id: "codex", template: "codex", name: "Codex", binaryPath: "/opt/homebrew/bin/codex", env: {} },
    { id: "cursor", template: "cursor", name: "Cursor Agent", binaryPath: "/usr/local/bin/agent", env: {} },
  ],
}

export function createShowcaseConfiguration(
  providerId = "claude-code",
  options: acp.SessionConfigOption[] = SHOWCASE_CONFIG_OPTIONS,
): AgentConfiguration {
  const configured = SHOWCASE_PROVIDER_SNAPSHOT.providers.find(item => item.id === providerId)
  const providerChoice: AgentChoice = {
    id: providerId,
    name: configured?.name ?? providerId,
  }
  const providerKind = configured?.template ?? providerId
  return agentConfiguration(
    structuredClone(options),
    providerChoice,
    { image: true, embeddedContext: true },
    agentComposerCatalog(SHOWCASE_AVAILABLE_COMMANDS, providerKind),
  )
}

export const SHOWCASE_ACCOUNT: AccountState = {
  serverUrl: "https://fleet.deskfleet.dev",
  siteAdmin: true,
  user: { id: "user-ada", name: "Ada Lovelace", email: "ada@deskfleet.dev" },
}

export const SHOWCASE_SITE: SiteSettings = {
  siteName: "DeskFleet",
  announcement: "",
  allowTeamCreation: true,
  termsOfServiceUrl: "",
  privacyTermsUrl: "",
  telemetryEnabled: false,
}

export const SHOWCASE_TEAMS: Team[] = [
  { id: SHOWCASE_TEAM_ID, name: "DeskFleet Core", role: "owner" },
  { id: SHOWCASE_SECONDARY_TEAM_ID, name: "Design Systems", role: "admin" },
]

export const SHOWCASE_MEMBERS: TeamMember[] = [
  { userId: "user-ada", name: "Ada Lovelace", email: "ada@deskfleet.dev", role: "owner" },
  { userId: "user-linus", name: "Linus Torvalds", email: "linus@deskfleet.dev", role: "admin" },
  { userId: "user-grace", name: "Grace Hopper", email: "grace@deskfleet.dev", role: "member" },
]

export const SHOWCASE_MACHINES: Machine[] = [
  {
    id: SHOWCASE_LOCAL_MACHINE_ID,
    teamId: SHOWCASE_TEAM_ID,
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
    id: SHOWCASE_REMOTE_MACHINE_ID,
    teamId: SHOWCASE_TEAM_ID,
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
    id: SHOWCASE_OFFLINE_MACHINE_ID,
    teamId: SHOWCASE_TEAM_ID,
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

export const SHOWCASE_LOCAL_ENROLLMENT: LocalMachineStatus = {
  machineName: "Studio MacBook Pro",
  registrations: [
    {
      configured: true,
      connected: true,
      revoked: false,
      serverUrl: "https://fleet.deskfleet.dev",
      teamId: SHOWCASE_TEAM_ID,
      machineId: SHOWCASE_LOCAL_MACHINE_ID,
      machineName: "Studio MacBook Pro",
      identity: { originId: "origin-showcase-studio", machineId: SHOWCASE_LOCAL_MACHINE_ID },
    },
  ],
}

export const SHOWCASE_CATALOGS: Record<string, CatalogSnapshot> = {
  [SHOWCASE_LOCAL_MACHINE_ID]: {
    teamId: SHOWCASE_TEAM_ID,
    machineId: SHOWCASE_LOCAL_MACHINE_ID,
    machineName: "Studio MacBook Pro",
    sessionIds: [
      SHOWCASE_SESSION_ID,
      SHOWCASE_LONG_OUTLINE_SESSION_ID,
      SHOWCASE_MACHINE_SESSION_ID,
      SHOWCASE_ERROR_SESSION_ID,
      SHOWCASE_ARCHIVED_SESSION_ID,
    ],
    sessions: [],
    githubBranches: [
      {
        sessionId: SHOWCASE_SESSION_ID,
        repositories: [{ repository: "yet-another-ai/deskfleet", headRepository: "yet-another-ai/deskfleet", branch: "feat/ui-showcase" }],
      },
    ],
    workspaces: [
      {
        id: SHOWCASE_WORKSPACE_ID,
        name: "deskfleet",
        worktrees: [
          { id: "wt-main-101", workspaceId: SHOWCASE_WORKSPACE_ID, directories: [{ path: "/workspace/deskfleet" }] },
          { id: "wt-sess-showcase", workspaceId: SHOWCASE_WORKSPACE_ID, sessionId: SHOWCASE_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/feat-ui-showcase" }] },
          { id: "wt-sess-long-outline", workspaceId: SHOWCASE_WORKSPACE_ID, sessionId: SHOWCASE_LONG_OUTLINE_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/perf-dynamic-hue" }] },
          { id: "wt-sess-error", workspaceId: SHOWCASE_WORKSPACE_ID, sessionId: SHOWCASE_ERROR_SESSION_ID, directories: [{ path: "/workspace/deskfleet/.worktrees/fix-legacy-auth" }] },
        ],
      },
      {
        id: SHOWCASE_SECONDARY_WORKSPACE_ID,
        name: "cloud-runtime",
        worktrees: [
          { id: "wt-main-102", workspaceId: SHOWCASE_SECONDARY_WORKSPACE_ID, directories: [{ path: "/workspace/cloud-runtime" }, { path: "/workspace/cloud-protocol" }] },
        ],
      },
    ],
  },
  [SHOWCASE_REMOTE_MACHINE_ID]: {
    teamId: SHOWCASE_TEAM_ID,
    machineId: SHOWCASE_REMOTE_MACHINE_ID,
    machineName: "Build Runner us-east",
    sessionIds: [SHOWCASE_REMOTE_SESSION_ID],
    sessions: [],
    workspaces: [
      {
        id: SHOWCASE_REMOTE_WORKSPACE_ID,
        name: "release-pipeline",
        worktrees: [
          { id: "wt-main-201", workspaceId: SHOWCASE_REMOTE_WORKSPACE_ID, directories: [{ path: "/srv/deskfleet/release-pipeline" }] },
        ],
      },
    ],
  },
}

export const SHOWCASE_GIT_STATUS: GitStatusSnapshot = {
  sessionId: SHOWCASE_SESSION_ID,
  directories: [{ path: "/workspace/deskfleet/.worktrees/feat-ui-showcase", repositoryId: "repo-deskfleet" }],
  repositories: [
    {
      id: "repo-deskfleet",
      root: "/workspace/deskfleet/.worktrees/feat-ui-showcase",
      branch: "feat/ui-showcase",
      head: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
      baseBranch: "main",
      changes: [
        { path: "packages/components/src/views/SessionView.vue", kind: "unstaged", status: "modified", additions: 18, deletions: 4 },
        { path: "packages/components/src/components/session/SessionStickyHeader.vue", kind: "untracked", status: "untracked", additions: 48, deletions: 0 },
        { path: "packages/components/src/styles.css", kind: "staged", status: "modified", additions: 14, deletions: 2 },
      ],
    },
  ],
}

export const SHOWCASE_GIT_BASE_STATUS: GitStatusSnapshot = {
  sessionId: SHOWCASE_SESSION_ID,
  directories: [{ path: "/workspace/deskfleet/.worktrees/feat-ui-showcase", repositoryId: "repo-deskfleet" }],
  repositories: [
    {
      id: "repo-deskfleet",
      root: "/workspace/deskfleet/.worktrees/feat-ui-showcase",
      branch: "feat/ui-showcase",
      head: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
      baseBranch: "main",
      changes: [
        { path: "packages/components/src/views/SessionView.vue", kind: "branch", status: "modified", additions: 24, deletions: 6 },
        { path: "packages/components/src/styles.css", kind: "branch", status: "modified", additions: 14, deletions: 2 },
      ],
    },
  ],
}

export const SHOWCASE_GIT_BRANCHES: GitBranchesSnapshot = {
  workspaceId: SHOWCASE_WORKSPACE_ID,
  currentBranch: "main",
  branches: ["main", "feat/ui-showcase", "release/0.31"],
}

export const SHOWCASE_GIT_PREPARATION: GitPreparationSnapshot = {
  workspaceId: SHOWCASE_WORKSPACE_ID,
  context: "worktree",
  status: "ready",
  repositories: [{ root: "/workspace/deskfleet", branch: "main", changes: [] }],
  baseRevisions: [{ path: "/workspace/deskfleet", revision: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" }],
}

export function createShowcaseGitDiff(request: GitDiffRequest): GitFileDiff {
  return {
    ...request,
    binary: false,
    truncated: false,
    patch: [
      `--- a/${request.path}`,
      `+++ b/${request.path}`,
      "@@ -46,4 +46,6 @@",
      " const reading = useConversationReadingStore()",
      "+// Keep active conversation disclosures pinned while scrolling.",
      " provide(conversationReadingKey, () => reading.session(props.sessionId))",
    ].join("\n"),
  }
}
