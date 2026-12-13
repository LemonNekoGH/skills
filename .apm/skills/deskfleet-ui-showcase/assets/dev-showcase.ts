import type { AppearanceApi } from "@deskfleet-repo/packages/client/src/appearance.ts"
import type { DeskfleetDesktopApi } from "@deskfleet-repo/packages/client/src/desktop-api.ts"
import type { OutlineAudioApi } from "@deskfleet-repo/packages/client/src/outline-audio.ts"
import type { PortsApi } from "@deskfleet-repo/packages/client/src/ports.ts"
import type { ProviderDisplaySnapshot } from "@deskfleet-repo/packages/client/src/providers.ts"
import type { SpeechApi } from "@deskfleet-repo/packages/client/src/speech.ts"
import type { CatalogSnapshot } from "@deskfleet-repo/packages/protocol/src/catalog.ts"
import {
  connectShowcaseDaemonBridge,
  type ShowcaseBootstrapInfo,
} from "./daemon-bridge.ts"
import { createShowcasePortsApi } from "./handlers/ports.ts"
import {
  createShowcaseApplicationsApi,
  createShowcaseOnboardingApi,
  createShowcaseSettingsApi,
  createShowcaseUpdatesApi,
} from "./handlers/settings.ts"
import { createShowcaseSpeechApi } from "./handlers/speech.ts"
import {
  createShowcaseAppearanceApi,
  parseShowcaseRuntimeOptions,
  type ShowcaseRuntimeOptions,
} from "./runtime-options.ts"

export interface ShowcaseHostOptions {
  bootstrap?: ShowcaseBootstrapInfo
  runtime?: ShowcaseRuntimeOptions
  appearance?: AppearanceApi
  outlineAudio?: OutlineAudioApi
  speech?: SpeechApi
  mobile?: boolean
}

export interface ShowcaseHost {
  api: DeskfleetDesktopApi
  ports: PortsApi
  bootstrap: ShowcaseBootstrapInfo
}

/**
 * DeskFleet UI Showcase host backed by the checkout's real `@deskfleet/daemon`
 * running in an isolated temporary directory and bridged over Vite HTTP + SSE.
 */
export async function createDevShowcaseHost(options: ShowcaseHostOptions = {}): Promise<ShowcaseHost> {
  const runtime = options.runtime ?? parseShowcaseRuntimeOptions()
  const bridge = await connectShowcaseDaemonBridge({
    bootstrap: options.bootstrap,
    emptyCatalog: runtime.emptyCatalog,
    offlineLocalMachine: runtime.offline,
  })
  const { bootstrap } = bridge

  const ports = createShowcasePortsApi(bootstrap.teamId, bootstrap.remoteMachineId)
  const speech = options.speech ?? createShowcaseSpeechApi()
  const mobile = options.mobile ?? runtime.mobile
  const supportsSpeech = runtime.platform === "darwin" || runtime.platform === "win32"

  const api: DeskfleetDesktopApi = {
    platform: runtime.platform,
    ...(mobile ? { mobile: true } : {}),
    ...(runtime.offline ? { target: { id: bootstrap.localMachineId, teamId: bootstrap.teamId, local: false } } : {}),
    locale: runtime.locale,
    central: bridge.central,
    localChannels: bridge.channels,
    muxChannels: bridge.channels,
    ...(supportsSpeech ? { speech } : {}),
    ...(options.outlineAudio ? { outlineAudio: options.outlineAudio } : {}),
    onboarding: createShowcaseOnboardingApi(runtime.onboarding),
    appearance: options.appearance ?? createShowcaseAppearanceApi(runtime),
    applications: createShowcaseApplicationsApi(),
    updates: createShowcaseUpdatesApi(),
    settings: createShowcaseSettingsApi({
      getHostSettings: bridge.getHostSettings,
      patchHostSettings: bridge.patchHostSettings,
      defaultWorktreeRoot: `${bootstrap.primaryRepoDir}/.worktrees`,
    }),
    catalog: {
      list: async () => {
        const snapshot = await bridge.rpc<CatalogSnapshot>("catalogList", {})
        return runtime.emptyCatalog
          ? { ...snapshot, workspaces: [], worktrees: [] }
          : snapshot
      },
      createWorkspace: (name, directories) => bridge.rpc("workspaceCreate", { name, directories }),
      updateWorkspace: (workspaceId, name, directories) => bridge.rpc("workspaceUpdate", { workspaceId, name, directories }),
      deleteWorkspace: async workspaceId => { await bridge.rpc("workspaceDelete", { workspaceId }) },
      onChanged: bridge.onCatalogChanged,
    },
    filesystem: {
      listDirectories: path => bridge.rpc("directoryList", { path }),
    },
    files: bridge.files,
    system: {
      status: () => bridge.rpc("systemStatus", {}),
    },
    providers: {
      display: async () => {
        const catalog = await bridge.call<{ providers?: ProviderDisplaySnapshot }>("catalog")
        return catalog.providers ?? { providers: [] }
      },
      list: () => bridge.rpc("providerList", {}),
      create: provider => bridge.rpc("providerCreate", { provider }),
      update: (providerId, changes) => bridge.rpc("providerUpdate", { providerId, changes }),
      remove: async providerId => { await bridge.rpc("providerRemove", { providerId }) },
      test: provider => bridge.rpc("providerTest", { provider }),
      probe: provider => bridge.rpc("providerProbe", { provider }),
      discoverWorkspaces: providerId => bridge.rpc("providerDiscoverWorkspaces", { providerId }),
      discoverMcpServers: providerId => bridge.rpc("providerDiscoverMcpServers", { providerId }),
      install: provider => bridge.rpc("providerInstall", { provider }),
      login: provider => bridge.rpc("providerLogin", { provider }),
      onChanged: bridge.onCatalogChanged,
    },
    agent: {
      offer: async () => ({ sdp: "" }),
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
    terminal: {
      list: () => bridge.rpc("terminalList", {}),
      dial: dialOptions => bridge.rpc("terminalDial", dialOptions),
      hangup: async terminalId => { await bridge.rpc("terminalHangup", { terminalId }) },
      onSessionEvent: () => () => {},
      offer: async () => ({ sdp: "" }),
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
    desktop: {
      target: async () => ({
        id: bootstrap.localMachineId,
        name: "Studio MacBook Pro",
        online: !runtime.offline,
        desktop: true,
        platform: "darwin",
      }),
      capabilities: () => bridge.rpc("capabilities", {}),
      offer: async () => ({ sdp: "" }),
      start: async () => {},
      candidate: async () => {},
      close: async () => {},
      onEvent: () => () => {},
    },
  }

  return { api, ports, bootstrap }
}
