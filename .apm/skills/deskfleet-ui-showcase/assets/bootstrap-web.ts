import { DEFAULT_APPEARANCE_SETTINGS, type AppearanceSettings } from "@deskfleet-repo/packages/client/src/appearance.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import { DEFAULT_LOCALE } from "@deskfleet-repo/packages/client/src/i18n.ts"
import { configureClient } from "@deskfleet-repo/packages/client/src/platform.ts"
import { syncIosKeyboardInset, type IosKeyboardPlugin } from "@deskfleet-repo/apps/web/src/ios-keyboard.ts"
import { createDevShowcaseDesktopApi } from "./dev-showcase.ts"

export interface WebShowcaseDeps {
  Capacitor: { isNativePlatform(): boolean; getPlatform(): string }
  SystemBars: { setStyle(options: { style: unknown }): Promise<void> }
  SystemBarsStyle: { Dark: unknown; Light: unknown }
  Keyboard: IosKeyboardPlugin & { setStyle(options: { style: unknown }): Promise<void> }
  KeyboardStyle: { Dark: unknown; Light: unknown }
  capacitorBridge: Record<string, unknown>
  createClientContainer?: (options: { api: DeskfleetDesktopApi; plugins?: readonly unknown[] }) => { start(): Promise<void> }
  createStaticPortsClientPlugin?: (ports: unknown) => unknown
  watch: (source: () => boolean, cb: (value: boolean) => void, options?: { immediate?: boolean }) => unknown
  mountDeskfleet: () => Promise<{ mountDeskfleet: () => Promise<void> }>
  loadAppearanceStore: () => Promise<{ useAppearanceStore: () => { isDark: boolean } }>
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

  const adapter: DeskfleetDesktopApi = { ...showcaseApi, muxChannels: undefined, applications: undefined }
  if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() === "ios") {
      syncIosKeyboardInset(Keyboard)
    }
    if (typeof capacitorBridge.createCapacitorSelectionMenuApi === "function") {
      adapter.selectionMenu = (capacitorBridge.createCapacitorSelectionMenuApi as () => NonNullable<DeskfleetDesktopApi["selectionMenu"]>)()
    }
    if (typeof capacitorBridge.createCapacitorSpeechApi === "function") {
      adapter.speech = (capacitorBridge.createCapacitorSpeechApi as () => NonNullable<DeskfleetDesktopApi["speech"]>)()
    }
    if (capacitorBridge.DeskFleetBridge && typeof (capacitorBridge.DeskFleetBridge as { haptic?: unknown }).haptic === "function") {
      adapter.haptic = kind => {
        void (capacitorBridge.DeskFleetBridge as { haptic: (opts: { kind: "activate" | "tick" }) => Promise<void> }).haptic({ kind })
      }
    }
  }

  if (createClientContainer) {
    const ports = (showcaseApi as { ports?: unknown }).ports
    const clientPlugins = isMobile && createStaticPortsClientPlugin && ports
      ? [createStaticPortsClientPlugin(ports)]
      : []
    const clientContainer = createClientContainer({ api: adapter, plugins: clientPlugins })
    await clientContainer.start()
    configureClient(adapter, clientContainer as never)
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
