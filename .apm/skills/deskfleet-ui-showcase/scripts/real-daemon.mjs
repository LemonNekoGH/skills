import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, extname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { createShowcaseAgentProvider } from "./showcase-acp-provider.mjs"

export const SHOWCASE_TEAM_ID = "team-core"
export const SHOWCASE_LOCAL_MACHINE_ID = "machine-studio"
export const SHOWCASE_REMOTE_MACHINE_ID = "machine-runner"
export const SHOWCASE_OFFLINE_MACHINE_ID = "machine-lab"

const SHOWCASE_ACTOR = {
  kind: "user",
  userId: "user-ada",
  deviceId: "device-showcase",
}

const LONG_OUTLINE_TURNS = [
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

const ARCHITECTURE_SVG = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="160" viewBox="0 0 600 160" fill="none">`,
  `<rect width="600" height="160" rx="14" fill="#0F172A"/>`,
  `<rect x="20" y="42" width="148" height="76" rx="10" fill="#1E293B" stroke="#38BDF8" stroke-width="1.5"/>`,
  `<text x="94" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">Resource Viewer</text>`,
  `<text x="94" y="96" fill="#94A3B8" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">preview-guide.md</text>`,
  `<path d="M168 80 H224" stroke="#60A5FA" stroke-width="2" stroke-linecap="round"/>`,
  `<polygon points="224,75 234,80 224,85" fill="#60A5FA"/>`,
  `<rect x="234" y="42" width="152" height="76" rx="10" fill="#1E293B" stroke="#818CF8" stroke-width="1.5"/>`,
  `<text x="310" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">FilesService</text>`,
  `<text x="310" y="96" fill="#A5B4FC" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">uri + basePath</text>`,
  `<path d="M386 80 H442" stroke="#34D399" stroke-width="2" stroke-linecap="round"/>`,
  `<polygon points="442,75 452,80 442,85" fill="#34D399"/>`,
  `<rect x="452" y="42" width="128" height="76" rx="10" fill="#1E293B" stroke="#34D399" stroke-width="1.5"/>`,
  `<text x="516" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">Real Daemon</text>`,
  `<text x="516" y="96" fill="#6EE7B7" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">temp workspace</text>`,
  `</svg>`,
].join("")

function writeRepoFile(root, relPath, content) {
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content, "utf8")
}

function git(cwd, args) {
  execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], {
    cwd,
    stdio: "ignore",
    env: {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Ada Lovelace",
      GIT_AUTHOR_EMAIL: "ada@deskfleet.dev",
      GIT_COMMITTER_NAME: "Ada Lovelace",
      GIT_COMMITTER_EMAIL: "ada@deskfleet.dev",
    },
  })
}

