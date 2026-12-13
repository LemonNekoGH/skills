import type { SuperSnapshot, SuperWorkspaceId } from "@deskfleet-repo/packages/protocol/src/super-agent.ts"
import {
  SHOWCASE_SESSION_ID,
  SHOWCASE_TURN_ID,
  SHOWCASE_WORKSPACE_ID,
} from "./constants.ts"

export function createShowcaseSuperAgentSnapshot(workspaceId: SuperWorkspaceId): SuperSnapshot {
  const isPrimary = workspaceId === SHOWCASE_WORKSPACE_ID
  const tickets: SuperSnapshot["tickets"] = isPrimary
    ? [
        {
          id: "ticket-ui-unify",
          title: "Unify sidebar & composer UI",
          scope: "Align Owner Agent sidebar rows and session composer with classic mode while keeping workspace agent navigation.",
          summary: "Unified MachineSection, restored full SessionComposer on active sessions, and shared SessionConversationPane.",
          accentSlot: 4,
          provider: "claude-code",
          sessionId: SHOWCASE_SESSION_ID,
          workerContext: "worktree",
          updatedAt: "2026-04-12T10:15:00.000Z",
        },
        {
          id: "ticket-verify-checks",
          title: "Verify renderer tests & typechecks",
          scope: "Run full renderer Vitest suite, web/desktop vue-tsc typechecks, and package boundary checks.",
          summary: "256 test files (2,706 tests) and both typechecks passed with 0 errors.",
          accentSlot: 18,
          provider: "codex",
          updatedAt: "2026-04-12T10:17:00.000Z",
        },
      ]
    : []

  const messages: SuperSnapshot["messages"] = isPrimary
    ? [
        {
          id: "sa-msg-1",
          role: "user",
          text: "Let's unify the sidebar UI between classic mode and Owner Agent mode so sessions keep the clean classic look, and workspace clicks open the Owner Agent while the right chevron toggles sessions.",
          createdAt: "2026-04-12T10:02:00.000Z",
          state: "answered",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
        },
        {
          id: "sa-msg-2",
          role: "worker",
          text: [
            "### Sidebar Unification Summary",
            "",
            "- Unified `MachineSection.vue` and `SidebarSessionRow.vue` so both Classic and Owner Agent modes share identical row height, hover-reveal actions, drag reorder, and hover tooltips.",
            "- Removed leading provider/bot icons on session rows and restored the **New session** button in the sidebar header and workspace rows.",
            "- Kept Owner Agent workspace navigation: clicking the workspace title opens `WorkspaceAgentView`, while clicking the right chevron expands or collapses its sessions.",
          ].join("\n"),
          createdAt: "2026-04-12T10:05:00.000Z",
          state: "answered",
          workerEvent: "result",
          sourceMessageId: "sa-msg-1",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
          sessionId: SHOWCASE_SESSION_ID,
          turnId: SHOWCASE_TURN_ID,
          visibleSeq: 1,
        },
        {
          id: "sa-msg-3",
          role: "user",
          text: "Also restore the full composer on session pages in Owner Agent mode with a Worker badge in the header, and share SessionHeader + SessionConversationPane in WorkspaceAgentView.",
          createdAt: "2026-04-12T10:08:00.000Z",
          state: "answered",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
        },
        {
          id: "sa-msg-4",
          role: "worker",
          text: [
            "### Session & Workspace Agent View Parity",
            "",
            "- Removed the read-only `WorkerControls` replacement bar in `SessionView.vue`; active sessions now always render the full `SessionComposer` while Owner Agent Workers show a lightweight **Worker** badge alongside **Back to workspace** in the header.",
            "- Switched `WorkspaceAgentView.vue` to reuse `SessionHeader` (with `ResourcePath`) and `SessionConversationPane` so both views share the same floating gradient composer overlay, reading spotlight, and scroll-to-bottom spring button.",
            "- Trimmed redundant prop-drilling wrappers for a net reduction across the branch.",
          ].join("\n"),
          createdAt: "2026-04-12T10:12:00.000Z",
          state: "answered",
          workerEvent: "result",
          sourceMessageId: "sa-msg-3",
          ticketId: "ticket-ui-unify",
          ticketIds: ["ticket-ui-unify"],
          sessionId: SHOWCASE_SESSION_ID,
          turnId: SHOWCASE_TURN_ID,
          visibleSeq: 2,
        },
        {
          id: "sa-msg-5",
          role: "user",
          text: "Run the full renderer tests, web and desktop typechecks, and package boundary verification.",
          createdAt: "2026-04-12T10:14:00.000Z",
          state: "answered",
          ticketId: "ticket-verify-checks",
          ticketIds: ["ticket-verify-checks"],
        },
        {
          id: "sa-msg-6",
          role: "assistant",
          text: [
            "### Verification Results",
            "",
            "| Check | Result |",
            "| :--- | :--- |",
            "| Renderer Vitest (`--project renderer`) | **256 / 256 files, 2,706 tests passed** |",
            "| `@deskfleet/web` (`vue-tsc --noEmit`) | **0 errors** |",
            "| `@deskfleet/desktop` (`vue-tsc --noEmit`) | **0 errors** |",
            "| `scripts/check-package-boundaries.ts` | **Passed across 1,645 files in 22 packages** |",
            "",
            "All checks are green and ready for visual before/after verification.",
          ].join("\n"),
          createdAt: "2026-04-12T10:17:00.000Z",
          state: "answered",
          sourceMessageId: "sa-msg-5",
          ticketId: "ticket-verify-checks",
          ticketIds: ["ticket-verify-checks"],
          visibleSeq: 3,
        },
      ]
    : [
        {
          id: "sa-default-1",
          role: "assistant",
          text: "Ready to coordinate tasks across your workspaces. Ask a question or pick a workspace from the sidebar.",
          createdAt: "2026-04-12T10:00:00.000Z",
          state: "answered",
          visibleSeq: 1,
        },
      ]

  const messageTicketLinks: NonNullable<SuperSnapshot["messageTicketLinks"]> = {}
  for (const msg of messages) {
    if (msg.ticketIds?.length) messageTicketLinks[msg.id] = [...msg.ticketIds]
  }

  return {
    workspaceId,
    messages,
    tickets,
    messageTicketLinks,
    provider: "claude-code",
    coordinator: "claude-code",
    coordinatorProviders: [
      { id: "claude-code", name: "Claude Code" },
      { id: "codex", name: "Codex" },
    ],
    workerProviders: [
      { id: "claude-code", name: "Claude Code" },
      { id: "codex", name: "Codex" },
    ],
    coordinatorUsage: { used: 42_800, size: 200_000 },
    supportsAttachments: true,
    supportsReplyFeedback: true,
    lastRead: isPrimary ? { key: "sa-msg-6", order: 3, messageId: "sa-msg-6", createdAt: "2026-04-12T10:17:00.000Z" } : undefined,
  }
}
