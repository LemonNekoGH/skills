import type { McpServerConfig } from "@deskfleet-repo/packages/protocol/src/mcp-servers.ts"
import type {
  AgentProviderConfig,
  AgentProviderInput,
  AgentProviderSettings,
  ProviderMcpServerDiscovery,
  ProviderWorkspaceDiscovery,
} from "@deskfleet-repo/packages/protocol/src/provider.ts"
import type { ScheduleInput, ScheduleRun, ScheduledTask } from "@deskfleet-repo/packages/protocol/src/schedule.ts"
import type { SystemStatus } from "@deskfleet-repo/packages/protocol/src/system.ts"
import {
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_REMOTE_MACHINE_ID,
  SHOWCASE_SESSION_ID,
  SHOWCASE_TEAM_ID,
  SHOWCASE_VERSION,
} from "../fixtures/constants.ts"
import {
  promptForShowcaseMachine,
  SHOWCASE_RUNNER_INITIAL_OUTPUT,
  SHOWCASE_TERMINAL_OUTPUT,
} from "../fixtures/terminals.ts"
import type { ShowcaseState } from "./state.ts"

export function createShowcaseMachineRpcHandler(
  store: ShowcaseState,
  handleAgentMethod: (machineId: string, method: string, params: unknown) => Promise<unknown>,
) {
  let systemSampleStep = 0

  return async function handleRpc<T>(machineId: string, method: string, params: unknown): Promise<T> {
    if (method.startsWith("_deskfleet/")) {
      return await handleAgentMethod(machineId, method, params) as T
    }
    const record = (params && typeof params === "object" ? params : {}) as Record<string, unknown>

    switch (method) {
      case "terminalList":
        return structuredClone(store.terminalsForMachine(machineId)) as unknown as T
      case "terminalDial": {
        const machineTerminals = store.terminalsForMachine(machineId)
        const terminalId = typeof record.terminalId === "string" ? record.terminalId : `term-${Date.now()}`
        let found = machineTerminals.find(item => item.id === terminalId)
        if (!found) {
          const worktreeId = typeof record.worktreeId === "string" ? record.worktreeId : undefined
          const defaultCwd = machineId === SHOWCASE_REMOTE_MACHINE_ID ? "/srv/deskfleet/release-pipeline" : "/workspace/deskfleet"
          found = {
            id: terminalId,
            title: "zsh",
            cwd: typeof record.cwd === "string" ? record.cwd : defaultCwd,
            ...(worktreeId ? { worktreeId } : {}),
            cols: typeof record.cols === "number" ? record.cols : 80,
            rows: typeof record.rows === "number" ? record.rows : 24,
            status: "running",
            createdAt: new Date().toISOString(),
          }
          machineTerminals.push(found)
          const initialBanner = machineId === SHOWCASE_REMOTE_MACHINE_ID
            ? SHOWCASE_RUNNER_INITIAL_OUTPUT
            : `${SHOWCASE_TERMINAL_OUTPUT}${promptForShowcaseMachine(machineId)}`
          store.terminalTranscripts.set(terminalId, initialBanner)
        }
        return structuredClone(found) as unknown as T
      }
      case "terminalHangup": {
        const machineTerminals = store.terminalsForMachine(machineId)
        const idx = machineTerminals.findIndex(item => item.id === record.terminalId)
        if (idx >= 0) machineTerminals.splice(idx, 1)
        if (typeof record.terminalId === "string") store.terminalTranscripts.delete(record.terminalId)
        return null as unknown as T
      }
      case "scheduleList":
        return structuredClone(store.schedules[machineId] ?? []) as unknown as T
      case "scheduleCreate": {
        const schedule = record.schedule as ScheduleInput
        const now = new Date().toISOString()
        const created: ScheduledTask = {
          ...schedule,
          id: `sched-${Date.now()}`,
          createdAt: now,
          updatedAt: now,
          runs: [],
        }
        store.schedules[machineId] ??= []
        store.schedules[machineId]!.unshift(created)
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId })
        return structuredClone(created) as unknown as T
      }
      case "scheduleUpdate": {
        const list = store.schedules[machineId] ?? []
        const target = list.find(item => item.id === record.scheduleId)
        if (target && record.changes && typeof record.changes === "object") {
          Object.assign(target, record.changes, { updatedAt: new Date().toISOString() })
        }
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId })
        return structuredClone(target ?? list[0]) as unknown as T
      }
      case "scheduleDelete": {
        store.schedules[machineId] = (store.schedules[machineId] ?? []).filter(item => item.id !== record.scheduleId)
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId })
        return null as unknown as T
      }
      case "scheduleRun": {
        const now = new Date().toISOString()
        const run: ScheduleRun = {
          id: `run-${Date.now()}`,
          state: "running",
          scheduledFor: now,
          startedAt: now,
          sessionId: SHOWCASE_SESSION_ID,
        }
        return run as unknown as T
      }
      case "providerList":
        return structuredClone(store.providerState) as unknown as T
      case "providerCreate": {
        const input = record.provider as AgentProviderInput
        const created: AgentProviderConfig = { ...input, id: `${input.template}-${Date.now()}` }
        store.providerState.providers.push(created)
        return structuredClone(created) as unknown as T
      }
      case "providerUpdate": {
        const target = store.providerState.providers.find(item => item.id === record.providerId)
        if (target && record.changes && typeof record.changes === "object") {
          Object.assign(target, record.changes as AgentProviderSettings)
        }
        return structuredClone(target ?? store.providerState.providers[0]!) as unknown as T
      }
      case "providerRemove":
        store.providerState.providers = store.providerState.providers.filter(item => item.id !== record.providerId)
        return null as unknown as T
      case "providerProbe":
        return {
          status: "found",
          binaryPath: "/opt/homebrew/bin/claude",
          version: "1.0.24",
          auth: "authenticated",
          installable: false,
          loginAvailable: true,
        } as unknown as T
      case "providerTest":
        return { agentName: "Claude Code (Showcase)" } as unknown as T
      case "providerDiscoverWorkspaces": {
        const result: ProviderWorkspaceDiscovery = {
          supported: true,
          candidates: [
            { name: "deskfleet", path: "/workspace/deskfleet", source: "claude-code" },
            { name: "cloud-runtime", path: "/workspace/cloud-runtime", source: "claude-code" },
          ],
          warnings: [],
        }
        return result as unknown as T
      }
      case "providerDiscoverMcpServers": {
        const result: ProviderMcpServerDiscovery = {
          supported: true,
          candidates: [],
          warnings: [],
        }
        return result as unknown as T
      }
      case "mcpServerList":
        return { revision: "rev-mcp-1", servers: structuredClone(store.mcpServers) } as unknown as T
      case "mcpServerCreate": {
        const input = record.server as Omit<McpServerConfig, "id">
        const created = { ...input, id: `mcp-${Date.now()}` } as McpServerConfig
        store.mcpServers.push(created)
        return structuredClone(created) as unknown as T
      }
      case "mcpServerUpdate": {
        const target = store.mcpServers.find(item => item.id === record.serverId)
        if (target && record.changes && typeof record.changes === "object") {
          Object.assign(target, record.changes)
        }
        return structuredClone(target ?? store.mcpServers[0]!) as unknown as T
      }
      case "mcpServerRemove": {
        const index = store.mcpServers.findIndex(item => item.id === record.serverId)
        if (index >= 0) store.mcpServers.splice(index, 1)
        return null as unknown as T
      }
      case "systemStatus": {
        const step = ++systemSampleStep
        const isLocal = machineId === SHOWCASE_LOCAL_MACHINE_ID
        const cpuWave = isLocal ? 24.5 + 6.8 * Math.sin(step * 0.65) : 41.2 + 10.4 * Math.sin(step * 0.75)
        const memUsedGiB = isLocal ? 18.4 + 0.35 * Math.cos(step * 0.45) : 26.8 + 0.65 * Math.sin(step * 0.5)
        const status: SystemStatus = {
          sampledAt: Date.now(),
          cpuUsagePercent: Math.round(cpuWave * 10) / 10,
          memoryUsedBytes: Math.round(memUsedGiB * 1024 ** 3),
          memoryTotalBytes: (isLocal ? 36 : 64) * 1024 ** 3,
          swapUsedBytes: isLocal ? 512 * 1024 ** 2 : 0,
          swapTotalBytes: isLocal ? 8 * 1024 ** 3 : 0,
          cpuModel: isLocal ? "Apple M3 Max" : "AMD EPYC 9R14 16-Core Processor",
          logicalCpuCount: isLocal ? 14 : 16,
          os: isLocal ? "macOS 15.4" : "Ubuntu 24.04.2 LTS",
          arch: isLocal ? "arm64" : "x86_64",
          uptimeSeconds: (isLocal ? 184_320 : 612_900) + step * 2,
          daemonVersion: SHOWCASE_VERSION,
          ...(isLocal ? { battery: { percent: 84, state: "charging" } } : {}),
        }
        return status as unknown as T
      }
      case "capabilities":
        return {
          audio: false,
          displays: [
            { id: 1, width: 1920, height: 1080, refreshRateHz: 60, codecs: ["av1", "h265", "h264"] },
            { id: 2, width: 2560, height: 1440, refreshRateHz: 120, codecs: ["av1", "h265", "h264"] },
          ],
        } as unknown as T
      case "directoryList":
        return {
          path: typeof record.path === "string" ? record.path : "/workspace",
          parentPath: "/",
          entries: [
            { name: "deskfleet", path: "/workspace/deskfleet" },
            { name: "cloud-runtime", path: "/workspace/cloud-runtime" },
          ],
        } as unknown as T
      case "workspaceCreate": {
        const catalog = store.catalogs[machineId] ?? store.catalogs[SHOWCASE_LOCAL_MACHINE_ID]!
        const workspaceId = String(100 + catalog.workspaces.length + 1)
        const created = {
          id: workspaceId,
          name: String(record.name ?? "new-workspace"),
          worktrees: [{
            id: `wt-${Date.now()}`,
            workspaceId,
            directories: Array.isArray(record.directories) ? record.directories as { path: string }[] : [{ path: "/workspace/new" }],
          }],
        }
        catalog.workspaces.push(created)
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId })
        return structuredClone(created) as unknown as T
      }
      default:
        return null as unknown as T
    }
  }
}