function seedSampleRepos(reposDir) {
  const primaryRepoDir = join(reposDir, "deskfleet")
  const secondaryRepoDir = join(reposDir, "cloud-runtime")
  mkdirSync(primaryRepoDir, { recursive: true })
  mkdirSync(secondaryRepoDir, { recursive: true })

  writeRepoFile(primaryRepoDir, "packages/components/src/views/SessionView.vue", [
    "<script setup lang=\"ts\">",
    "const props = defineProps<{ sessionId: string }>()",
    "const reading = useConversationReadingStore()",
    "provide(conversationReadingKey, () => reading.session(props.sessionId))",
    "const { t } = useI18n()",
    "</script>",
    "",
  ].join("\n"))

  writeRepoFile(primaryRepoDir, "packages/components/src/styles.css", [
    ":root {",
    "  --ui-hue-step: 1;",
    "  --session-turn-h: 2.375rem;",
    "}",
    "",
  ].join("\n"))

  writeRepoFile(primaryRepoDir, "docs/guide/preview-guide.md", [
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
    "| CSV (`.csv`) | Table View | In-memory parser |",
    "",
  ].join("\n"))

  writeRepoFile(primaryRepoDir, "docs/guide/architecture.svg", ARCHITECTURE_SVG)

  writeRepoFile(primaryRepoDir, "docs/guide/preview-flow.mmd", [
    "flowchart LR",
    "  Chat[\"Chat / Markdown\"] --> PV[\"PreviewViewer\"]",
    "  File[\"File link\"] --> ARV[\"AgentResourceViewer\"]",
    "  ARV --> PV",
    "  PV --> TB[\"PreviewToolbar\"]",
    "  PV --> Leaves[\"SVG / Mermaid / Source\"]",
    "",
  ].join("\n"))

  writeRepoFile(primaryRepoDir, "docs/guide/preview-card.html", [
    "<!doctype html>",
    "<html lang=\"en\">",
    "<head><meta charset=\"utf-8\" /><title>DeskFleet HTML Preview</title>",
    "<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;padding:24px}.card{border:1px solid #334155;border-radius:12px;padding:16px;background:#1e293b}</style>",
    "</head>",
    "<body><div class=\"card\"><h2>Sandboxed HTML Preview</h2><p>Served from the real showcase workspace via FilesService.</p></div></body>",
    "</html>",
    "",
  ].join("\n"))

  writeRepoFile(primaryRepoDir, "docs/guide/metrics.csv", [
    "surface,target,status,latency_ms",
    "SessionView,desktop,ready,14",
    "RemoteControlView,desktop,ready,22",
    "ScheduledTasksView,web,ready,19",
    "WorkspaceAgentView,desktop,ready,17",
    "",
  ].join("\n"))

  writeRepoFile(primaryRepoDir, "docs/api.md", [
    "# Resource Resolve API",
    "",
    "The target machine resolves relative URIs against `dirname(basePath)` using native filesystem path rules:",
    "",
    "```ts",
    "resolve: { params: { sessionId: string; uri: string; basePath?: string }; result: FileEntry }",
    "```",
    "",
  ].join("\n"))

  git(primaryRepoDir, ["init", "-b", "main"])
  git(primaryRepoDir, ["add", "."])
  git(primaryRepoDir, ["commit", "-m", "chore: seed showcase workspace"])
  git(primaryRepoDir, ["checkout", "-b", "feat/ui-showcase"])

  // Create real staged, unstaged, and untracked changes so GitChanges & GitDiffView show live git data.
  writeRepoFile(primaryRepoDir, "packages/components/src/styles.css", [
    ":root {",
    "  --ui-hue-step: 1.8;",
    "  --session-turn-h: 2.375rem;",
    "  --session-sticky-top: var(--session-top-pad);",
    "}",
    "",
  ].join("\n"))
  git(primaryRepoDir, ["add", "packages/components/src/styles.css"])

  writeRepoFile(primaryRepoDir, "packages/components/src/views/SessionView.vue", [
    "<script setup lang=\"ts\">",
    "const props = defineProps<{ sessionId: string }>()",
    "const reading = useConversationReadingStore()",
    "// Share reactive disclosure state across sticky conversation boundaries.",
    "provide(conversationReadingKey, () => reading.session(props.sessionId))",
    "const { t } = useI18n()",
    "</script>",
    "",
  ].join("\n"))

  writeRepoFile(primaryRepoDir, "packages/components/src/components/session/SessionStickyHeader.vue", [
    "<script setup lang=\"ts\">",
    "defineProps<{ top?: string }>()",
    "</script>",
    "<template><div class=\"session-sticky-header\"><slot /></div></template>",
    "",
  ].join("\n"))

  writeRepoFile(secondaryRepoDir, "README.md", "# Cloud Runtime\n\nSecondary showcase workspace.\n")
  git(secondaryRepoDir, ["init", "-b", "main"])
  git(secondaryRepoDir, ["add", "."])
  git(secondaryRepoDir, ["commit", "-m", "chore: initial commit"])

  return { primaryRepoDir, secondaryRepoDir }
}

async function waitFor(check, description, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await new Promise(resolveTimer => setTimeout(resolveTimer, 15))
  }
  throw new Error(`Timed out waiting for ${description}`)
}

function guessMimeType(filePath) {
  switch (extname(filePath).toLowerCase()) {
    case ".md":
    case ".markdown":
      return "text/markdown"
    case ".svg":
      return "image/svg+xml"
    case ".mmd":
    case ".mermaid":
      return "text/vnd.mermaid"
    case ".html":
    case ".htm":
      return "text/html"
    case ".csv":
      return "text/csv"
    case ".json":
      return "application/json"
    case ".png":
      return "image/png"
    case ".jpg":
    case ".jpeg":
      return "image/jpeg"
    case ".pdf":
      return "application/pdf"
    case ".wav":
      return "audio/wav"
    default:
      return "text/plain"
  }
}

