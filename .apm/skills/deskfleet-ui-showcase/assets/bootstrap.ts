import { DEFAULT_APPEARANCE_SETTINGS, type AppearanceSettings } from "@deskfleet-repo/packages/client/src/appearance.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import { DEFAULT_LOCALE } from "@deskfleet-repo/packages/client/src/i18n.ts"
import { OUTLINE_SPECTRUM_BINS, type OutlineAudioApi, type OutlineAudioSpectrumFrame } from "@deskfleet-repo/packages/client/src/outline-audio.ts"
import { createDevShowcaseDesktopApi } from "./dev-showcase.ts"

const params = new URLSearchParams(window.location.search)
const themeParam = params.get("theme")
const theme = themeParam === "light" || themeParam === "dark" || themeParam === "system" ? themeParam : "dark"

const dynamicHue = params.get("dynamicHue") === "1" || params.get("dynamicHue") === "true"
const mobileBottomBar = params.get("mobileBottomBar") === "1" || params.get("mobileBottomBar") === "true"
const mobileParam = params.get("mobile") === "1" || params.get("mobile") === "true"
const outlineAudioEnabled = params.get("outlineAudio") === "1" || params.get("outlineAudio") === "true"
const outlineAudioRgb = params.get("outlineAudioRgb") === "1" || params.get("outlineAudioRgb") === "true"
const localeParam = params.get("locale")
const locale = localeParam || DEFAULT_LOCALE

const workspaceAgentParam = params.get("workspaceAgent")
if (workspaceAgentParam === "1" || workspaceAgentParam === "true") {
  window.localStorage.setItem("deskfleet.workspace-agent.enabled", "true")
} else if (workspaceAgentParam === "0" || workspaceAgentParam === "false") {
  window.localStorage.setItem("deskfleet.workspace-agent.enabled", "false")
}

if (params.get("emptyCatalog") === "1" || params.get("emptyCatalog") === "true") {
  window.localStorage.removeItem("deskfleet.skipped-first-task-guides")
}
window.localStorage.setItem("deskfleet.notifications-onboarding-complete", "true")

const platformParam = params.get("platform")
const platform: DeskfleetDesktopApi["platform"] =
  platformParam === "darwin" || platformParam === "win32" || platformParam === "linux" || platformParam === "web"
    ? platformParam
    : "darwin"

let currentAppearance: AppearanceSettings = {
  ...DEFAULT_APPEARANCE_SETTINGS,
  theme,
  language: localeParam ? (localeParam as AppearanceSettings["language"]) : DEFAULT_APPEARANCE_SETTINGS.language,
  themeHueDynamic: dynamicHue,
  ...(mobileBottomBar ? { mobileBottomBar: true } : {}),
  outlineAudio: outlineAudioEnabled,
  outlineAudioRgb,
  outlineAudioMaxWidth: Number(params.get("outlineAudioMaxWidth") || DEFAULT_APPEARANCE_SETTINGS.outlineAudioMaxWidth),
  outlineAudioDecayMs: Number(params.get("outlineAudioDecayMs") || DEFAULT_APPEARANCE_SETTINGS.outlineAudioDecayMs),
} as AppearanceSettings

function fillSyntheticSpectrumBins(bins: Uint8Array, sampleRate: number, fftSize: number, nowMs: number, channel: 0 | 1): void {
  const t = nowMs * 0.001
  const beat = (t * 122) / 60
  const kickPhase = beat % 1
  const kick = kickPhase < 0.22 ? Math.sin((kickPhase / 0.22) * Math.PI) : 0
  const snarePhase = (beat + 0.5) % 1
  const snare = snarePhase < 0.16 ? Math.sin((snarePhase / 0.16) * Math.PI) : 0
  const hatPhase = (beat * 2) % 1
  const hat = hatPhase < 0.14 ? Math.sin((hatPhase / 0.14) * Math.PI) : 0

  const arpFreq = channel === 0
    ? 320 + 260 * (0.5 + 0.5 * Math.sin(t * 2.1)) + 180 * (0.5 + 0.5 * Math.sin(t * 5.3))
    : 360 + 260 * (0.5 + 0.5 * Math.cos(t * 1.9)) + 160 * (0.5 + 0.5 * Math.sin(t * 4.7 + 0.8))
  const chPhase = channel * 0.9

  for (let bin = 0; bin < bins.length; bin++) {
    const hz = (bin * sampleRate) / fftSize
    if (hz < 50) {
      bins[bin] = 0
      continue
    }
    const bass = kick * Math.exp(-(((hz - 105) / 65) ** 2)) * 0.95
    const body = snare * Math.exp(-(((hz - 420) / 220) ** 2)) * 0.65
    const melody = Math.exp(-(((hz - arpFreq) / 140) ** 2)) * (0.55 + 0.35 * Math.sin(t * 3.4 + chPhase))
    const shimmer = hat * Math.exp(-(((hz - 1750) / 520) ** 2)) * 0.72
    const ripple = Math.max(0, Math.sin(bin * 0.14 - t * 6.5 + chPhase)) * 0.24
    const amp = Math.min(1, bass + body + melody + shimmer + ripple)
    bins[bin] = amp < 0.04 ? 0 : Math.min(255, Math.round(90 + amp * 165))
  }
}

