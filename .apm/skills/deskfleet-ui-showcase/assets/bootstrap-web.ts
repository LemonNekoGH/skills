import { syncIosKeyboardInset, type IosKeyboardPlugin } from "@deskfleet-repo/apps/web/src/ios-keyboard.ts"
import type { ClientContainerHandle, CreateClientContainerOptions } from "@deskfleet-repo/packages/client/src/core/container.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import type { PortForward, PortForwardRequest, PortsApi } from "@deskfleet-repo/packages/client/src/ports.ts"
import type { PluginDefinition } from "@deskfleet-repo/packages/client/src/sdk/index.ts"
import { fetchShowcaseBootstrap } from "./daemon-bridge.ts"
import { createDevShowcaseHost } from "./dev-showcase.ts"
import { setupShowcaseOutlineAudio } from "./outline-audio.ts"
import {
  applyShowcaseBrowserEnvironment,
  createShowcaseAppearanceApi,
  parseShowcaseRuntimeOptions,
} from "./runtime-options.ts"

interface NativePortsBridge {
  portsCall(options: { request: string }): Promise<{ response: string }>
  addListener?(eventName: "portsEvent", listenerFunc: (data: { payload: string }) => void): Promise<unknown>
}

interface DeskfleetBridgeLike extends Partial<NativePortsBridge> {
  haptic?: (opts: { kind: "activate" | "tick" }) => Promise<void>
  openExternal?: (opts: { url: string }) => Promise<void>
}

function isNativePortsBridge(value: DeskfleetBridgeLike | undefined): value is NativePortsBridge {
  return Boolean(value && typeof value.portsCall === "function")
}

export interface WebShowcaseDeps {
  Capacitor: { isNativePlatform(): boolean; getPlatform(): string }
  SystemBars: { setStyle(options: { style: unknown }): Promise<void> }
  SystemBarsStyle: { Dark: unknown; Light: unknown }
  Keyboard: IosKeyboardPlugin & { setStyle(options: { style: unknown }): Promise<void> }
  KeyboardStyle: { Dark: unknown; Light: unknown }
  capacitorBridge: Record<string, unknown>
  createClientContainer: (options: CreateClientContainerOptions) => ClientContainerHandle
  createStaticPortsClientPlugin: (ports: PortsApi) => PluginDefinition
  configureClient: (api: DeskfleetDesktopApi, containerHandle?: ClientContainerHandle) => void
  watch: (source: () => boolean, cb: (value: boolean) => void, options?: { immediate?: boolean }) => unknown
  mountDeskfleet: () => Promise<{ mountDeskfleet: () => Promise<void> }>
  loadAppearanceStore: () => Promise<{ useAppearanceStore: () => { isDark: boolean } }>
}

function createNativeBridgeShowcasePortsApi(bridge: NativePortsBridge): PortsApi {
  let forwards: PortForward[] = []
  let seq = 1
  void bridge.addListener?.("portsEvent", ({ payload }) => {
    try {
      const event = JSON.parse(payload) as { peerId?: string; kind?: string }
      if (event.kind === "error" && event.peerId) {
        forwards = forwards.filter(item => item.id !== event.peerId)
      }
    } catch {
      // Ignore malformed native event payloads in showcase mode.
    }
  })

  return {
    async list() {
      return structuredClone(forwards)
    },
    async start(request: PortForwardRequest) {
      const peerId = `showcase-port-${seq++}`
      const targetHost = request.targetHost ?? "localhost"
      const { response } = await bridge.portsCall({
        request: JSON.stringify({
          op: "create",
          peerId,
          iceServers: [],
          localPort: request.localPort ?? 0,
          targetHost,
          targetPort: request.targetPort,
        }),
      })
      const parsed = JSON.parse(response) as { result?: { localPort?: number }; error?: string }
      if (parsed.error) throw new Error(parsed.error)
      const localPort = parsed.result?.localPort
      if (!localPort) throw new Error("Missing local port from native port forwarding bridge")
      const created: PortForward = {
        id: peerId,
        target: { teamId: request.target.teamId, machineId: request.target.machineId },
        localHost: "127.0.0.1",
        localPort,
        targetHost,
        targetPort: request.targetPort,
      }
      forwards = [...forwards, created]
      return structuredClone(created)
    },
    async stop(id: string) {
      await bridge.portsCall({
        request: JSON.stringify({ op: "close", peerId: id }),
      })
      forwards = forwards.filter(item => item.id !== id)
    },
  }
}