function computePrimaryDisclosures(events, snapshot) {
  const disclosures = {}
  const priorTurnId = snapshot.turns[0]?.id
  const mainTurnId = snapshot.turns[1]?.id
  const providerSessionId = snapshot.session.providerSessionId
  const runGeneration = snapshot.runs[0]?.generation ?? 1

  const priorThought = events.find(e =>
    e.kind === "acp"
    && (!priorTurnId || e.turnId === priorTurnId)
    && e.payload?.update?.sessionUpdate === "agent_thought_chunk",
  )
  const mainThought = events.find(e =>
    e.kind === "acp"
    && mainTurnId
    && e.turnId === mainTurnId
    && e.payload?.update?.sessionUpdate === "agent_thought_chunk",
  )
  if (priorThought) {
    disclosures[`response:response-message-${priorThought.seq}`] = true
    disclosures[`activity:message-${priorThought.seq}`] = true
  }
  if (mainThought) {
    disclosures[`thought:message-${mainThought.seq}`] = true
  }
  if (providerSessionId) {
    disclosures[`tool:tool-${JSON.stringify([runGeneration, providerSessionId, "tool-prior-diff"])}`] = true
    disclosures[`activity:tool-${JSON.stringify([runGeneration, providerSessionId, "tool-search-1"])}`] = true
    disclosures[`tool:tool-${JSON.stringify([runGeneration, providerSessionId, "tool-cmd-check"])}`] = true
    disclosures[`tool:tool-${JSON.stringify([runGeneration, providerSessionId, "tool-edit-session-view"])}`] = true
  }
  return disclosures
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    req.on("data", chunk => chunks.push(chunk))
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8")
        resolveBody(raw ? JSON.parse(raw) : {})
      } catch (error) {
        rejectBody(error)
      }
    })
    req.on("error", rejectBody)
  })
}

