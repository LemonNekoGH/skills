#!/usr/bin/env node
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { startShowcaseRealDaemon } from "./real-daemon.mjs"

const scriptDir = dirname(fileURLToPath(import.meta.url))
const skillDir = resolve(scriptDir, "..")
const bootstrapPath = resolve(skillDir, "assets/bootstrap.ts").replaceAll("\\", "/")
const bootstrapWebPath = resolve(skillDir, "assets/bootstrap-web.ts").replaceAll("\\", "/")

function parseArgs(argv) {
  const options = {
    repo: process.cwd(),
    host: "127.0.0.1",
    port: Number(process.env.DESKFLEET_SHOWCASE_PORT || 5179),
    strictPort: false,
    target: "desktop",
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === "--repo" && argv[index + 1]) {
      options.repo = argv[++index]
    } else if (arg === "--port" && argv[index + 1]) {
      options.port = Number(argv[++index])
      options.strictPort = true
    } else if (arg === "--host" && argv[index + 1]) {
      options.host = argv[++index]
    } else if (arg === "--target" && argv[index + 1]) {
      options.target = argv[++index]
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "Usage: node serve-showcase.mjs [--repo <deskfleet-root>] [--port <port>] [--host <host>] [--target <desktop|web>]",
          "",
          "Starts a non-invasive Vite dev server backed by the checkout's real @deskfleet/daemon",
          "running in an isolated temporary directory with deterministic showcase sessions.",
        ].join("\n"),
      )
      process.exit(0)
    }
  }
  if (options.target !== "desktop" && options.target !== "web") {
    throw new Error(`Invalid --target "${options.target}". Expected "desktop" or "web".`)
  }
  return options
}

function findDeskfleetRepoRoot(startDir) {
  let current = resolve(startDir)
  while (true) {
    if (
      existsSync(resolve(current, "apps/desktop/vite.renderer.config.ts"))
      && existsSync(resolve(current, "packages/components/package.json"))
    ) {
      return current
    }
    const parent = dirname(current)
    if (parent === current) {
      throw new Error(
        `Could not locate DeskFleet repository root from "${startDir}". Pass --repo /path/to/deskfleet.`,
      )
    }
    current = parent
  }
}