function createSyntheticOutlineAudioApi(initiallyActive: boolean): OutlineAudioApi {
  let active = initiallyActive
  let timer: number | undefined
  const spectrumListeners = new Set<(frame: OutlineAudioSpectrumFrame) => void>()
  const stoppedListeners = new Set<() => void>()
  const bins = new Uint8Array(OUTLINE_SPECTRUM_BINS * 2)
  const leftView = bins.subarray(0, OUTLINE_SPECTRUM_BINS)
  const rightView = bins.subarray(OUTLINE_SPECTRUM_BINS, OUTLINE_SPECTRUM_BINS * 2)
  const sampleRate = 48_000
  const fftSize = 4096

  function startPump(): void {
    if (timer !== undefined) return
    const tick = () => {
      if (!active) {
        timer = undefined
        return
      }
      if (!document.hidden && spectrumListeners.size > 0) {
        const now = performance.now()
        fillSyntheticSpectrumBins(leftView, sampleRate, fftSize, now, 0)
        fillSyntheticSpectrumBins(rightView, sampleRate, fftSize, now, 1)
        for (const listener of spectrumListeners) {
          listener({ sampleRate, bins })
        }
      }
      timer = requestAnimationFrame(tick)
    }
    timer = requestAnimationFrame(tick)
  }

  function stopPump(): void {
    if (timer !== undefined) {
      cancelAnimationFrame(timer)
      timer = undefined
    }
  }

  return {
    async status() {
      return { supported: true, active }
    },
    async start() {
      active = true
      startPump()
      return true
    },
    async stop() {
      active = false
      stopPump()
    },
    onSpectrum(listener) {
      spectrumListeners.add(listener)
      if (active) startPump()
      return () => {
        spectrumListeners.delete(listener)
        if (spectrumListeners.size === 0) stopPump()
      }
    },
    onStopped(listener) {
      stoppedListeners.add(listener)
      return () => { stoppedListeners.delete(listener) }
    },
  }
}

// In desktop showcase mode, provide a deterministic loopback stream via getDisplayMedia
// and feed synthetic musical spectrum data into the AnalyserNodes when headless audio hardware is absent.
function installShowcaseLoopbackAudio(): void {
  if (typeof navigator === "undefined" || typeof AudioContext === "undefined") return
  let synthCtx: AudioContext | undefined
  let analyserChannel = 0
  const taggedAnalysers = new WeakMap<AnalyserNode, 0 | 1>()

  const originalCreateAnalyser = AudioContext.prototype.createAnalyser
  AudioContext.prototype.createAnalyser = function patchedCreateAnalyser(this: AudioContext) {
    const node = originalCreateAnalyser.call(this)
    const ch = (analyserChannel++ % 2) as 0 | 1
    taggedAnalysers.set(node, ch)
    return node
  }

  const originalGetByteFreq = AnalyserNode.prototype.getByteFrequencyData
  AnalyserNode.prototype.getByteFrequencyData = function patchedGetByteFreq(this: AnalyserNode, array: Uint8Array<ArrayBuffer>) {
    const ch = taggedAnalysers.get(this)
    if (ch !== undefined) {
      fillSyntheticSpectrumBins(array, this.context.sampleRate || 48_000, this.fftSize || 4096, performance.now(), ch)
      return
    }
    originalGetByteFreq.call(this, array)
  }

  const mediaDevices = navigator.mediaDevices ?? ({} as MediaDevices)
  const getDisplayMedia = async (): Promise<MediaStream> => {
    if (!synthCtx || synthCtx.state === "closed") synthCtx = new AudioContext()
    void synthCtx.resume()
    const dest = synthCtx.createMediaStreamDestination()
    const osc = synthCtx.createOscillator()
    const gain = synthCtx.createGain()
    gain.gain.value = 0.001
    osc.connect(gain)
    gain.connect(dest)
    osc.start()
    return dest.stream
  }

  try {
    Object.defineProperty(mediaDevices, "getDisplayMedia", {
      value: getDisplayMedia,
      configurable: true,
      writable: true,
    })
    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, "mediaDevices", {
        value: mediaDevices,
        configurable: true,
      })
    }
  } catch {
    // ignore if non-configurable
  }
}

if (platform !== "web") {
  installShowcaseLoopbackAudio()
}

const outlineAudio = platform === "web"
  ? createSyntheticOutlineAudioApi(currentAppearance.outlineAudio)
  : undefined

const appearanceListeners = new Set<(settings: AppearanceSettings) => void>()

const showcaseApi = createDevShowcaseDesktopApi({
  platform,
  ...(mobileParam ? { mobile: true } : {}),
  locale,
  ...(outlineAudio ? { outlineAudio } : {}),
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

Object.defineProperty(window, "deskfleet", {
  value: {
    ...showcaseApi,
    ...(outlineAudio ? { outlineAudio } : {}),
    googleTag: { send: async () => {} },
  },
  configurable: true,
  writable: true,
})
