import type { AppearanceApi } from "@deskfleet-repo/packages/client/src/appearance.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import type { OutlineAudioApi } from "@deskfleet-repo/packages/client/src/outline-audio.ts"
import type { PortsApi } from "@deskfleet-repo/packages/client/src/ports.ts"
import type { SpeechApi } from "@deskfleet-repo/packages/client/src/speech.ts"
import { SHOWCASE_LOCAL_MACHINE_ID, SHOWCASE_TEAM_ID } from "./fixtures/constants.ts"
import { createShowcaseAgentHandler } from "./handlers/agent.ts"
import { createShowcaseCentralApi } from "./handlers/central.ts"
import { createShowcaseChannelsApi } from "./handlers/channels.ts"
import { createShowcaseFilesApi } from "./handlers/files.ts"
import { createShowcaseMachineRpcHandler } from "./handlers/machine-rpc.ts"
import { createShowcasePortsApi } from "./handlers/ports.ts"
import {
  createShowcaseApplicationsApi,
  createShowcaseOnboardingApi,
  createShowcaseSettingsApi,
  createShowcaseUpdatesApi,
} from "./handlers/settings.ts"
import { createShowcaseSpeechApi } from "./handlers/speech.ts"
import { createShowcaseState } from "./handlers/state.ts"
import {
  createShowcaseAppearanceApi,
  parseShowcaseRuntimeOptions,
  type ShowcaseRuntimeOptions,
} from "./runtime-options.ts"

export interface ShowcaseHostOptions {
  runtime?: ShowcaseRuntimeOptions
  appearance?: AppearanceApi
  outlineAudio?: OutlineAudioApi
  speech?: SpeechApi
  mobile?: boolean
}

export interface ShowcaseHost {
  api: DeskfleetDesktopApi
  ports: PortsApi
}

/** In-memory Central + ACP host for DeskFleet UI Showcase without a daemon or account login. */
export function createDevShowcaseHost(options: ShowcaseHostOptions = {}): ShowcaseHost {
  const runtime = options.runtime ?? parseShowcaseRuntimeOptions()
  const store = createShowcaseState({
    emptyCatalog: runtime.emptyCatalog,
    offlineLocalMachine: runtime.offline,
  })
  const handleAgentMethod = createShowcaseAgentHandler(store)
  const handleRpc = createShowcaseMachineRpcHandler(store, handleAgentMethod)
  const channels = createShowcaseChannelsApi(store, handleAgentMethod)
  const central = createShowcaseCentralApi(store, handleRpc)
  const ports = createShowcasePortsApi()
  const speech = options.speech ?? createShowcaseSpeechApi()
  const mobile = options.mobile ?? runtime.mobile
  const supportsSpeech = runtime.platform === "darwin" || runtime.platform === "win32"

  const api: DeskfleetDesktopApi = {
    platform: runtime.platform,
    ...(mobile ? { mobile: true } : {}),
    ...(runtime.offline ? { target: { id: SHOWCASE_LOCAL_MACHINE_ID, teamId: SHOWCASE_TEAM_ID, local: false } } : {}),
    locale: runtime.locale,
    central,
    localChannels: channels,
    muxChannels: channels,
    ...(supportsSpeech ? { speech } : {}),
    ...(options.outlineAudio ? { outlineAudio: options.outlineAudio } : {}),
    onboarding: createShowcaseOnboardingApi(runtime.onboarding),
    appearance: options.appearance ?? createShowcaseAppearanceApi(runtime),
    applications: createShowcaseApplicationsApi(),
    updates: createShowcaseUpdatesApi(),
    settings: createShowcaseSettingsApi(),
    catalog: {
      list: async () => structuredClone(store.catalogs[SHOWCASE_LOCAL_MACHINE_ID]!),
      createWorkspace: (name, directories) => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "workspaceCreate", { name, directories }),
      updateWorkspace: async (workspaceId, name, directories) => ({
        id: workspaceId,
        name,
        worktrees: [{ id: `wt-${workspaceId}`, workspaceId, directories }],
      }),
      deleteWorkspace: async () => {},
      onChanged: () => () => {},
    },
    filesystem: {
      listDirectories: path => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "directoryList", { path }),
    },
    files: createShowcaseFilesApi(),
    system: {
      status: () => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "systemStatus", {}),
    },
    providers: {
      display: async () => ({
        revision: store.providerState.revision,
        providers: store.providerState.providers.map(({ id, name, icon, template }) => ({ id, name, icon, template })),
      }),
      list: () => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerList", {}),
      create: provider => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerCreate", { provider }),
      update: (providerId, changes) => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerUpdate", { providerId, changes }),
      remove: providerId => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerRemove", { providerId }),
      test: provider => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerTest", { provider }),
      probe: provider => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerProbe", { provider }),
      discoverWorkspaces: providerId => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerDiscoverWorkspaces", { providerId }),
      discoverMcpServers: providerId => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "providerDiscoverMcpServers", { providerId }),
      install: async () => ({
        id: "term-install",
        title: "Install provider",
        cwd: "/workspace/deskfleet",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: new Date().toISOString(),
      }),
      login: async () => ({
        id: "term-login",
        title: "Provider login",
        cwd: "/workspace/deskfleet",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: new Date().toISOString(),
      }),
      onChanged: () => () => {},
    },
    agent: {
      offer: async () => ({ sdp: "" }),
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
    terminal: {
      list: () => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "terminalList", {}),
      dial: dialOptions => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "terminalDial", dialOptions),
      hangup: terminalId => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "terminalHangup", { terminalId }),
      onSessionEvent: () => () => {},
      offer: async () => ({ sdp: "" }),
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
    desktop: {
      target: async () => ({
        id: SHOWCASE_LOCAL_MACHINE_ID,
        name: "Studio MacBook Pro",
        online: !runtime.offline,
        desktop: true,
        platform: "darwin",
      }),
      capabilities: () => handleRpc(SHOWCASE_LOCAL_MACHINE_ID, "capabilities", {}),
      offer: async () => ({ sdp: "" }),
      start: async () => {},
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
  }

  return { api, ports }
}
