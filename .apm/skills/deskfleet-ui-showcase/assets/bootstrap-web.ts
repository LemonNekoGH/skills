import { DEFAULT_APPEARANCE_SETTINGS, type AppearanceSettings } from "@deskfleet-repo/packages/client/src/appearance.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import { DEFAULT_LOCALE } from "@deskfleet-repo/packages/client/src/i18n.ts"
import type { PortForward, PortForwardRequest, PortsApi } from "@deskfleet-repo/packages/client/src/ports.ts"
import { configureClient } from "@deskfleet-repo/packages/client/src/platform.ts"
import { syncIosKeyboardInset, type IosKeyboardPlugin } from "@deskfleet-repo/apps/web/src/ios-keyboard.ts"
import { createDevShowcaseDesktopApi } from "./dev-showcase.ts"

interface NativePortsBridge {
  portsCall(options: { request: string }): Promise<{ response: string }>
  addListener?(eventName: "portsEvent", listenerFunc: (data: { payload: string }) => void): Promise<unknown>
}

interface ClientContainerHandleLike {
  start(): Promise<void>
}

interface DeskfleetBridgeLike extends Partial<NativePortsBridge> {
  haptic?: (opts: { kind: "activate" | "tick" }) => Promise<void>
  openExternal?: (opts: { url: string }) => Promise<void>
}

type ConfigureClientFn = (api: DeskfleetDesktopApi, container?: ClientContainerHandleLike) => void

function isPortsApi(value: unknown): value is PortsApi {
  return typeof value === "object"
    && value !== null
    && "list" in value && typeof value.list === "function"
    && "start" in value && typeof value.start === "function"
    && "stop" in value && typeof value.stop === "function"
}

function readPortsApi(target: object): PortsApi | undefined {
  if ("ports" in target && isPortsApi(target.ports)) return target.ports
  return undefined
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
  createClientContainer?: (options: { api: DeskfleetDesktopApi; plugins?: readonly unknown[] }) => ClientContainerHandleLike
  createStaticPortsClientPlugin?: (api: PortsApi) => unknown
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
    watch,
    mountDeskfleet,
    loadAppearanceStore,
  } = deps
  window.localStorage.setItem("deskfleet.notifications-onboarding-complete", "true")
  if (!window.location.hash || window.location.hash === "#" || window.location.hash === "#/") {
    window.location.hash = "#/sessions/sess-long-outline"
  }
  const params = new URLSearchParams(window.location.search)
  const themeParam = params.get("theme")
  const theme = themeParam === "light" || themeParam === "dark" || themeParam === "system" ? themeParam : "dark"
  const localeParam = params.get("locale")
  const locale = localeParam || DEFAULT_LOCALE

  let currentAppearance: AppearanceSettings = {
    ...DEFAULT_APPEARANCE_SETTINGS,
    theme,
    language: localeParam ? (localeParam as AppearanceSettings["language"]) : DEFAULT_APPEARANCE_SETTINGS.language,
  } as AppearanceSettings

  const appearanceListeners = new Set<(settings: AppearanceSettings) => void>()

  const isMobile = Capacitor.isNativePlatform() || params.get("mobile") === "1" || params.get("mobile") === "true"
  const platformParam = params.get("platform")
  const platform: DeskfleetDesktopApi["platform"] =
    platformParam === "darwin" || platformParam === "win32" || platformParam === "linux" || platformParam === "web"
      ? platformParam
      : "web"

  const showcaseApi = createDevShowcaseDesktopApi({
    platform,
    mobile: isMobile,
    locale,
    appearance: {
      get: async () => ({ ...currentAppearance }),
      set: async settings => {
        currentAppearance = { ...settings }
        for (const listener of appearanceListeners) listener({ ...currentAppearance })
        return { ...currentAppearance }
      },
      onChanged: listener => {
        appearanceListeners.add(listener)
        return () => { appearanceListeners.delete(listener) }
      },
    },
  })

  const adapter: DeskfleetDesktopApi & { ports?: PortsApi } = {
    ...showcaseApi,
    muxChannels: undefined,
    applications: undefined,
  }
  let portsApi = readPortsApi(showcaseApi)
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
      adapter.ports = portsApi
    }
  }

  if (createClientContainer) {
    const clientPlugins = isMobile && createStaticPortsClientPlugin && portsApi
      ? [createStaticPortsClientPlugin(portsApi)]
      : []
    const clientContainer = createClientContainer({ api: adapter, plugins: clientPlugins })
    await clientContainer.start()
    // configureClient gained an optional second container parameter in injeca-based checkouts.
    const configureWithContainer: ConfigureClientFn = configureClient
    configureWithContainer(adapter, clientContainer)
  } else {
    configureClient(adapter)
  }
  const { mountDeskfleet: mount } = await mountDeskfleet()
  await mount()

  if (Capacitor.isNativePlatform()) {
    const { useAppearanceStore } = await loadAppearanceStore()
    const appearance = useAppearanceStore()
    watch(() => appearance.isDark, isDark => {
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
