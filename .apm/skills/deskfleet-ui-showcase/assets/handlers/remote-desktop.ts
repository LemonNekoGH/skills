import type { CentralEvent } from "@deskfleet-repo/packages/client/src/central.ts"
import type { DesktopEvent, IceCandidate } from "@deskfleet-repo/packages/client/src/desktop-media.ts"

interface PeerEntry {
  peer: RTCPeerConnection
  timer: ReturnType<typeof setInterval>
}

export function createShowcaseRemoteDesktopPeers(emitCentral: (event: CentralEvent) => void) {
  const peers = new Map<string, PeerEntry>()

  async function offerPeer(peerId: string, sdp: string): Promise<{ sdp: string }> {
    const peer = new RTCPeerConnection()
    const canvas = document.createElement("canvas")
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext("2d")!
    const state = {
      scrollY: 160,
      lastDeltaX: 0,
      lastDeltaY: 0,
      wheelEvents: 0,
    }
    ;(window as unknown as Record<string, unknown>).__deskfleetShowcaseDesktop = state

    const draw = () => {
      ctx.fillStyle = "#0f172a"
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      ctx.fillStyle = "#1e293b"
      ctx.fillRect(0, 0, canvas.width, 36)
      ctx.fillStyle = "#94a3b8"
      ctx.font = "600 14px -apple-system, BlinkMacSystemFont, sans-serif"
      ctx.fillText("Build Runner us-east · Remote Desktop (1920 × 1080)", 18, 23)
      const now = new Date()
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(performance.now() * 0.005))
      ctx.fillStyle = `rgba(34, 197, 94, ${pulse.toFixed(2)})`
      ctx.beginPath()
      ctx.arc(canvas.width - 178, 18, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = "#e2e8f0"
      ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, monospace"
      ctx.fillText(`LIVE · ${now.toISOString().slice(11, 22)}Z`, canvas.width - 164, 23)

      const winX = 96
      const winY = 68
      const winW = 1088
      const winH = 592
      ctx.fillStyle = "#111827"
      ctx.fillRect(winX, winY, winW, winH)
      ctx.strokeStyle = "#334155"
      ctx.lineWidth = 2
      ctx.strokeRect(winX, winY, winW, winH)

      ctx.fillStyle = "#1f2937"
      ctx.fillRect(winX, winY, winW, 44)
      ctx.fillStyle = "#e2e8f0"
      ctx.font = "600 15px -apple-system, BlinkMacSystemFont, sans-serif"
      ctx.fillText("release-notes.md", winX + 20, winY + 28)

      const badgeText = state.wheelEvents === 0
        ? `Scroll offset: ${Math.round(state.scrollY)} px · Ready`
        : state.lastDeltaY < 0
          ? `Scroll offset: ${Math.round(state.scrollY)} px · Wheel deltaY < 0 (Reversed ↑)`
          : `Scroll offset: ${Math.round(state.scrollY)} px · Wheel deltaY > 0 (Normal ↓)`
      ctx.fillStyle = state.lastDeltaY < 0 ? "#065f46" : state.lastDeltaY > 0 ? "#1e3a8a" : "#334155"
      ctx.fillRect(winX + 180, winY + 8, 460, 28)
      ctx.fillStyle = "#f8fafc"
      ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, monospace"
      ctx.fillText(badgeText, winX + 194, winY + 27)

      ctx.save()
      ctx.beginPath()
      ctx.rect(winX + 2, winY + 45, winW - 20, winH - 47)
      ctx.clip()

      const rowHeight = 46
      for (let i = 1; i <= 40; i += 1) {
        const y = winY + 60 + (i - 1) * rowHeight - state.scrollY
        if (y + rowHeight < winY + 44 || y > winY + winH) continue
        ctx.fillStyle = i % 2 === 0 ? "#1e293b" : "#172033"
        ctx.fillRect(winX + 18, y, winW - 52, rowHeight - 8)
        ctx.fillStyle = "#38bdf8"
        ctx.font = "600 14px ui-monospace, SFMono-Regular, Menlo, monospace"
        ctx.fillText(`#${String(i).padStart(2, "0")}`, winX + 34, y + 24)
        ctx.fillStyle = "#e2e8f0"
        ctx.font = "500 14px -apple-system, BlinkMacSystemFont, sans-serif"
        ctx.fillText(`Remote workspace item ${i} — scroll wheel over stream to move viewport`, winX + 86, y + 24)
      }
      ctx.restore()

      const trackX = winX + winW - 14
      const trackY = winY + 48
      const trackH = winH - 52
      ctx.fillStyle = "#0f172a"
      ctx.fillRect(trackX, trackY, 8, trackH)
      const maxScroll = 800
      const thumbH = 96
      const thumbY = trackY + Math.max(0, Math.min(1, state.scrollY / maxScroll)) * (trackH - thumbH)
      ctx.fillStyle = "#60a5fa"
      ctx.fillRect(trackX, thumbY, 8, thumbH)
    }

    draw()
    const timer = setInterval(draw, 16)
    const stream = canvas.captureStream(60)
    for (const track of stream.getTracks()) {
      peer.addTrack(track, stream)
    }

    peer.ondatachannel = ({ channel }) => {
      channel.onopen = () => {
        channel.send(JSON.stringify({ type: "ready" }))
      }
      channel.onmessage = event => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string
            requestId?: number
            control?: boolean
            deltaX?: number
            deltaY?: number
          }
          if (msg.type === "configure") {
            channel.send(JSON.stringify({ type: "configured", requestId: msg.requestId, control: Boolean(msg.control) }))
          } else if (msg.type === "wheel") {
            const dx = Number(msg.deltaX ?? 0)
            const dy = Number(msg.deltaY ?? 0)
            state.lastDeltaX = dx
            state.lastDeltaY = dy
            state.wheelEvents += 1
            state.scrollY = Math.max(0, Math.min(800, state.scrollY + dy))
            draw()
          }
        } catch {
          // ignore malformed mock events
        }
      }
    }

    peer.onicecandidate = ({ candidate }) => {
      if (!candidate) return
      const json = candidate.toJSON()
      const iceEvent: Omit<Extract<DesktopEvent, { kind: "iceCandidate" }>, "sessionId"> = {
        kind: "iceCandidate",
        candidate: {
          candidate: json.candidate ?? "",
          ...(json.sdpMid != null ? { sdpMid: json.sdpMid } : {}),
          ...(json.sdpMLineIndex != null ? { sdpMlineIndex: json.sdpMLineIndex } : {}),
          ...(json.usernameFragment != null ? { usernameFragment: json.usernameFragment } : {}),
        },
      }
      emitCentral({
        type: "peerEvent",
        peerId,
        event: iceEvent as Omit<DesktopEvent, "sessionId">,
      })
    }

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "closed" || peer.connectionState === "failed") {
        clearInterval(timer)
      }
    }

    peers.set(peerId, { peer, timer })
    await peer.setRemoteDescription({ type: "offer", sdp })
    const answer = await peer.createAnswer()
    await peer.setLocalDescription(answer)
    return { sdp: answer.sdp ?? "" }
  }

  async function candidatePeer(peerId: string, candidate: IceCandidate): Promise<void> {
    const entry = peers.get(peerId)
    if (!entry) return
    await entry.peer.addIceCandidate({
      candidate: candidate.candidate,
      ...(candidate.sdpMid != null ? { sdpMid: candidate.sdpMid } : {}),
      ...(candidate.sdpMlineIndex != null ? { sdpMLineIndex: candidate.sdpMlineIndex } : {}),
      ...(candidate.usernameFragment != null ? { usernameFragment: candidate.usernameFragment } : {}),
    })
  }

  async function closePeer(peerId: string): Promise<void> {
    const entry = peers.get(peerId)
    if (!entry) return
    clearInterval(entry.timer)
    entry.peer.close()
    peers.delete(peerId)
  }

  return { offerPeer, candidatePeer, closePeer }
}
