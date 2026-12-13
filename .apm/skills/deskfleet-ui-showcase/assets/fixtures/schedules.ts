import type { ScheduledTask } from "@deskfleet-repo/packages/protocol/src/schedule.ts"
import {
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_REMOTE_MACHINE_ID,
  SHOWCASE_REMOTE_WORKSPACE_ID,
  SHOWCASE_SECONDARY_WORKSPACE_ID,
  SHOWCASE_SESSION_ID,
  SHOWCASE_WORKSPACE_ID,
} from "./constants.ts"

export function createInitialShowcaseSchedules(nowMs = Date.now()): Record<string, ScheduledTask[]> {
  const isoOffset = (hours: number) => new Date(nowMs + hours * 3_600_000).toISOString()
  const completedRun = {
    id: "run-101",
    state: "completed" as const,
    scheduledFor: isoOffset(-2),
    startedAt: isoOffset(-2),
    finishedAt: isoOffset(-1.9),
    sessionId: SHOWCASE_SESSION_ID,
  }

  return {
    [SHOWCASE_LOCAL_MACHINE_ID]: [
      {
        id: "sched-nightly-triage",
        title: "Nightly CI & PR triage",
        prompt: "Review failed CI checks across open pull requests and post a summary.",
        workspaceId: SHOWCASE_WORKSPACE_ID,
        enabled: true,
        target: { kind: "new", provider: "claude-code", context: "worktree" },
        trigger: { kind: "daily", time: "09:00", timeZone: "Asia/Shanghai" },
        createdAt: isoOffset(-240),
        updatedAt: isoOffset(-2),
        nextRunAt: isoOffset(14),
        lastRun: { ...completedRun },
        runs: [{ ...completedRun }],
      },
      {
        id: "sched-weekly-deps",
        title: "Weekly dependency audit",
        prompt: "Check outdated Rust and pnpm packages and prepare a summary.",
        workspaceId: SHOWCASE_WORKSPACE_ID,
        enabled: false,
        target: { kind: "new", provider: "codex", context: "directory" },
        trigger: { kind: "weekly", time: "10:30", timeZone: "Asia/Shanghai", weekdays: [1, 4] },
        createdAt: isoOffset(-360),
        updatedAt: isoOffset(-48),
        runs: [],
      },
      {
        id: "sched-release-notes",
        title: "Draft release changelog",
        prompt: "Summarize merged PRs since the latest git tag into release notes.",
        workspaceId: SHOWCASE_SECONDARY_WORKSPACE_ID,
        enabled: true,
        target: { kind: "new", provider: "claude-code", context: "directory" },
        trigger: { kind: "manual" },
        createdAt: isoOffset(-120),
        updatedAt: isoOffset(-12),
        runs: [],
      },
    ],
    [SHOWCASE_REMOTE_MACHINE_ID]: [
      {
        id: "sched-runner-smoke",
        title: "Staging smoke verification",
        prompt: "Run smoke checks on staging and report any latency regressions.",
        workspaceId: SHOWCASE_REMOTE_WORKSPACE_ID,
        enabled: true,
        target: { kind: "new", provider: "codex", context: "worktree" },
        trigger: { kind: "interval", minutes: 360 },
        createdAt: isoOffset(-180),
        updatedAt: isoOffset(-4),
        nextRunAt: isoOffset(2),
        runs: [],
      },
    ],
  }
}
