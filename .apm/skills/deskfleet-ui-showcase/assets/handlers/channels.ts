import type { LocalChannelsApi } from "@deskfleet-repo/packages/client/src/local-channels.ts"
import { promptForShowcaseMachine, SHOWCASE_TERMINAL_OUTPUT } from "../fixtures/terminals.ts"
import type { ShowcaseState } from "./state.ts"

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function createShowcaseChannelsApi(
  store: ShowcaseState,
  handleAgentMethod: (machineId: string, method: string, params: unknown) => Promise<unknown>,
): LocalChannelsApi {
  return {
    async open(options) {
      store.openChannels.set(options.connectionId, { ...options, buffer: "" })
    },
    async send(connectionId, data) {
      const channel = store.openChannels.get(connectionId)
      if (!channel) return
      const chunk = typeof data === "string" ? data : new TextDecoder().decode(data)

      if (channel.purpose === "terminal") {
        const message = JSON.parse(chunk) as { id?: number | string; method?: string; params?: Record<string, unknown> }
        const emitTerminal = (payload: unknown) => {
          const text = JSON.stringify(payload)
          for (const listener of store.channelListeners) listener({ connectionId, kind: "message", data: text })
        }
        if (message.method && message.id !== undefined) {
          const termId = typeof message.params?.sessionId === "string" ? message.params.sessionId : "term-1"
          const term = store.findTerminal(termId, channel.machineId)
          const prompt = promptForShowcaseMachine(channel.machineId)
          if (message.method === "attach") {
            const transcript = store.terminalTranscripts.get(term.id) ?? `${SHOWCASE_TERMINAL_OUTPUT}${prompt}`
            emitTerminal({ id: message.id, result: structuredClone(term) })
            const output = encodeBase64Utf8(transcript)
            queueMicrotask(() => {
              emitTerminal({ event: { kind: "output", sessionId: term.id, data: output, offset: transcript.length } })
              emitTerminal({ event: { kind: "ready", sessionId: term.id } })
            })
          } else if (message.method === "input" && typeof message.params?.data === "string") {
            const rawBytes = Uint8Array.from(atob(message.params.data), ch => ch.charCodeAt(0))
            const decoded = new TextDecoder().decode(rawBytes)
            // Strip bracketed paste markers when echoing in the mock shell.
            const cleaned = decoded.replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "")
            const echoed = cleaned
              .replaceAll("\r\n", `\r\n${prompt}`)
              .replaceAll("\r", `\r\n${prompt}`)
              .replaceAll("\n", "\r\n")
              .replaceAll("\x7f", "\b \b")
            const prev = store.terminalTranscripts.get(term.id) ?? ""
            const next = prev + echoed
            store.terminalTranscripts.set(term.id, next)
            emitTerminal({ id: message.id, result: null })
            if (echoed) {
              queueMicrotask(() => {
                emitTerminal({ event: { kind: "output", sessionId: term.id, data: encodeBase64Utf8(echoed), offset: next.length } })
              })
            }
          } else if (message.method === "resize") {
            if (typeof message.params?.cols === "number") term.cols = message.params.cols
            if (typeof message.params?.rows === "number") term.rows = message.params.rows
            emitTerminal({ id: message.id, result: null })
          } else {
            emitTerminal({ id: message.id, result: null })
          }
        }
        return
      }

      channel.buffer += chunk
      const lines = channel.buffer.split("\n")
      channel.buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        const message = JSON.parse(line) as { id?: number | string; method?: string; params?: Record<string, unknown> }
        if (message.method && message.id !== undefined) {
          try {
            const result = await handleAgentMethod(channel.machineId, message.method, message.params)
            store.emitChannelMessage(connectionId, { jsonrpc: "2.0", id: message.id, result })
          } catch (error) {
            store.emitChannelMessage(connectionId, {
              jsonrpc: "2.0",
              id: message.id,
              error: { code: -32000, message: error instanceof Error ? error.message : String(error) },
            })
          }
        }
      }
    },
    async close(connectionId) {
      store.openChannels.delete(connectionId)
    },
    onEvent(listener) {
      store.channelListeners.add(listener)
      return () => { store.channelListeners.delete(listener) }
    },
  }
}
