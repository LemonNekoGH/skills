import {
  DEFAULT_APPEARANCE_SETTINGS,
  type AppearanceApi,
  type AppearanceSettings,
} from "@deskfleet-repo/packages/client/src/appearance.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import { DEFAULT_LOCALE, isAppLocale, type AppLocale } from "@deskfleet-repo/packages/client/src/i18n.ts"
import { SHOWCASE_SESSION_ID } from "./fixtures/constants.ts"

export interface ShowcaseRuntimeOptions {
  theme: AppearanceSettings["theme"]
  platform: DeskfleetDesktopApi["platform"]
  locale: AppLocale
  localeOverride?: AppLocale
  mobile: boolean
  offline: boolean
  emptyCatalog: boolean
  onboarding: boolean
  route: string | null
  dynamicHue: boolean
  outlineAudio: boolean
  outlineAudioRgb: boolean
  outlineAudioMaxWidth: number
  outlineAudioDecayMs: number
  workspaceAgent: boolean | null
}

function flag(params: URLSearchParams, key: string): boolean {
  const value = params.get(key)
  return value === "1" || value === "true"
}

function triFlag(params: URLSearchParams, key: string): boolean | null {
  const value = params.get(key)
  if (value === "1" || value === "true") return true
  if (value === "0" || value === "false") return false
  return null
}

export function parseShowcaseRuntimeOptions(
  defaultPlatform: DeskfleetDesktopApi["platform"] = "darwin",
  search = typeof window !== "undefined" ? window.location.search : "",
): ShowcaseRuntimeOptions {
  const params = new URLSearchParams(search)
  const themeParam = params.get("theme")
  const theme: AppearanceSettings["theme"] =
    themeParam === "light" || themeParam === "dark" || themeParam === "system" ? themeParam : "dark"

  const platformParam = params.get("platform")
  const platform: DeskfleetDesktopApi["platform"] =
    platformParam === "darwin" || platformParam === "win32" || platformParam === "linux" || platformParam === "web"
      ? platformParam
      : defaultPlatform

  const rawLocale = params.get("locale")
  const localeOverride = rawLocale && isAppLocale(rawLocale) ? rawLocale : undefined

  const maxWidth = Number(params.get("outlineAudioMaxWidth"))
  const decayMs = Number(params.get("outlineAudioDecayMs"))

  return {
    theme,
    platform,
    locale: localeOverride ?? DEFAULT_LOCALE,
    localeOverride,
    mobile: flag(params, "mobile"),
    offline: flag(params, "offline"),
    emptyCatalog: flag(params, "emptyCatalog"),
    onboarding: flag(params, "onboarding"),
    route: params.get("route"),
    dynamicHue: flag(params, "dynamicHue"),
    outlineAudio: flag(params, "outlineAudio"),
    outlineAudioRgb: flag(params, "outlineAudioRgb"),
    outlineAudioMaxWidth: Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : DEFAULT_APPEARANCE_SETTINGS.outlineAudioMaxWidth,
    outlineAudioDecayMs: Number.isFinite(decayMs) && decayMs > 0 ? decayMs : DEFAULT_APPEARANCE_SETTINGS.outlineAudioDecayMs,
    workspaceAgent: triFlag(params, "workspaceAgent"),
  }
}

export function applyShowcaseBrowserEnvironment(
  options: ShowcaseRuntimeOptions,
  defaultSessionId = SHOWCASE_SESSION_ID,
): void {
  if (typeof window === "undefined") return

  if (options.workspaceAgent !== null) {
    window.localStorage.setItem("deskfleet.workspace-agent.enabled", String(options.workspaceAgent))
  }
  if (options.emptyCatalog) {
    window.localStorage.removeItem("deskfleet.skipped-first-task-guides")
  }
  window.localStorage.setItem("deskfleet.notifications-onboarding-complete", "true")

  const hash = window.location.hash
  if (options.emptyCatalog && (!hash || hash === "#")) {
    window.location.hash = "#/"
  } else if (!options.emptyCatalog && options.route !== "new" && (!hash || hash === "#" || hash === "#/")) {
    window.location.hash = `#/sessions/${defaultSessionId}`
  }
}

export function createShowcaseAppearanceApi(options: ShowcaseRuntimeOptions): AppearanceApi {
  let current: AppearanceSettings = {
    ...DEFAULT_APPEARANCE_SETTINGS,
    theme: options.theme,
    language: options.localeOverride ?? DEFAULT_APPEARANCE_SETTINGS.language,
    themeHueDynamic: options.dynamicHue,
    outlineAudio: options.outlineAudio,
    outlineAudioRgb: options.outlineAudioRgb,
    outlineAudioMaxWidth: options.outlineAudioMaxWidth,
    outlineAudioDecayMs: options.outlineAudioDecayMs,
  }
  const listeners = new Set<(settings: AppearanceSettings) => void>()

  return {
    get: async () => ({ ...current }),
    set: async settings => {
      current = { ...settings }
      for (const listener of listeners) listener({ ...current })
      return { ...current }
    },
    onChanged: listener => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