function createShowcaseVitePlugin(target, daemonHost) {
  const { bootstrapInfo } = daemonHost
  const defaultSessionId = bootstrapInfo.sessions.primary
  const defaultDisclosuresLiteral = JSON.stringify(bootstrapInfo.defaultDisclosures)

  return {
    name: "deskfleet-ui-showcase",
    enforce: "pre",
    configureServer(server) {
      daemonHost.attachMiddleware(server)
    },
    transform(code, id) {
      const cleanId = id.split("?")[0]?.replaceAll("\\", "/") ?? ""

      if (target === "desktop" && cleanId.endsWith("/apps/desktop/src/renderer/src/main.ts")) {
        return {
          code: [
            `import { createClientContainer } from "@deskfleet/client/core/container"`,
            `import { configureClient } from "@deskfleet/client/platform"`,
            `import { createStaticPortsClientPlugin } from "@deskfleet/client/plugins/index"`,
            `import { bootstrapDesktopShowcase } from ${JSON.stringify(bootstrapPath)}`,
            `import "virtual:uno.css"`,
            `await bootstrapDesktopShowcase({`,
            `  createClientContainer,`,
            `  createStaticPortsClientPlugin,`,
            `  configureClient,`,
            `  mountDeskfleet: () => import("@deskfleet/components"),`,
            `})`,
          ].join("\n"),
          map: null,
        }
      }

      if (target === "web" && cleanId.endsWith("/apps/web/src/main.ts")) {
        return {
          code: [
            `import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core"`,
            `import { Keyboard, KeyboardStyle } from "@capacitor/keyboard"`,
            `import * as capacitorBridge from "@deskfleet/capacitor-bridge"`,
            `import { createClientContainer } from "@deskfleet/client/core/container"`,
            `import { configureClient } from "@deskfleet/client/platform"`,
            `import { createStaticPortsClientPlugin } from "@deskfleet/client/plugins/index"`,
            `import { watch } from "vue"`,
            `import { bootstrapWebShowcase } from ${JSON.stringify(bootstrapWebPath)}`,
            `import "virtual:uno.css"`,
            `await bootstrapWebShowcase({`,
            `  Capacitor, SystemBars, SystemBarsStyle, Keyboard, KeyboardStyle, capacitorBridge,`,
            `  createClientContainer, createStaticPortsClientPlugin, configureClient, watch,`,
            `  mountDeskfleet: () => import("@deskfleet/components"),`,
            `  loadAppearanceStore: () => import("@deskfleet/components/stores/appearance.ts"),`,
            `})`,
          ].join("\n"),
          map: null,
        }
      }

      if (cleanId.endsWith("/packages/components/src/composables/useAccountSession.ts")) {
        const decl = "let machineDestination: { teamId: string; machineId: string; route: RouteLocationRaw } | undefined"
        if (code.includes(decl) && !code.includes(`${decl} =`)) {
          const replacement = `${decl} = (() => { const route = (typeof window !== "undefined" && window.location.hash.replace(/^#/, "")) || ${JSON.stringify(`/sessions/${defaultSessionId}`)}; const match = /^\\/machines\\/([^/?]+)/.exec(route); return { teamId: ${JSON.stringify(bootstrapInfo.teamId)}, machineId: match?.[1] ?? ${JSON.stringify(bootstrapInfo.localMachineId)}, route } })()`
          return {
            code: code
              .replace(decl, replacement)
              .replace(
                "const candidates = [preferred, machineId.value, ",
                "const candidates = [preferred, machineId.value, machineDestination?.machineId, ",
              )
              .replace(
                /      members\.value = \[\]\r?\n      machineDestination = undefined/,
                "      members.value = []\n      if (machineDestination?.teamId !== teamId.value) machineDestination = undefined",
              ),
            map: null,
          }
        }
      }

      if (cleanId.endsWith("/packages/components/src/stores/conversation-reading.ts")) {
        const targetStmt = "sessions.set(id, createConversationReading())"
        if (code.includes(targetStmt)) {
          const replacement = `sessions.set(id, id === ${JSON.stringify(defaultSessionId)} ? { ...createConversationReading(), disclosures: ${defaultDisclosuresLiteral} } : createConversationReading())`
          return {
            code: code.replace(targetStmt, replacement),
            map: null,
          }
        }
      }

      return null
    },
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const repoRoot = findDeskfleetRepoRoot(options.repo)
  const isWeb = options.target === "web"
  const pkgPath = resolve(repoRoot, isWeb ? "apps/web/package.json" : "apps/desktop/package.json")
  const pkgRequire = createRequire(pkgPath)

  const viteEntryPath = pkgRequire.resolve("vite")
  const [{ createServer }, daemonHost] = await Promise.all([
    import(pathToFileURL(viteEntryPath).href),
    startShowcaseRealDaemon(repoRoot),
  ])

  let server
  try {
    server = await createServer({
      ...(isWeb ? { root: resolve(repoRoot, "apps/web") } : {}),
      configFile: resolve(repoRoot, isWeb ? "apps/web/vite.config.ts" : "apps/desktop/vite.renderer.config.ts"),
      plugins: [createShowcaseVitePlugin(options.target, daemonHost)],
      resolve: {
        alias: [
          { find: "@deskfleet-repo", replacement: repoRoot },
        ],
      },
      server: {
        host: options.host,
        port: options.port,
        strictPort: options.strictPort,
        fs: {
          allow: [repoRoot, skillDir],
        },
      },
    })

    await server.listen()
  } catch (error) {
    await daemonHost.close()
    throw error
  }

  const address = server.httpServer?.address()
  const actualPort = typeof address === "object" && address ? address.port : options.port
  const baseUrl = `http://${options.host}:${actualPort}`
  const { bootstrapInfo } = daemonHost
  const { sessions } = bootstrapInfo

  console.log(
    JSON.stringify(
      {
        status: "ready",
        mode: "real-daemon",
        target: options.target,
        repoRoot,
        url: `${baseUrl}/#/sessions/${sessions.primary}`,
        sessions,
        routes: {
          showcaseSession: `${baseUrl}/#/sessions/${sessions.primary}`,
          machineSession: `${baseUrl}/#/sessions/${sessions.machine}`,
          elicitationSession: `${baseUrl}/#/sessions/${sessions.elicitation}`,
          errorSession: `${baseUrl}/#/sessions/${sessions.error}`,
          archivedSessions: `${baseUrl}/#/sessions/archived`,
          longOutlineAudio: `${baseUrl}/?dynamicHue=1&outlineAudio=1&outlineAudioRgb=1&locale=en-US#/sessions/${sessions.longOutline}`,
          schedules: `${baseUrl}/#/schedules/${bootstrapInfo.scheduleId}`,
          superAgent: `${baseUrl}/#/super-agent`,
          remoteDesktops: `${baseUrl}/#/desktops`,
          remoteControl: `${baseUrl}/?locale=en-US#/machines/${bootstrapInfo.remoteMachineId}/control`,
          localControl: `${baseUrl}/?locale=en-US#/machines/${bootstrapInfo.localMachineId}/control`,
          workspaceAgent: `${baseUrl}/?locale=en-US&workspaceAgent=1#/workspaces/${bootstrapInfo.workspaceId}/agent?machine=${bootstrapInfo.localMachineId}&team=${bootstrapInfo.teamId}`,
          newSession: `${baseUrl}/?route=new#/`,
          firstTaskGuide: `${baseUrl}/?route=new&emptyCatalog=1#/`,
          appearanceSettings: `${baseUrl}/#/settings/appearance`,
          worktreesSettings: `${baseUrl}/#/settings/worktrees`,
          mcpServersSettings: `${baseUrl}/#/settings/mcp-servers`,
          lightTheme: `${baseUrl}/?theme=light#/sessions/${sessions.primary}`,
        },
      },
      null,
      2,
    ),
  )

  let closing = false
  const shutdown = async () => {
    if (closing) return
    closing = true
    await Promise.allSettled([
      server.close(),
      daemonHost.close(),
    ])
    process.exit(0)
  }
  process.on("SIGINT", shutdown)
  process.on("SIGTERM", shutdown)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
