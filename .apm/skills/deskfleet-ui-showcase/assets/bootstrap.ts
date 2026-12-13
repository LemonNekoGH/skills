import type { ClientContainerHandle, CreateClientContainerOptions } from "@deskfleet-repo/packages/client/src/core/container.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import type { PortsApi } from "@deskfleet-repo/packages/client/src/ports.ts"
import type { PluginDefinition } from "@deskfleet-repo/packages/client/src/sdk/index.ts"
import { fetchShowcaseBootstrap } from "./daemon-bridge.ts"
import { createDevShowcaseHost } from "./dev-showcase.ts"
import { setupShowcaseOutlineAudio } from "./outline-audio.ts"
import {
  applyShowcaseBrowserEnvironment,
  createShowcaseAppearanceApi,
  parseShowcaseRuntimeOptions,
} from "./runtime-options.ts"

export interface DesktopShowcaseDeps {
  createClientContainer: (options: CreateClientContainerOptions) => ClientContainerHandle
  createStaticPortsClientPlugin: (ports: PortsApi) => PluginDefinition
  configureClient: (api: DeskfleetDesktopApi, containerHandle?: ClientContainerHandle) => void
  mountDeskfleet: () => Promise<{ mountDeskfleet: () => Promise<void> }>
}

export async function bootstrapDesktopShowcase(deps: DesktopShowcaseDeps): Promise<void> {
  const options = parseShowcaseRuntimeOptions("darwin")
  const bootstrap = await fetchShowcaseBootstrap()
  applyShowcaseBrowserEnvironment(options, bootstrap.sessions.primary)

  const outlineAudio = setupShowcaseOutlineAudio(options.platform, options.outlineAudio)
  const appearance = createShowcaseAppearanceApi(options)
  const { api, ports } = await createDevShowcaseHost({
    bootstrap,
    runtime: options,
    appearance,
    outlineAudio,
  })

  Object.defineProperty(window, "deskfleet", {
    value: api,
    configurable: true,
    writable: true,
  })

  const hasPortsCapability = options.platform !== "web" || options.mobile
  const plugins = hasPortsCapability ? [deps.createStaticPortsClientPlugin(ports)] : []
  const clientContainer = deps.createClientContainer({ api, plugins })
  await clientContainer.start()
  deps.configureClient(api, clientContainer)

  const { mountDeskfleet } = await deps.mountDeskfleet()
  await mountDeskfleet()
}
