import type { CreateElicitationResponse } from "@agentclientprotocol/sdk/unstable"
import type { AgentConfiguration, AgentQuotaItem } from "@deskfleet-repo/packages/protocol/src/agent-configuration.ts"
import type { AgentInput, AgentReceipt, AgentSnapshot } from "@deskfleet-repo/packages/protocol/src/agent.ts"
import type { ComposerReferenceCandidate, ComposerReferenceResult } from "@deskfleet-repo/packages/protocol/src/composer-reference.ts"
import type { GitDiffRequest } from "@deskfleet-repo/packages/protocol/src/git.ts"
import type { SessionDefaultsUpdate } from "@deskfleet-repo/packages/protocol/src/session-defaults.ts"
import {
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_SECONDARY_WORKSPACE_ID,
  SHOWCASE_SESSION_ID,
  SHOWCASE_TEAM_ID,
  SHOWCASE_WORKSPACE_ID,
} from "../fixtures/constants.ts"
import {
  createShowcaseConfiguration,
  createShowcaseGitDiff,
  SHOWCASE_CONFIG_OPTIONS,
  SHOWCASE_GIT_BASE_STATUS,
  SHOWCASE_GIT_BRANCHES,
  SHOWCASE_GIT_PREPARATION,
  SHOWCASE_GIT_STATUS,
} from "../fixtures/fleet.ts"
import { createShowcaseSuperAgentSnapshot } from "../fixtures/super-agent.ts"
import type { SessionRecordState, ShowcaseState } from "./state.ts"

const SHOWCASE_REFERENCE_FILES = [
  "packages/components/src/views/SessionView.vue",
  "packages/components/src/components/session/SessionStickyHeader.vue",
  "packages/components/src/styles.css",
  "docs/guide/preview-guide.md",
] as const

