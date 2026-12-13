#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const scriptDir = dirname(fileURLToPath(import.meta.url))
const skillDir = resolve(scriptDir, "..")
const bootstrapPath = resolve(skillDir, "assets/bootstrap.ts").replaceAll("\\", "/")
const bootstrapWebPath = resolve(skillDir, "assets/bootstrap-web.ts").replaceAll("\\", "/")
const disclosuresPath = resolve(skillDir, "assets/fixtures/disclosures.json")
const DEFAULT_DISCLOSURES_LITERAL = JSON.stringify(JSON.parse(readFileSync(disclosuresPath, "utf8")))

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
          "Starts a non-invasive Vite dev server for DeskFleet UI Showcase with preloaded",
          "login-free fixtures (#/sessions/sess-showcase, #/sessions/sess-error, etc.).",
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

function createShowcaseVitePlugin(target = "desktop") {
  return {
    name: "deskfleet-ui-showcase",
    enforce: "pre",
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
          const replacement = `${decl} = (() => { const route = (typeof window !== "undefined" && window.location.hash.replace(/^#/, "")) || "/sessions/sess-showcase"; const match = /^\\/machines\\/([^/?]+)/.exec(route); return { teamId: "team-core", machineId: match?.[1] ?? "machine-studio", route } })()`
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
          const replacement = `sessions.set(id, id === "sess-showcase" ? { ...createConversationReading(), disclosures: ${DEFAULT_DISCLOSURES_LITERAL} } : createConversationReading())`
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
  const { createServer } = await import(pathToFileURL(viteEntryPath).href)

  const server = await createServer({
    ...(isWeb ? { root: resolve(repoRoot, "apps/web") } : {}),
    configFile: resolve(repoRoot, isWeb ? "apps/web/vite.config.ts" : "apps/desktop/vite.renderer.config.ts"),
    plugins: [createShowcaseVitePlugin(options.target)],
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
  const address = server.httpServer?.address()
  const actualPort = typeof address === "object" && address ? address.port : options.port
  const baseUrl = `http://${options.host}:${actualPort}`

  console.log(
    JSON.stringify(
      {
        status: "ready",
        target: options.target,
        repoRoot,
        url: `${baseUrl}/#/sessions/sess-showcase`,
        routes: {
          showcaseSession: `${baseUrl}/#/sessions/sess-showcase`,
          machineSession: `${baseUrl}/#/sessions/sess-machine-home`,
          errorSession: `${baseUrl}/#/sessions/sess-error`,
          archivedSessions: `${baseUrl}/#/sessions/archived`,
          longOutlineAudio: `${baseUrl}/?dynamicHue=1&outlineAudio=1&outlineAudioRgb=1&locale=en-US#/sessions/sess-long-outline`,
          schedules: `${baseUrl}/#/schedules/sched-nightly-triage`,
          superAgent: `${baseUrl}/#/super-agent`,
          remoteDesktops: `${baseUrl}/#/desktops`,
          remoteControl: `${baseUrl}/?locale=en-US#/machines/machine-runner/control`,
          localControl: `${baseUrl}/?locale=en-US#/machines/machine-studio/control`,
          workspaceAgent: `${baseUrl}/?locale=en-US&workspaceAgent=1#/workspaces/101/agent?machine=machine-studio&team=team-core`,
          newSession: `${baseUrl}/?route=new#/`,
          firstTaskGuide: `${baseUrl}/?route=new&emptyCatalog=1#/`,
          appearanceSettings: `${baseUrl}/#/settings/appearance`,
          lightTheme: `${baseUrl}/?theme=light#/sessions/sess-showcase`,
        },
      },
      null,
      2,
    ),
  )

  const shutdown = async () => {
    await server.close()
    process.exit(0)
  }
  process.on("SIGINT", shutdown)
  process.on("SIGTERM", shutdown)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
