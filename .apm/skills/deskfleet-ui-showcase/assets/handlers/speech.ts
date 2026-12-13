import type { SpeechApi, SpeechEvent } from "@deskfleet-repo/packages/client/src/speech.ts"

export function createShowcaseSpeechApi(): SpeechApi {
  const listeners = new Set<(event: SpeechEvent) => void>()
  const activeTimers = new Map<string, ReturnType<typeof setInterval>>()

  const emit = (event: SpeechEvent) => {
    for (const listener of listeners) listener(event)
  }

  return {
    async status() {
      return { supported: true }
    },
    async start(request) {
      const existing = activeTimers.get(request.sessionId)
      if (existing) clearInterval(existing)
      emit({ sessionId: request.sessionId, type: "started" })
      let step = 0
      const timer = setInterval(() => {
        step += 1
        const level = 0.2 + 0.65 * Math.abs(Math.sin(step * 0.7))
        emit({ sessionId: request.sessionId, type: "level", level })
        if (step === 6) {
          emit({
            sessionId: request.sessionId,
            type: "result",
            text: "Check the composer icon alignment in dark and light themes.",
            final: false,
          })
        }
      }, 120)
      activeTimers.set(request.sessionId, timer)
    },
    async stop(sessionId) {
      const timer = activeTimers.get(sessionId)
      if (timer) {
        clearInterval(timer)
        activeTimers.delete(sessionId)
      }
      emit({
        sessionId,
        type: "result",
        text: "Check the composer icon alignment in dark and light themes.",
        final: true,
      })
      emit({ sessionId, type: "ended" })
    },
    async cancel(sessionId) {
      const timer = activeTimers.get(sessionId)
      if (timer) {
        clearInterval(timer)
        activeTimers.delete(sessionId)
      }
      emit({ sessionId, type: "ended" })
    },
    onEvent(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
