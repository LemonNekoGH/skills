import type { PortForward, PortForwardRequest, PortsApi } from "@deskfleet-repo/packages/client/src/ports.ts"
import { SHOWCASE_REMOTE_MACHINE_ID, SHOWCASE_TEAM_ID } from "../fixtures/constants.ts"

export function createShowcasePortsApi(): PortsApi {
  let nextSeq = 3
  const forwards: PortForward[] = [
    {
      id: "fwd-showcase-1",
      target: { teamId: SHOWCASE_TEAM_ID, machineId: SHOWCASE_REMOTE_MACHINE_ID },
      localHost: "127.0.0.1",
      localPort: 5173,
      targetHost: "127.0.0.1",
      targetPort: 5173,
    },
    {
      id: "fwd-showcase-2",
      target: { teamId: SHOWCASE_TEAM_ID, machineId: SHOWCASE_REMOTE_MACHINE_ID },
      localHost: "127.0.0.1",
      localPort: 15432,
      targetHost: "127.0.0.1",
      targetPort: 5432,
    },
  ]

  return {
    async list() {
      return structuredClone(forwards)
    },
    async start(request: PortForwardRequest) {
      const requestedLocal = request.localPort && request.localPort > 0 ? request.localPort : 49150 + nextSeq
      const created: PortForward = {
        id: `fwd-showcase-${nextSeq++}`,
        target: { teamId: request.target.teamId, machineId: request.target.machineId },
        localHost: "127.0.0.1",
        localPort: requestedLocal,
        targetHost: request.targetHost ?? "localhost",
        targetPort: request.targetPort,
      }
      forwards.push(created)
      return structuredClone(created)
    },
    async stop(id: string) {
      const index = forwards.findIndex(item => item.id === id)
      if (index >= 0) forwards.splice(index, 1)
    },
  }
}