export async function startShowcaseRealDaemon(repoRoot) {
  const importRepo = (relPath) => import(pathToFileURL(resolve(repoRoot, relPath)).href)

  let startDaemon
  let AgentChannel
  let TerminalChannel
  let FilesService
  let readHostSettingsSnapshot
  let patchHostSettings
  let TestAgentQuotas
  try {
    ;[
      { startDaemon },
      { AgentChannel },
      { TerminalChannel },
      { FilesService },
      { readHostSettingsSnapshot, patchHostSettings },
      { TestAgentQuotas },
    ] = await Promise.all([
      importRepo("apps/daemon/src/daemon.ts"),
      importRepo("apps/daemon/src/agent/channel.ts"),
      importRepo("apps/daemon/src/terminals/channel.ts"),
      importRepo("apps/daemon/src/files/service.ts"),
      importRepo("apps/daemon/src/machine/host-settings.ts"),
      importRepo("apps/daemon/src/fixtures/agent-quotas.ts"),
    ])
  } catch (error) {
    throw new Error(
      `Failed to load @deskfleet/daemon from "${repoRoot}". Ensure dependencies are installed and native bindings are built (pnpm --filter @deskfleet/native build:debug). Underlying error: ${error instanceof Error ? error.message : String(error)}`,
    )
  }

  const tempDir = mkdtempSync(join(tmpdir(), "deskfleet-showcase-"))
  const controlDirectory = join(tempDir, "daemon")
  const workspaceDirectory = join(tempDir, "worktrees")
  const reposDir = join(tempDir, "repos")
  const { primaryRepoDir, secondaryRepoDir } = seedSampleRepos(reposDir)

  const agentProvider = createShowcaseAgentProvider({
    repoDir: primaryRepoDir,
    remoteMachineId: SHOWCASE_REMOTE_MACHINE_ID,
  })

  let daemon
  try {
    daemon = await startDaemon(0, {
      controlDirectory,
      workspaceDirectory,
      agentProvider,
      agentQuotas: new TestAgentQuotas(),
      permissionMode: "guided",
      checkScreenCaptureAccess: async () => true,
      checkAccessibilityAccess: async () => true,
      checkFullDiskAccess: async () => true,
      requestScreenCaptureAccess: async () => true,
      requestAccessibilityAccess: async () => true,
      requestFullDiskAccess: async () => true,
    })
  } catch (error) {
    rmSync(tempDir, { recursive: true, force: true })
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes("is not a function") || message.includes("deskfleet.node")) {
      throw new Error(
        `DeskFleet native addon appears stale or missing in "${repoRoot}". Rebuild it with:\n  cd "${repoRoot}" && pnpm --filter @deskfleet/native build:debug\nUnderlying error: ${message}`,
      )
    }
    throw error
  }

  const machine = daemon.registrations.current
  const handleOp = (method, params) =>
    method.startsWith("_deskfleet/super-agent/")
      ? machine.frontDesk.handle(method, params, SHOWCASE_ACTOR)
      : method.startsWith("_deskfleet/")
        ? machine.agents.handle(method, params, SHOWCASE_ACTOR)
        : machine.operations.handle(method, params, SHOWCASE_ACTOR)

  // Seed real daemon host settings, providers, MCP servers, workspaces, schedules, and sessions.
  await patchHostSettings(controlDirectory, {
    "remoteAgents.allowRead": true,
    "remoteAgents.allowOperate": true,
    "remoteAgents.allowSessions": true,
    "remoteAgents.allowPortForwarding": true,
  })

  const claudeProvider = await handleOp("providerCreate", {
    provider: {
      template: "codex",
      name: "Claude Code",
      icon: "claude",
      binaryPath: "showcase",
      inheritShellEnvironment: false,
      env: {},
    },
  })
  const codexProvider = await handleOp("providerCreate", {
    provider: {
      template: "codex",
      name: "Codex",
      icon: "openai",
      binaryPath: "showcase",
      inheritShellEnvironment: false,
      env: {},
    },
  })

  await handleOp("mcpServerCreate", {
    server: {
      name: "GitHub MCP",
      enabled: false,
      transport: "http",
      url: "https://api.githubcopilot.com/mcp/",
      headers: {},
    },
  })
  await handleOp("mcpServerCreate", {
    server: {
      name: "SQLite Inspector",
      enabled: false,
      transport: "stdio",
      command: process.execPath,
      args: ["-e", ""],
      env: {},
    },
  })

  const deskfleetWs = await handleOp("workspaceCreate", {
    name: "deskfleet",
    directories: [{ path: primaryRepoDir }],
  })
  const cloudWs = await handleOp("workspaceCreate", {
    name: "cloud-runtime",
    directories: [{ path: secondaryRepoDir }],
  })

  const primarySchedule = await handleOp("scheduleCreate", {
    schedule: {
      title: "Nightly CI & PR triage",
      prompt: "Review failed CI checks across open pull requests and post a summary.",
      workspaceId: deskfleetWs.id,
      enabled: true,
      target: { kind: "new", provider: claudeProvider.id, context: "directory" },
      trigger: { kind: "daily", time: "09:00", timeZone: "Asia/Shanghai" },
    },
  })
  await handleOp("scheduleCreate", {
    schedule: {
      title: "Weekly dependency audit",
      prompt: "Check outdated Rust and pnpm packages and prepare a summary.",
      workspaceId: deskfleetWs.id,
      enabled: false,
      target: { kind: "new", provider: codexProvider.id, context: "directory" },
      trigger: { kind: "weekly", time: "10:30", timeZone: "Asia/Shanghai", weekdays: [1, 4] },
    },
  })
  await handleOp("scheduleCreate", {
    schedule: {
      title: "Draft release changelog",
      prompt: "Summarize merged PRs since the latest git tag into release notes.",
      workspaceId: cloudWs.id,
      enabled: true,
      target: { kind: "new", provider: claudeProvider.id, context: "directory" },
      trigger: { kind: "manual" },
    },
  })

  // 1. Primary Showcase Session (2 turns: prior completed + live awaiting permission + queued backlog)
  const primarySnap = await handleOp("_deskfleet/session/create", {
    operationId: randomUUID(),
    workspaceId: deskfleetWs.id,
    title: "Implement UI Showcase & Session Inspector",
    provider: claudeProvider.id,
    context: "directory",
  })
  const primarySessionId = primarySnap.session.id
  await handleOp("_deskfleet/input/submit", {
    operationId: randomUUID(),
    sessionId: primarySessionId,
    delivery: "backlog",
    content: [{
      type: "text",
      text: "Audit the session disclosure hierarchy first: check how completed turn work (`Worked for …`), grouped tool/thinking bars, and nested tool call details behave when scrolling long transcripts.",
    }],
  })
  await waitFor(async () => {
    const snap = await machine.agents.journal.read(primarySessionId)
    return snap.turns.length >= 1 && snap.turns[0].state === "completed"
  }, "primary session Turn 1")

  await handleOp("_deskfleet/input/submit", {
    operationId: randomUUID(),
    sessionId: primarySessionId,
    delivery: "backlog",
    content: [
      {
        type: "text",
        text: "Build a login-free DeskFleet UI Showcase that renders every core session UI element: plan cards, reasoning, command/edit/search/MCP tool calls, code diffs, image & audio media blocks, markdown tables, pending permission requests, and queued inputs.",
      },
      {
        type: "resource",
        resource: {
          uri: "pasted://selection-1",
          mimeType: "text/plain",
          text: "const daemon = await startDaemon(0, { controlDirectory, workspaceDirectory, agentProvider })\n// Real daemon runs in an isolated temporary directory",
        },
      },
      {
        type: "resource_link",
        name: "SessionView.vue",
        uri: `file://${primaryRepoDir}/packages/components/src/views/SessionView.vue`,
        mimeType: "text/x-vue",
      },
    ],
  })
  await waitFor(async () => {
    const snap = await machine.agents.journal.read(primarySessionId)
    return snap.permissions.some(p => p.state === "pending")
  }, "primary session pending permission")

  await handleOp("_deskfleet/input/submit", {
    operationId: randomUUID(),
    sessionId: primarySessionId,
    delivery: "backlog",
    content: [{
      type: "text",
      text: "After approving the staging verification permission, confirm the queued backlog dispatches cleanly through the real daemon.",
    }],
  })
  const seededPrimary = await waitFor(async () => {
    const snap = await machine.agents.journal.read(primarySessionId)
    return snap.inputs.some(i => i.state === "pending") ? snap : null
  }, "primary session queued input")
  await handleOp("_deskfleet/session/read", {
    operationId: randomUUID(),
    sessionId: primarySessionId,
    throughSeq: seededPrimary.session.lastEventSeq,
  })
  const primaryEvents = await machine.agents.journal.history(primarySessionId, "0", 200)
  const defaultDisclosures = computePrimaryDisclosures(primaryEvents, seededPrimary)

  // 2. Machine-scoped unread session (no workspaceId)
  const machineSnap = await handleOp("_deskfleet/session/create", {
    operationId: randomUUID(),
    title: "Inspect system disk usage & Docker cache",
    provider: claudeProvider.id,
    context: "directory",
    cwd: primaryRepoDir,
  })
  const machineSessionId = machineSnap.session.id
  await handleOp("_deskfleet/input/submit", {
    operationId: randomUUID(),
    sessionId: machineSessionId,
    delivery: "backlog",
    content: [{ type: "text", text: "Check free disk space and list stale Docker build caches on this machine." }],
  })
  await waitFor(async () => {
    const snap = await machine.agents.journal.read(machineSessionId)
    return snap.turns.length >= 1 && snap.turns[0].state === "completed"
  }, "machine session turn")
  await handleOp("_deskfleet/session/unread", {
    operationId: randomUUID(),
    sessionId: machineSessionId,
  })

  // 3. Interactive Elicitation Session
  const elicitationSnap = await handleOp("_deskfleet/session/create", {
    operationId: randomUUID(),
    workspaceId: deskfleetWs.id,
    title: "Migrate legacy OAuth tokens (Elicitation Demo)",
    provider: codexProvider.id,
    context: "directory",
  })
  const elicitationSessionId = elicitationSnap.session.id
  await handleOp("_deskfleet/input/submit", {
    operationId: randomUUID(),
    sessionId: elicitationSessionId,
    delivery: "backlog",
    content: [{ type: "text", text: "Run the OAuth token schema migration and prompt for worktree recovery options." }],
  })
  await waitFor(async () => {
    const snap = await machine.agents.journal.read(elicitationSessionId)
    return snap.elicitations.some(e => e.state === "pending")
  }, "elicitation session pending form")

  // 4. Archived Session
  const archivedSnap = await handleOp("_deskfleet/session/create", {
    operationId: randomUUID(),
    workspaceId: cloudWs.id,
    title: "Audit WebRTC TURN relay fallback metrics",
    provider: claudeProvider.id,
    context: "directory",
  })
  const archivedSessionId = archivedSnap.session.id
  await handleOp("_deskfleet/input/submit", {
    operationId: randomUUID(),
    sessionId: archivedSessionId,
    delivery: "backlog",
    content: [{ type: "text", text: "Summarize TURN relay fallback latency across regions." }],
  })
  await waitFor(async () => {
    const snap = await machine.agents.journal.read(archivedSessionId)
    return snap.turns.length >= 1 && snap.turns[0].state === "completed"
  }, "archived session turn")
  await handleOp("_deskfleet/session/archive", {
    operationId: randomUUID(),
    sessionId: archivedSessionId,
  })

  // 5. 15-turn Long Outline Session
  const longOutlineSnap = await handleOp("_deskfleet/session/create", {
    operationId: randomUUID(),
    workspaceId: deskfleetWs.id,
    title: "Optimize Dynamic Hue & Audio-Reactive Outline",
    provider: claudeProvider.id,
    context: "directory",
  })
  const longOutlineSessionId = longOutlineSnap.session.id
  for (let i = 0; i < LONG_OUTLINE_TURNS.length; i += 1) {
    const [prompt, reply] = LONG_OUTLINE_TURNS[i]
    await handleOp("_deskfleet/input/submit", {
      operationId: randomUUID(),
      sessionId: longOutlineSessionId,
      delivery: "backlog",
      content: [{ type: "text", text: `[outline-${i + 1}] ${prompt}\n---\n${reply}` }],
    })
    await waitFor(async () => {
      const snap = await machine.agents.journal.read(longOutlineSessionId)
      return snap.turns.length >= i + 1 && snap.turns[i].state === "completed"
    }, `long outline turn ${i + 1}`)
  }
  const finishedOutline = await machine.agents.journal.read(longOutlineSessionId)
  await handleOp("_deskfleet/session/read", {
    operationId: randomUUID(),
    sessionId: longOutlineSessionId,
    throughSeq: finishedOutline.session.lastEventSeq,
  })

  // 6. Error-state session (real failed turn recorded by the daemon)
  const errorSnap = await handleOp("_deskfleet/session/create", {
    operationId: randomUUID(),
    workspaceId: deskfleetWs.id,
    title: "Verify database migration (Error State Demo)",
    provider: codexProvider.id,
    context: "directory",
  })
  const errorSessionId = errorSnap.session.id
  await handleOp("_deskfleet/input/submit", {
    operationId: randomUUID(),
    sessionId: errorSessionId,
    delivery: "backlog",
    content: [{ type: "text", text: "Verify production database schema migration before release." }],
  })
  await waitFor(async () => {
    const snap = await machine.agents.journal.read(errorSessionId)
    return snap.turns.length >= 1 && (snap.turns[0].state === "interrupted" || snap.turns[0].state === "failed" || Boolean(snap.turns[0].error))
  }, "error session failed turn")

  // 7. Real PTY Terminal ready in primary repo
  try {
    await handleOp("terminalDial", {
      terminalId: "term-showcase-shell",
      mode: "create",
      cols: 80,
      rows: 24,
      cwd: primaryRepoDir,
    })
  } catch {
    // Non-fatal if PTY creation is unavailable in restricted CI sandboxes.
  }

  // Real FilesService bound to daemon's session directories
  const filesService = new FilesService(
    sessionId => machine.agents.sessionDirectory(sessionId),
    sessionId => machine.agents.sessionAttachmentDirectory(sessionId),
    draftId => machine.agents.draftAttachmentDirectory(draftId),
  )

  // Per-browser-tab SSE + live AgentChannel / TerminalChannel registry
  const clients = new Map() // clientId -> { res, channels: Map<connectionId, { close(), receive() }> }

  const pushSse = (client, payload) => {
    if (!client.res.writableEnded) {
      client.res.write(`data: ${JSON.stringify(payload)}\n\n`)
    }
  }

  const broadcastCentral = (event) => {
    for (const client of clients.values()) {
      pushSse(client, { kind: "central", event })
    }
  }

  let catalogTimer = null
  const scheduleCatalogChanged = (sessionId) => {
    if (catalogTimer) return
    catalogTimer = setTimeout(() => {
      catalogTimer = null
      broadcastCentral({
        type: "catalogChanged",
        teamId: SHOWCASE_TEAM_ID,
        machineId: SHOWCASE_LOCAL_MACHINE_ID,
        ...(sessionId ? { sessionId } : {}),
      })
    }, 40)
  }

  const unsubscribes = [
    machine.catalog.onChange(() => scheduleCatalogChanged()),
    machine.agents.onEvent(event => {
      if (event.kind === "session" || event.kind === "turn" || event.kind === "permission" || event.kind === "elicitation") {
        scheduleCatalogChanged(event.sessionId)
      }
    }),
    machine.providers.onChanged(() => scheduleCatalogChanged()),
    ...(machine.schedules ? [machine.schedules.onChanged(() => scheduleCatalogChanged())] : []),
  ]

  const agentChannelSessions = {
    journal: machine.agents.journal,
    handle: (method, params, actor) => machine.agents.handle(method, params, actor),
    onEvent: listener => machine.agents.onEvent(listener),
    onPreview: listener => machine.agents.onPreview(listener),
    preview: sessionId => machine.agents.preview(sessionId),
    onLive: listener => machine.agents.onLive(listener),
    live: sessionId => machine.agents.live(sessionId),
    watchGit: (sessionId, actor, listener) => machine.agents.watchGit(sessionId, actor, listener),
    attend: (sessionId, connectionId, actor) => machine.agents.attend(sessionId, connectionId, actor),
    leave: (sessionId, connectionId) => machine.agents.leave(sessionId, connectionId),
    leaveAll: connectionId => machine.agents.leaveAll(connectionId),
    subscribed: (sessionId, connectionId) => machine.agents.subscribed(sessionId, connectionId),
    unsubscribed: (sessionId, connectionId) => machine.agents.unsubscribed(sessionId, connectionId),
    onPresence: listener => machine.agents.onPresence(listener),
    presence: () => machine.agents.presence(),
    sessionDirectory: sessionId => machine.agents.sessionDirectory(sessionId),
    sessionAttachmentDirectory: sessionId => machine.agents.sessionAttachmentDirectory(sessionId),
    draftAttachmentDirectory: draftId => machine.agents.draftAttachmentDirectory(draftId),
    superAgent: (method, params, actor) => machine.frontDesk.handle(method, params, actor),
    superAgentFeedback: (params, actor, push) => machine.frontDesk.subscribeFeedback(params, actor, push),
  }

  const bootstrapInfo = {
    teamId: SHOWCASE_TEAM_ID,
    localMachineId: SHOWCASE_LOCAL_MACHINE_ID,
    remoteMachineId: SHOWCASE_REMOTE_MACHINE_ID,
    offlineMachineId: SHOWCASE_OFFLINE_MACHINE_ID,
    workspaceId: deskfleetWs.id,
    secondaryWorkspaceId: cloudWs.id,
    primaryRepoDir,
    scheduleId: primarySchedule.id,
    sessions: {
      primary: primarySessionId,
      machine: machineSessionId,
      elicitation: elicitationSessionId,
      archived: archivedSessionId,
      longOutline: longOutlineSessionId,
      error: errorSessionId,
    },
    defaultDisclosures,
  }

  async function handleBridgeAction(body) {
    const { clientId, action, params = {} } = body
    switch (action) {
      case "rpc":
        return handleOp(params.method, params.params)

      case "catalog": {
        const snapshot = await machine.catalog.snapshot()
        return {
          machineId: SHOWCASE_LOCAL_MACHINE_ID,
          snapshot,
          lastObservedAt: new Date().toISOString(),
          providers: machine.providers.metadata(),
        }
      }

      case "sessions": {
        const records = await machine.agents.journal.list()
        const filtered = params.sessionId
          ? records.filter(item => item.id === params.sessionId)
          : records
        const snapshots = filtered.length
          ? await machine.agents.journal.readMany(filtered.map(item => item.id))
          : []
        return snapshots.map(snap => ({
          session: snap.session,
          turns: snap.turns.map(({ id, state, endedAt }) => ({ id, state, endedAt })),
          permissions: snap.permissions.map(({ id, state, createdAt, request }) => ({ id, state, createdAt, request })),
          elicitations: snap.elicitations.map(({ id, state, createdAt, request }) => ({ id, state, createdAt, request })),
        }))
      }

      case "session": {
        const snap = await machine.agents.journal.read(params.sessionId)
        return {
          snapshot: snap,
          lastEventSeq: snap.session.lastEventSeq,
          lastObservedAt: new Date().toISOString(),
        }
      }

      case "events": {
        const snap = await machine.agents.journal.read(params.sessionId)
        const events = await machine.agents.journal.history(params.sessionId, params.after || "0", params.limit || 200)
        return { events, lastEventSeq: snap.session.lastEventSeq }
      }

      case "schedules":
        return {
          tasks: machine.schedules ? machine.schedules.snapshot() : [],
          lastObservedAt: new Date().toISOString(),
        }

      case "hostSettings.get":
        return readHostSettingsSnapshot(controlDirectory, { defaultWorktreeRoot: workspaceDirectory })

      case "hostSettings.patch": {
        await patchHostSettings(controlDirectory, params.patch)
        return readHostSettingsSnapshot(controlDirectory, { defaultWorktreeRoot: workspaceDirectory })
      }

      case "files.list": {
        const reply = await filesService.call("list", { path: params.path ?? primaryRepoDir })
        return reply.value
      }

      case "files.resolveResource": {
        const reply = await filesService.call("resolve", {
          sessionId: params.sessionId,
          uri: params.uri,
          ...(params.basePath ? { basePath: params.basePath } : {}),
        })
        return reply.value
      }

      case "files.readResource": {
        const resolved = (await filesService.call("resolve", {
          sessionId: params.sessionId,
          uri: params.uri,
          ...(params.basePath ? { basePath: params.basePath } : {}),
        })).value
        const opened = (await filesService.call("openRead", { path: resolved.path })).value
        const chunks = []
        let offset = 0
        try {
          while (offset < resolved.size) {
            const readReply = await filesService.call("read", {
              readId: opened.readId,
              path: resolved.path,
              offset,
              length: Math.min(32 * 1024, resolved.size - offset),
            })
            if (!readReply.data?.byteLength) break
            chunks.push(Buffer.from(readReply.data))
            offset += readReply.data.byteLength
          }
        } finally {
          await filesService.call("closeRead", { readId: opened.readId }).catch(() => {})
        }
        return {
          name: resolved.name,
          mimeType: guessMimeType(resolved.path),
          dataBase64: Buffer.concat(chunks).toString("base64"),
        }
      }

      case "files.uploadAttachment": {
        const bytes = Buffer.from(params.dataBase64 ?? "", "base64")
        const begin = (await filesService.call("begin", {
          ...(params.sessionId ? { sessionId: params.sessionId } : {}),
          ...(params.draftId ? { draftId: params.draftId } : {}),
          name: params.name,
          size: bytes.byteLength,
        })).value
        const chunkSize = 32 * 1024
        for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
          await filesService.call("write", { transferId: begin.transferId, offset }, bytes.subarray(offset, offset + chunkSize))
        }
        await filesService.call("finish", { transferId: begin.transferId })
        const committed = (await filesService.call("commit", { transferId: begin.transferId })).value
        return {
          path: committed.path,
          uri: `file://${committed.path}`,
          name: params.name,
          size: bytes.byteLength,
          ...(committed.attachmentGrant ? { attachmentGrant: committed.attachmentGrant } : {}),
        }
      }

      case "channel.open": {
        const client = clients.get(clientId)
        if (!client) throw new Error("Showcase SSE client not connected")
        const { connectionId, purpose } = params
        client.channels.get(connectionId)?.close()

        const onFailure = (error) => {
          client.channels.delete(connectionId)
          pushSse(client, {
            kind: "channel",
            event: { connectionId, kind: "closed", error: error instanceof Error ? error.message : String(error) },
          })
        }

        if (purpose === "terminal") {
          const channel = new TerminalChannel(
            machine.terminals,
            async (text) => {
              pushSse(client, {
                kind: "channel",
                event: { connectionId, kind: "message", isString: true, data: text },
              })
            },
            onFailure,
            () => true,
          )
          client.channels.set(connectionId, {
            receive: (data, isString) => channel.receive(Buffer.from(data, isString ? "utf8" : "base64"), isString),
            close: () => channel.close(),
          })
        } else {
          const channel = new AgentChannel(
            agentChannelSessions,
            SHOWCASE_ACTOR,
            async (bytes) => {
              pushSse(client, {
                kind: "channel",
                event: { connectionId, kind: "message", isString: false, data: Buffer.from(bytes).toString("base64") },
              })
            },
            onFailure,
          )
          client.channels.set(connectionId, {
            receive: (data, isString) => channel.receive(Buffer.from(data, isString ? "utf8" : "base64"), isString),
            close: () => channel.close(),
          })
        }
        return null
      }

      case "channel.send": {
        const client = clients.get(clientId)
        const channel = client?.channels.get(params.connectionId)
        if (!channel) return null
        await channel.receive(params.data, Boolean(params.isString))
        return null
      }

      case "channel.close": {
        const client = clients.get(clientId)
        const channel = client?.channels.get(params.connectionId)
        if (channel) {
          client.channels.delete(params.connectionId)
          channel.close()
        }
        return null
      }

      default:
        throw new Error(`Unknown showcase bridge action: ${action}`)
    }
  }

  function attachMiddleware(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url || "/", "http://127.0.0.1")

      if (req.method === "GET" && url.pathname === "/__showcase/bootstrap") {
        res.setHeader("content-type", "application/json")
        res.end(JSON.stringify(bootstrapInfo))
        return
      }

      if (req.method === "GET" && url.pathname === "/__showcase/events") {
        const clientId = url.searchParams.get("clientId") || randomUUID()
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        })
        res.flushHeaders?.()
        const entry = { res, channels: new Map(), closed: false }
        clients.set(clientId, entry)
        pushSse(entry, { kind: "ready", clientId })
        const keepAlive = setInterval(() => {
          if (!res.writableEnded) res.write(": ping\n\n")
        }, 20_000)
        keepAlive.unref()
        const cleanup = () => {
          if (entry.closed) return
          entry.closed = true
          clearInterval(keepAlive)
          for (const ch of entry.channels.values()) {
            try { ch.close() } catch {}
          }
          entry.channels.clear()
          clients.delete(clientId)
          if (!res.writableEnded) res.end()
        }
        entry.cleanup = cleanup
        req.on("close", cleanup)
        res.on("close", cleanup)
        return
      }

      if (req.method === "POST" && url.pathname === "/__showcase/disconnect") {
        const clientId = url.searchParams.get("clientId")
        if (clientId) clients.get(clientId)?.cleanup?.()
        res.statusCode = 204
        res.end()
        return
      }

      if (req.method === "POST" && url.pathname === "/__showcase/rpc") {
        try {
          const body = await readJsonBody(req)
          const result = await handleBridgeAction(body)
          res.setHeader("content-type", "application/json")
          res.end(JSON.stringify({ ok: true, result: result ?? null }))
        } catch (error) {
          res.statusCode = 200
          res.setHeader("content-type", "application/json")
          res.end(JSON.stringify({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          }))
        }
        return
      }

      next()
    })
  }

  async function close() {
    if (catalogTimer) clearTimeout(catalogTimer)
    for (const unsubscribe of unsubscribes) {
      try { unsubscribe() } catch {}
    }
    for (const client of clients.values()) {
      for (const ch of client.channels.values()) {
        try { ch.close() } catch {}
      }
      if (!client.res.writableEnded) client.res.end()
    }
    clients.clear()
    await filesService.close().catch(() => {})
    await daemon.close().catch(() => {})
    rmSync(tempDir, { recursive: true, force: true })
  }

  return {
    bootstrapInfo,
    attachMiddleware,
    close,
  }
}