export function createShowcaseAgentHandler(store: ShowcaseState) {
  let createdSessionSeq = 0

  function applyConfigSelection(state: SessionRecordState, params: Record<string, unknown>): AgentConfiguration {
    for (const option of state.configOptions) {
      if (option.id === "model" && typeof params.model === "string" && option.type === "select") option.currentValue = params.model
      if (option.id === "reasoning_effort" && typeof params.reasoningEffort === "string" && option.type === "select") option.currentValue = params.reasoningEffort
      if (option.id === "mode" && typeof params.mode === "string" && option.type === "select") option.currentValue = params.mode
      if (params.configValues && typeof params.configValues === "object" && !Array.isArray(params.configValues)) {
        const nextValue = (params.configValues as Record<string, unknown>)[option.id]
        if (typeof nextValue === "string" && option.type === "select") option.currentValue = nextValue
        if (typeof nextValue === "boolean" && option.type === "boolean") option.currentValue = nextValue
      }
    }
    state.configuration = createShowcaseConfiguration(state.snapshot.session.provider, state.configOptions)
    return structuredClone(state.configuration)
  }

  return async function handleAgentMethod(machineId: string, method: string, rawParams: unknown): Promise<unknown> {
    const params = (rawParams && typeof rawParams === "object" ? rawParams : {}) as Record<string, unknown>
    const sessionId = typeof params.sessionId === "string" ? params.sessionId : SHOWCASE_SESSION_ID
    const state = store.sessions.get(sessionId)

    switch (method) {
      case "initialize":
        return { protocolVersion: 1, agentCapabilities: { loadSession: true } }
      case "_deskfleet/agent/configuration": {
        const providerId = typeof params.provider === "string" ? params.provider : "claude-code"
        return createShowcaseConfiguration(providerId)
      }
      case "_deskfleet/agent/usage": {
        const now = Date.now()
        const items: AgentQuotaItem[] = [
          { id: "session-5h", label: "5-hour window", remaining: 0.78, resetsAt: new Date(now + 2.5 * 3_600_000).toISOString() },
          { id: "weekly", label: "Weekly allowance", remaining: 0.86, resetsAt: new Date(now + 4 * 86_400_000).toISOString() },
        ]
        return items
      }
      case "_deskfleet/session-defaults/get":
        return structuredClone(store.sessionDefaults)
      case "_deskfleet/session-defaults/set": {
        const update = params as SessionDefaultsUpdate
        for (const key of ["coordinator", "executor", "permissionMode", "toolApproval"] as const) {
          if (!Object.hasOwn(update, key) || update[key] === undefined) continue
          if (update[key] === null) delete store.sessionDefaults.defaults[key]
          else (store.sessionDefaults.defaults as Record<string, unknown>)[key] = structuredClone(update[key])
        }
        return structuredClone(store.sessionDefaults)
      }
      case "_deskfleet/session-defaults/coordinator-options":
        return {
          models: [
            { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", reasoningEfforts: ["low", "medium", "high"], defaultReasoningEffort: "high" },
            { id: "claude-opus-4-5", name: "Claude Opus 4.5", reasoningEfforts: ["medium", "high"], defaultReasoningEffort: "high" },
            { id: "gpt-5.2-codex", name: "GPT-5.2 Codex", reasoningEfforts: ["low", "medium", "high"], defaultReasoningEffort: "medium" },
          ],
          defaultModel: "claude-sonnet-4-5",
          defaultReasoningEfforts: ["low", "medium", "high"],
        }
      case "_deskfleet/session/configuration":
        return structuredClone((state ?? store.sessions.get(SHOWCASE_SESSION_ID))?.configuration ?? createShowcaseConfiguration())
      case "_deskfleet/session/configure":
        return state ? applyConfigSelection(state, params) : createShowcaseConfiguration()
      case "_deskfleet/session/switch-agent": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        const providerId = typeof params.provider === "string" ? params.provider : state.snapshot.session.provider
        state.snapshot.session.provider = providerId
        applyConfigSelection(state, {})
        return structuredClone(state.snapshot)
      }
      case "_deskfleet/session/list":
        return [...store.sessions.values()]
          .filter(item => item.machineId === machineId)
          .map(item => structuredClone(item.snapshot.session))
      case "_deskfleet/session/create": {
        const now = new Date().toISOString()
        const newId = `90${++createdSessionSeq}`
        const workspaceId = typeof params.workspaceId === "string" && params.workspaceId ? params.workspaceId : undefined
        const providerId = typeof params.provider === "string" ? params.provider : "claude-code"
        const context = params.context === "worktree" ? "worktree" : "directory"
        const title = typeof params.title === "string" && params.title.trim() ? params.title.trim() : "New session"
        const deferStartup = params.deferStartup === true
        const catalog = store.catalogs[machineId] ?? store.catalogs[SHOWCASE_LOCAL_MACHINE_ID]!
        catalog.sessionIds.unshift(newId)
        const workspace = workspaceId ? catalog.workspaces.find(item => item.id === workspaceId) : undefined
        if (workspace) {
          workspace.worktrees.push({
            id: `wt-${newId}`,
            sessionId: newId,
            workspaceId: workspace.id,
            directories: [{ path: "/workspace/deskfleet" }],
          })
        }
        const initialSnapshot: AgentSnapshot = {
          session: {
            id: newId,
            ...(workspaceId ? { workspaceId } : {}),
            title,
            provider: providerId,
            context,
            lifecycle: deferStartup ? "provisioning" : "ready",
            archiveState: "active",
            capabilities: { steering: true, resume: true, fork: true, additionalDirectories: true },
            lastEventSeq: "0",
            createdAt: now,
            updatedAt: now,
          },
          runs: deferStartup ? [] : [{ generation: 1, sessionId: newId, state: "starting", startedAt: now }],
          turns: [],
          inputs: [],
          permissions: [],
          elicitations: [],
        }
        const record: SessionRecordState = {
          machineId,
          snapshot: initialSnapshot,
          events: [],
          configuration: createShowcaseConfiguration(providerId),
          configOptions: structuredClone(SHOWCASE_CONFIG_OPTIONS),
        }
        applyConfigSelection(record, params)
        store.sessions.set(newId, record)
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId, sessionId: newId })
        if (!deferStartup) {
          await new Promise(resolve => setTimeout(resolve, 600))
          return structuredClone(record.snapshot)
        }
        setTimeout(() => {
          if (store.stoppedSessions.has(newId)) return
          const createdAt = new Date().toISOString()
          record.snapshot.session.lifecycle = "ready"
          store.appendSessionEvent(record, {
            sessionId: newId,
            kind: "session",
            createdAt,
            payload: structuredClone(record.snapshot.session),
          })
          const startingRun = {
            generation: 1,
            sessionId: newId,
            state: "starting" as const,
            startedAt: createdAt,
          }
          record.snapshot.runs = [startingRun]
          store.appendSessionEvent(record, {
            sessionId: newId,
            kind: "run",
            runGeneration: 1,
            createdAt,
            payload: structuredClone(startingRun),
          })
        }, 1200)
        return structuredClone(record.snapshot)
      }
      case "_deskfleet/session/fork": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        const now = new Date().toISOString()
        const forkedId = `90${++createdSessionSeq}`
        const forkedSnapshot = structuredClone(state.snapshot)
        forkedSnapshot.session.id = forkedId
        forkedSnapshot.session.title = typeof params.title === "string" && params.title.trim()
          ? params.title.trim()
          : `${state.snapshot.session.title} (Fork)`
        forkedSnapshot.session.context = params.context === "worktree" ? "worktree" : "directory"
        forkedSnapshot.session.createdAt = now
        forkedSnapshot.session.updatedAt = now
        const record: SessionRecordState = {
          machineId: state.machineId,
          snapshot: forkedSnapshot,
          events: structuredClone(state.events).map(event => ({ ...event, sessionId: forkedId })),
          configuration: structuredClone(state.configuration),
          configOptions: structuredClone(state.configOptions),
        }
        store.sessions.set(forkedId, record)
        const catalog = store.catalogs[state.machineId] ?? store.catalogs[SHOWCASE_LOCAL_MACHINE_ID]!
        catalog.sessionIds.unshift(forkedId)
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId: state.machineId, sessionId: forkedId })
        return structuredClone(record.snapshot)
      }
      case "_deskfleet/session/stop": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        store.stoppedSessions.add(sessionId)
        const now = new Date().toISOString()
        if (state.snapshot.session.lifecycle === "provisioning") {
          state.snapshot.session.lifecycle = "ready"
          store.appendSessionEvent(state, {
            sessionId,
            kind: "session",
            createdAt: now,
            payload: structuredClone(state.snapshot.session),
          })
        }
        const existingRun = state.snapshot.runs.at(-1)
        const stoppedRun = {
          generation: existingRun?.generation ?? 1,
          sessionId,
          state: "stopped" as const,
          startedAt: existingRun?.startedAt ?? now,
          endedAt: now,
        }
        if (existingRun) state.snapshot.runs[state.snapshot.runs.length - 1] = stoppedRun
        else state.snapshot.runs.push(stoppedRun)
        store.appendSessionEvent(state, {
          sessionId,
          kind: "run",
          runGeneration: stoppedRun.generation,
          createdAt: now,
          payload: structuredClone(stoppedRun),
        })
        return structuredClone(state.snapshot)
      }
      case "_deskfleet/session/subscribe":
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        return structuredClone(state.snapshot)
      case "_deskfleet/session/history": {
        if (!state) return []
        const after = BigInt(typeof params.afterSeq === "string" ? params.afterSeq : "0")
        const limit = typeof params.limit === "number" ? params.limit : 200
        return structuredClone(state.events.filter(event => BigInt(event.seq) > after).slice(0, limit))
      }
      case "_deskfleet/session/read":
        if (state && typeof params.throughSeq === "string") {
          state.snapshot.session.lastReadSeq = params.throughSeq
        }
        return structuredClone(state?.snapshot ?? store.fallbackSnapshot())
      case "_deskfleet/session/unread":
        if (state) state.snapshot.session.lastReadSeq = "0"
        return structuredClone(state?.snapshot ?? store.fallbackSnapshot())
      case "_deskfleet/session/rename":
        if (state && typeof params.title === "string") {
          state.snapshot.session.title = params.title
          state.snapshot.session.titleCustomized = true
        }
        return structuredClone(state?.snapshot ?? store.fallbackSnapshot())
      case "_deskfleet/session/yolo": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        if (typeof params.enabled !== "boolean") throw new Error("Invalid YOLO flag")
        const now = new Date().toISOString()
        const actor = { kind: "user" as const, userId: "user-ada" }
        state.snapshot.session.yolo = params.enabled
        state.snapshot.session.yoloActor = params.enabled ? actor : undefined
        state.snapshot.session.updatedAt = now
        store.appendSessionEvent(state, {
          sessionId,
          kind: "session",
          createdAt: now,
          payload: structuredClone(state.snapshot.session),
        })
        if (params.enabled) {
          for (const permission of state.snapshot.permissions) {
            if (permission.state !== "pending") continue
            const option = permission.request.options.find(item => item.kind === "allow_always")
              ?? permission.request.options.find(item => item.kind === "allow_once")
              ?? permission.request.options[0]
            if (!option) continue
            permission.state = "resolved"
            permission.optionId = option.optionId
            permission.resolvedAt = now
            store.appendSessionEvent(state, {
              sessionId,
              kind: "permission",
              turnId: permission.turnId,
              runGeneration: permission.runGeneration,
              createdAt: now,
              payload: structuredClone(permission),
            })
          }
        }
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId, sessionId })
        return structuredClone(state.snapshot)
      }
      case "_deskfleet/session/archive":
        if (state) state.snapshot.session.archiveState = "archived"
        return structuredClone(state?.snapshot ?? store.fallbackSnapshot())
      case "_deskfleet/session/restore":
        if (state) state.snapshot.session.archiveState = "active"
        return structuredClone(state?.snapshot ?? store.fallbackSnapshot())
      case "_deskfleet/session/delete":
        store.sessions.delete(sessionId)
        return null
      case "_deskfleet/session/attend":
      case "_deskfleet/session/leave":
      case "_deskfleet/git/subscribe":
      case "_deskfleet/git/unsubscribe":
        return null
      case "_deskfleet/git/branches":
        return structuredClone(SHOWCASE_GIT_BRANCHES)
      case "_deskfleet/git/prepare":
        return structuredClone(SHOWCASE_GIT_PREPARATION)
      case "_deskfleet/git/status": {
        const base = params.mode === "base" ? SHOWCASE_GIT_BASE_STATUS : SHOWCASE_GIT_STATUS
        return { ...structuredClone(base), sessionId }
      }
      case "_deskfleet/git/diff":
        return createShowcaseGitDiff(params as unknown as GitDiffRequest)
      case "_deskfleet/composer/references": {
        const kind = params.kind === "session" ? "session" : "file"
        const query = typeof params.query === "string" ? params.query.trim().toLowerCase() : ""
        const workspaceId = typeof params.workspaceId === "string" && params.workspaceId
          ? params.workspaceId
          : SHOWCASE_WORKSPACE_ID
        const items: ComposerReferenceCandidate[] = kind === "session"
          ? [...store.sessions.values()]
              .filter(item => item.machineId === machineId && (!query || item.snapshot.session.title.toLowerCase().includes(query)))
              .map(item => ({
                reference: {
                  kind: "session",
                  originId: "origin-showcase-studio",
                  workspaceId: item.snapshot.session.workspaceId ?? workspaceId,
                  sessionId: item.snapshot.session.id,
                },
                name: item.snapshot.session.title,
                description: item.snapshot.session.provider,
                updatedAt: item.snapshot.session.updatedAt,
                archived: item.snapshot.session.archiveState === "archived",
              }))
          : SHOWCASE_REFERENCE_FILES
              .filter(relativePath => !query || relativePath.toLowerCase().includes(query))
              .map(relativePath => ({
                reference: {
                  kind: "file",
                  originId: "origin-showcase-studio",
                  workspaceId,
                  directoryIndex: 0,
                  sourceDirectory: "/workspace/deskfleet",
                  relativePath,
                },
                name: relativePath.split("/").at(-1) ?? relativePath,
                description: relativePath,
              }))
        return { items, truncated: false } satisfies ComposerReferenceResult
      }
      case "_deskfleet/composer/resolve":
        return []
      case "_deskfleet/permission/respond": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        const permission = state.snapshot.permissions.find(item => item.id === params.permissionId)
        if (!permission) throw new Error("Permission not found")
        permission.state = "resolved"
        permission.optionId = typeof params.optionId === "string" ? params.optionId : "allow_once"
        permission.resolvedAt = new Date().toISOString()
        store.appendSessionEvent(state, {
          sessionId,
          kind: "permission",
          turnId: permission.turnId,
          runGeneration: permission.runGeneration,
          createdAt: permission.resolvedAt,
          payload: structuredClone(permission),
        })
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId, sessionId })
        return structuredClone(permission)
      }
      case "_deskfleet/elicitation/respond": {
        if (!state) throw new Error(`Unknown showcase session: ${sessionId}`)
        const elicitation = state.snapshot.elicitations.find(item => item.id === params.elicitationId)
        if (!elicitation) throw new Error("Elicitation not found")
        const now = new Date().toISOString()
        elicitation.state = "resolved"
        elicitation.response = (params.response ?? { action: "accept" }) as CreateElicitationResponse
        elicitation.actor = { kind: "user", userId: "user-ada" }
        elicitation.resolvedAt = now
        store.appendSessionEvent(state, {
          sessionId,
          kind: "elicitation",
          turnId: elicitation.turnId,
          runGeneration: elicitation.runGeneration,
          createdAt: now,
          payload: structuredClone(elicitation),
        })
        store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId, sessionId })
        return structuredClone(elicitation)
      }
      case "_deskfleet/input/withdraw": {
        if (state && typeof params.inputId === "string") {
          const input = state.snapshot.inputs.find(item => item.id === params.inputId)
          if (input) {
            input.state = "withdrawn"
            store.appendSessionEvent(state, {
              sessionId,
              kind: "input",
              inputId: input.id,
              createdAt: new Date().toISOString(),
              payload: structuredClone(input),
            })
          }
        }
        return {
          operationId: String(params.operationId ?? "op-withdraw"),
          commandId: `cmd-${Date.now()}`,
          inputId: typeof params.inputId === "string" ? params.inputId : undefined,
          sessionId,
        } satisfies AgentReceipt
      }
      case "_deskfleet/input/steer": {
        const operationId = String(params.operationId ?? `op-${Date.now()}`)
        const commandId = `cmd-${Date.now()}`
        const inputId = typeof params.inputId === "string" ? params.inputId : undefined
        if (state && inputId) {
          const input = state.snapshot.inputs.find(item => item.id === inputId)
          const activeTurn = state.snapshot.turns.findLast(item => item.state === "running" || item.state === "starting")
          if (input && activeTurn) {
            const now = new Date().toISOString()
            input.state = "delivered"
            input.actualDelivery = "steer"
            input.turnId = activeTurn.id
            input.deliveredAt = now
            store.appendSessionEvent(state, {
              sessionId,
              kind: "input",
              turnId: activeTurn.id,
              inputId: input.id,
              commandId,
              runGeneration: activeTurn.runGeneration,
              createdAt: now,
              payload: structuredClone(input),
            })
          }
        }
        return { operationId, commandId, inputId, sessionId } satisfies AgentReceipt
      }
      case "_deskfleet/input/retry":
      case "_deskfleet/input/submit": {
        const operationId = String(params.operationId ?? `op-${Date.now()}`)
        const commandId = `cmd-${Date.now()}`
        const inputId = typeof params.inputId === "string" ? params.inputId : `input-${Date.now()}`
        if (state && method === "_deskfleet/input/submit" && Array.isArray(params.content)) {
          const now = new Date().toISOString()
          const latestRun = state.snapshot.runs.at(-1)
          const activeTurn = state.snapshot.turns.findLast(item => item.state === "running" || item.state === "starting")
          const delivery = params.delivery === "steer" ? "steer" : "backlog"
          if (!activeTurn && state.snapshot.session.lifecycle === "ready") {
            store.stoppedSessions.delete(sessionId)
            const runGeneration = latestRun && ["starting", "running"].includes(latestRun.state)
              ? latestRun.generation
              : (latestRun?.generation ?? 0) + 1
            if (!latestRun || !["starting", "running"].includes(latestRun.state)) {
              const nextRun = {
                generation: runGeneration,
                sessionId,
                state: "running" as const,
                startedAt: now,
              }
              state.snapshot.runs.push(nextRun)
              store.appendSessionEvent(state, {
                sessionId,
                kind: "run",
                runGeneration,
                createdAt: now,
                payload: structuredClone(nextRun),
              })
            }
            const turnId = `turn-${Date.now()}`
            const created: AgentInput = {
              id: inputId,
              sessionId,
              submissionCommandId: commandId,
              author: { kind: "user", userId: "user-ada" },
              content: params.content as AgentInput["content"],
              acceptedSeq: (BigInt(state.snapshot.session.lastEventSeq || "0") + 1n).toString(),
              state: "delivered",
              requestedDelivery: delivery,
              actualDelivery: "turn_start",
              turnId,
              createdAt: now,
              deliveredAt: now,
            }
            state.snapshot.inputs.push(created)
            store.appendSessionEvent(state, {
              sessionId,
              kind: "input",
              turnId,
              inputId,
              commandId,
              runGeneration,
              createdAt: now,
              payload: structuredClone(created),
            })
            const nextTurn = {
              id: turnId,
              sessionId,
              initialInputId: inputId,
              dispatchCommandId: commandId,
              runGeneration,
              state: "running" as const,
              consumed: false,
              startedAt: now,
            }
            state.snapshot.turns.push(nextTurn)
            store.appendSessionEvent(state, {
              sessionId,
              kind: "turn",
              turnId,
              runGeneration,
              createdAt: now,
              payload: structuredClone(nextTurn),
            })
            store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId, sessionId })
          } else {
            const steerIntoActive = Boolean(activeTurn && delivery === "steer")
            const created: AgentInput = {
              id: inputId,
              sessionId,
              submissionCommandId: commandId,
              author: { kind: "user", userId: "user-ada" },
              content: params.content as AgentInput["content"],
              acceptedSeq: (BigInt(state.snapshot.session.lastEventSeq || "0") + 1n).toString(),
              state: steerIntoActive ? "delivered" : "pending",
              requestedDelivery: delivery,
              ...(steerIntoActive && activeTurn ? { actualDelivery: "steer" as const, turnId: activeTurn.id, deliveredAt: now } : {}),
              createdAt: now,
            }
            state.snapshot.inputs.push(created)
            store.appendSessionEvent(state, {
              sessionId,
              kind: "input",
              ...(steerIntoActive && activeTurn ? { turnId: activeTurn.id, runGeneration: activeTurn.runGeneration } : {}),
              inputId,
              commandId,
              createdAt: now,
              payload: structuredClone(created),
            })
          }
        }
        return { operationId, commandId, inputId, sessionId } satisfies AgentReceipt
      }
      case "_deskfleet/turn/cancel": {
        const operationId = String(params.operationId ?? `op-${Date.now()}`)
        const commandId = `cmd-${Date.now()}`
        if (state) {
          const now = new Date().toISOString()
          const activeTurn = state.snapshot.turns.findLast(item => item.state === "running" || item.state === "starting")
          if (activeTurn) {
            activeTurn.state = "cancelled"
            activeTurn.endedAt = now
            activeTurn.stopReason = "cancelled"
            store.appendSessionEvent(state, {
              sessionId,
              kind: "turn",
              turnId: activeTurn.id,
              runGeneration: activeTurn.runGeneration,
              createdAt: now,
              payload: structuredClone(activeTurn),
            })
            for (const permission of state.snapshot.permissions) {
              if (permission.turnId === activeTurn.id && permission.state === "pending") {
                permission.state = "cancelled"
                permission.resolvedAt = now
                store.appendSessionEvent(state, {
                  sessionId,
                  kind: "permission",
                  turnId: activeTurn.id,
                  runGeneration: activeTurn.runGeneration,
                  createdAt: now,
                  payload: structuredClone(permission),
                })
              }
            }
            store.emitCentral({ type: "catalogChanged", teamId: SHOWCASE_TEAM_ID, machineId, sessionId })
          }
        }
        return { operationId, commandId, sessionId } satisfies AgentReceipt
      }
      case "_deskfleet/command/get":
        return null
      case "_deskfleet/super-agent/summary":
        return {
          workspaces: [
            { workspaceId: null, working: false, saActive: false, activeDelegatedSessionIds: [], delegatedCompletedSeqs: {} },
            {
              workspaceId: SHOWCASE_WORKSPACE_ID,
              working: false,
              saActive: false,
              activeDelegatedSessionIds: [],
              delegatedCompletedSeqs: {},
              workerSessionIds: [SHOWCASE_SESSION_ID],
            },
            { workspaceId: SHOWCASE_SECONDARY_WORKSPACE_ID, working: false, saActive: false, activeDelegatedSessionIds: [], delegatedCompletedSeqs: {} },
          ],
          generatedAt: "2026-04-12T10:17:00.000Z",
        }
      case "_deskfleet/super-agent/snapshot": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        const key = wsId ?? "__default__"
        if (!store.superAgentRooms.has(key)) store.superAgentRooms.set(key, createShowcaseSuperAgentSnapshot(wsId))
        return structuredClone(store.superAgentRooms.get(key)!)
      }
      case "_deskfleet/super-agent/send": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        const key = wsId ?? "__default__"
        const room = store.superAgentRooms.get(key) ?? createShowcaseSuperAgentSnapshot(wsId)
        store.superAgentRooms.set(key, room)
        const text = String(params.text ?? "")
        const msgId = String(params.messageId ?? `sa-user-${Date.now()}`)
        const replyId = `sa-reply-${Date.now()}`
        const now = new Date().toISOString()
        room.messages.push(
          { id: msgId, role: "user", text, createdAt: now, state: "answered" },
          { id: replyId, role: "assistant", sourceMessageId: msgId, text: `Acknowledged: "${text}"`, createdAt: now, state: "answered" },
        )
        return structuredClone(room)
      }
      case "_deskfleet/super-agent/settings":
      case "_deskfleet/super-agent/linkMessage":
      case "_deskfleet/super-agent/createTicket":
      case "_deskfleet/super-agent/correct":
      case "_deskfleet/super-agent/archiveTicket": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        const key = wsId ?? "__default__"
        const room = store.superAgentRooms.get(key) ?? createShowcaseSuperAgentSnapshot(wsId)
        store.superAgentRooms.set(key, room)
        return structuredClone(room)
      }
      case "_deskfleet/super-agent/markRead": {
        const wsId = (params.workspaceId as string | null | undefined) ?? null
        return {
          workspaceId: wsId,
          working: false,
          saActive: false,
          activeDelegatedSessionIds: [],
          delegatedCompletedSeqs: {},
          ...(wsId === SHOWCASE_WORKSPACE_ID ? { workerSessionIds: [SHOWCASE_SESSION_ID] } : {}),
        }
      }
      case "_deskfleet/super-agent/followUpRuns":
        return { runs: [] }
      case "_deskfleet/super-agent/feedbackSubscribe":
        return { subscriptionId: `sub-${Date.now()}`, items: [], process: {} }
      case "_deskfleet/super-agent/feedbackUnsubscribe":
        return null
      default:
        return null
    }
  }
}
