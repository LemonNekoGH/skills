import type { LocalApplicationsApi } from "@deskfleet-repo/packages/client/src/applications.ts"
import type { LocalAgentState } from "@deskfleet-repo/packages/client/src/local-agent.ts"
import type { OnboardingApi, OnboardingState } from "@deskfleet-repo/packages/client/src/onboarding.ts"
import type { AutoDownloadUpdatesState, NotificationSettings, SettingsApi } from "@deskfleet-repo/packages/client/src/settings.ts"
import type { UpdateApi } from "@deskfleet-repo/packages/client/src/updates.ts"
import type { HostSettingsPatch, HostSettingsSnapshot } from "@deskfleet-repo/packages/protocol/src/host-settings.ts"

const SHOWCASE_VERSION = "0.1.0-showcase"

export interface HostSettingsBridge {
  getHostSettings(): Promise<HostSettingsSnapshot>
  patchHostSettings(patch: HostSettingsPatch): Promise<HostSettingsSnapshot>
  defaultWorktreeRoot: string
}

export function createShowcaseSettingsApi(hostBridge: HostSettingsBridge): SettingsApi {
  let localAgent: LocalAgentState = { enabled: true, status: "running" }
  let launchAtStartup = false
  let keepAwake = false
  let autoDownloadUpdates: AutoDownloadUpdatesState = {
    enabled: true,
    pauseOnMetered: false,
    installOnQuit: false,
    installSource: "development",
  }
  let notifications: NotificationSettings = {
    enabled: true,
    taskCompleted: true,
    taskNeedsInput: true,
  }
  const listeners = new Set<(state: LocalAgentState) => void>()

  return {
    get: async () => ({ ...localAgent }),
    setLocalAgentEnabled: async enabled => {
      localAgent = { enabled, status: enabled ? "running" : "stopped" }
      for (const listener of listeners) listener({ ...localAgent })
      return { ...localAgent }
    },
    getHostSettings: () => hostBridge.getHostSettings(),
    patchHostSettings: patch => hostBridge.patchHostSettings(patch),
    chooseHostSettingDirectory: async key =>
      key === "worktrees.root" ? hostBridge.defaultWorktreeRoot : null,
    getLaunchAtStartup: async () => ({ available: true, enabled: launchAtStartup }),
    setLaunchAtStartup: async enabled => {
      launchAtStartup = enabled
      return { available: true, enabled }
    },
    getKeepAwake: async () => ({ enabled: keepAwake }),
    setKeepAwake: async enabled => {
      keepAwake = enabled
      return { enabled }
    },
    getAutoDownloadUpdates: async () => ({ ...autoDownloadUpdates }),
    setAutoDownloadUpdates: async enabled => {
      autoDownloadUpdates = { ...autoDownloadUpdates, enabled }
      return { ...autoDownloadUpdates }
    },
    setPauseUpdatesOnMetered: async pauseOnMetered => {
      autoDownloadUpdates = { ...autoDownloadUpdates, pauseOnMetered }
      return { ...autoDownloadUpdates }
    },
    setInstallUpdatesOnQuit: async installOnQuit => {
      autoDownloadUpdates = { ...autoDownloadUpdates, installOnQuit }
      return { ...autoDownloadUpdates }
    },
    getNotifications: async () => ({ ...notifications }),
    setNotifications: async next => {
      notifications = { ...next }
      return { ...notifications }
    },
    onChanged: listener => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

export function createShowcaseOnboardingApi(initialOnboarding = false): OnboardingApi {
  let state: OnboardingState = initialOnboarding
    ? { step: "machineControl", permissionSteps: ["localNetwork", "fullDiskAccess", "screenCapture", "accessibility"] }
    : { step: "complete", permissionSteps: [] }

  return {
    get: async () => structuredClone(state),
    advanceAccount: async () => {
      state = { ...state, step: state.permissionSteps[0] ?? "complete" }
      return structuredClone(state)
    },
    setMachineControlEnabled: async enabled => {
      state = { ...state, step: enabled ? (state.permissionSteps[0] ?? "complete") : "complete" }
      return structuredClone(state)
    },
    permissions: async () => ({}),
    requestPermission: async () => ({}),
    openLocalNetworkSettings: async () => {},
    advancePermission: async permission => {
      const idx = state.permissionSteps.indexOf(permission)
      const nextStep = idx >= 0 && idx + 1 < state.permissionSteps.length
        ? state.permissionSteps[idx + 1]!
        : "complete"
      state = { ...state, step: nextStep }
      return structuredClone(state)
    },
  }
}

export function createShowcaseApplicationsApi(): LocalApplicationsApi {
  return {
    scan: async () => [
      { id: "vscode", name: "VS Code", kind: "editor" },
      { id: "cursor", name: "Cursor", kind: "editor" },
      { id: "zed", name: "Zed", kind: "editor" },
      { id: "ghostty", name: "Ghostty", kind: "terminal" },
      { id: "finder", name: "Finder", kind: "fileManager" },
    ],
    openWorkspace: async () => {},
  }
}

export function createShowcaseUpdatesApi(): UpdateApi {
  return {
    get: async () => ({ status: "idle", currentVersion: SHOWCASE_VERSION }),
    check: async () => ({ status: "idle", currentVersion: SHOWCASE_VERSION }),
    install: async () => {},
    onChanged: () => () => {},
  }
}