export async function bootstrapWebShowcase(deps: WebShowcaseDeps): Promise<void> {
  const {
    Capacitor,
    SystemBars,
    SystemBarsStyle,
    Keyboard,
    KeyboardStyle,
    capacitorBridge,
    createClientContainer,
    createStaticPortsClientPlugin,
    configureClient,
    watch,
    mountDeskfleet,
    loadAppearanceStore,
  } = deps

  const options = parseShowcaseRuntimeOptions("web")
  const isMobile = Capacitor.isNativePlatform() || options.mobile
  const bootstrap = await fetchShowcaseBootstrap()
  applyShowcaseBrowserEnvironment(options, bootstrap.sessions.primary)

  const outlineAudio = setupShowcaseOutlineAudio(options.platform, options.outlineAudio)
  const appearance = createShowcaseAppearanceApi(options)
  const { api: showcaseApi, ports } = await createDevShowcaseHost({
    bootstrap,
    runtime: options,
    mobile: isMobile,
    appearance,
    outlineAudio,
  })

  const adapter: DeskfleetDesktopApi = {
    ...showcaseApi,
    muxChannels: undefined,
    applications: undefined,
  }
  const params = new URLSearchParams(window.location.search)
  let portsApi: PortsApi = ports
  if (Capacitor.isNativePlatform()) {
    const rawBridge = capacitorBridge.DeskFleetBridge
    const bridge: DeskfleetBridgeLike | undefined = typeof rawBridge === "object" && rawBridge !== null
      ? rawBridge
      : undefined
    if (Capacitor.getPlatform() === "ios") {
      syncIosKeyboardInset(Keyboard)
    }
    if (typeof capacitorBridge.createCapacitorSelectionMenuApi === "function") {
      adapter.selectionMenu = (capacitorBridge.createCapacitorSelectionMenuApi as () => NonNullable<DeskfleetDesktopApi["selectionMenu"]>)()
    }
    if (typeof capacitorBridge.createCapacitorSpeechApi === "function") {
      adapter.speech = (capacitorBridge.createCapacitorSpeechApi as () => NonNullable<DeskfleetDesktopApi["speech"]>)()
    }
    if (bridge && typeof bridge.haptic === "function") {
      const haptic = bridge.haptic.bind(bridge)
      adapter.haptic = kind => {
        void haptic({ kind })
      }
    }
    if (bridge && typeof bridge.openExternal === "function") {
      const openExternal = bridge.openExternal.bind(bridge)
      adapter.openExternal = url => openExternal({ url })
    }
    if (params.get("nativePorts") === "1" && isNativePortsBridge(bridge)) {
      portsApi = createNativeBridgeShowcasePortsApi(bridge)
    }
  }

  const plugins = isMobile ? [createStaticPortsClientPlugin(portsApi)] : []
  const clientContainer = createClientContainer({ api: adapter, plugins })
  await clientContainer.start()
  configureClient(adapter, clientContainer)
  const { mountDeskfleet: mount } = await mountDeskfleet()
  await mount()

  if (Capacitor.isNativePlatform()) {
    const { useAppearanceStore } = await loadAppearanceStore()
    const appearanceStore = useAppearanceStore()
    watch(() => appearanceStore.isDark, isDark => {
      void SystemBars.setStyle({
        style: isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {})
      if (Capacitor.getPlatform() === "ios") {
        void Keyboard.setStyle({
          style: isDark ? KeyboardStyle.Dark : KeyboardStyle.Light,
        }).catch(() => {})
      }
    }, { immediate: true })
  }
}
