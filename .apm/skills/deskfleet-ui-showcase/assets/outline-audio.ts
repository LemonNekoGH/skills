import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import {
  OUTLINE_SPECTRUM_BINS,
  type OutlineAudioApi,
  type OutlineAudioSpectrumFrame,
} from "@deskfleet-repo/packages/client/src/outline-audio.ts"

function fillSyntheticSpectrumBins(
  bins: Uint8Array,
  sampleRate: number,
  fftSize: number,
  nowMs: number,
  channel: 0 | 1,
): void {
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

export function createSyntheticOutlineAudioApi(initiallyActive: boolean): OutlineAudioApi {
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

// Desktop outline-audio uses getDisplayMedia + Web Audio AnalyserNodes.
// Provide a deterministic synthetic loopback stream so headless browsers render live waveforms.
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
  AnalyserNode.prototype.getByteFrequencyData = function patchedGetByteFreq(
    this: AnalyserNode,
    array: Uint8Array<ArrayBuffer>,
  ) {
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

export function setupShowcaseOutlineAudio(
  platform: DeskfleetDesktopApi["platform"],
  initiallyActive: boolean,
): OutlineAudioApi | undefined {
  if (platform === "web") {
    return createSyntheticOutlineAudioApi(initiallyActive)
  }
  installShowcaseLoopbackAudio()
  return undefined
}
