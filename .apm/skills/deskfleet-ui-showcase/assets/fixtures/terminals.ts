import {
  SHOWCASE_LOCAL_MACHINE_ID,
  SHOWCASE_REMOTE_MACHINE_ID,
  SHOWCASE_VERSION,
} from "./constants.ts"

export interface ShowcaseTerminalRecord {
  id: string
  title: string
  cwd: string
  cols: number
  rows: number
  status: "running"
  worktreeId?: string
  createdAt: string
}

export const SHOWCASE_TERMINAL_OUTPUT = [
  "$ pnpm --filter @deskfleet/desktop typecheck && pnpm --filter @deskfleet/web typecheck\r\n",
  `\u001B[36m> @deskfleet/desktop@${SHOWCASE_VERSION} typecheck\u001B[0m\r\n`,
  "\u001B[36m> vue-tsc --noEmit\u001B[0m\r\n",
  "\u001B[32m✓\u001B[0m Checked 182 desktop renderer & main-process modules in 2.18s\r\n",
  `\u001B[36m> @deskfleet/web@${SHOWCASE_VERSION} typecheck\u001B[0m\r\n`,
  "\u001B[36m> vue-tsc --noEmit\u001B[0m\r\n",
  "\u001B[32m✓\u001B[0m Checked 164 shared Vue 3.6 Vapor components in 1.94s\r\n",
  "$ node scripts/check-package-boundaries.ts\r\n",
  "\u001B[32m✓\u001B[0m Package boundaries hold across 1,641 files in 22 packages\r\n",
].join("")

export const SHOWCASE_STUDIO_PROMPT = "\u001B[1;34mada@studio\u001B[0m \u001B[36mdeskfleet\u001B[0m % "
export const SHOWCASE_RUNNER_PROMPT = "\u001B[1;32mrunner@us-east\u001B[0m \u001B[36mrelease-pipeline\u001B[0m % "

export const SHOWCASE_INITIAL_SHELL_OUTPUT = [
  SHOWCASE_TERMINAL_OUTPUT,
  "$ git log --oneline -n 12\r\n",
  "\u001B[33m3ceb94e4\u001B[0m fix(ui): fix sidebar items requiring two taps on touchscreens (#680)\r\n",
  "\u001B[33me95215da\u001B[0m refactor(protocol,daemon): extract wire contracts and organize daemon by feature (#672)\r\n",
  "\u001B[33m708cda4e\u001B[0m fix(mobile): restore keyboard and pointer input on iOS and Android (#659)\r\n",
  "\u001B[33m2af03d52\u001B[0m style(components): unify four-state interactive and active icon colors (#602)\r\n",
  "\u001B[33m8b9092ed\u001B[0m feat(terminal): copy selection on Ctrl+C when text is selected (#588)\r\n",
  "\u001B[33m5920094f\u001B[0m feat(components): add interruptible spring motion across UI (#513)\r\n",
  "\u001B[33m4376e59d\u001B[0m feat(components): add auxiliary terminal keypad for touch and keyboardless input (#511)\r\n",
  "\u001B[33m9c755f73\u001B[0m style(components): refine chromatic accent saturation and unify sidebar/tab nav styling (#469)\r\n",
  "\u001B[33mcb11018d\u001B[0m fix(ui): cap tab widths and fade overflowing titles (#398)\r\n",
  "\u001B[33mc157055a\u001B[0m style(components): refine card, button, and machine indicator styles (#372)\r\n",
  "\u001B[33mcc0b332d\u001B[0m fix(ci): harden remote terminal PTY smoke against connected-before-stdin race (#326)\r\n",
  "\u001B[33m3ebb6ccb\u001B[0m feat(components): add motion, depth, and effects to the design system (#318)\r\n",
  "$ curl -s https://example.com/deskfleet/releases/v0.25.0/artifacts/deskfleet-terminal-preview-long-url-for-soft-wrap-selection-verification.tar.gz\r\n",
  "\u001B[32m200 OK\u001B[0m · 4.2 MB verified (sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08)\r\n",
  "$ pnpm --filter @deskfleet/desktop exec vitest run --project renderer ../../packages/components/src/components/terminal/\r\n",
  "\u001B[32m ✓\u001B[0m TerminalSurface.test.ts (19 tests) 67ms\r\n",
  "\u001B[32m ✓\u001B[0m TerminalToolbar.test.ts (11 tests) 137ms\r\n",
  "\u001B[32m ✓\u001B[0m TerminalTextOverlay.test.ts (2 tests) 26ms\r\n",
  "\u001B[32m ✓\u001B[0m TerminalSearch.test.ts (9 tests) 103ms\r\n",
  "\u001B[32m ✓\u001B[0m LiveTerminal.test.ts (16 tests) 76ms\r\n",
  "\u001B[32m ✓\u001B[0m TerminalWorkspace.test.ts (8 tests) 106ms\r\n",
  "\u001B[32m ✓\u001B[0m useTerminalAddons.test.ts (4 tests) 35ms\r\n",
  "\u001B[32m ✓\u001B[0m TerminalSurface.lifecycle.test.ts (2 tests) 145ms\r\n",
  "\r\n",
  " Test Files  \u001B[32m8 passed\u001B[0m (8)\r\n",
  "      Tests  \u001B[32m71 passed\u001B[0m (71)\r\n",
  "\r\n",
  SHOWCASE_STUDIO_PROMPT,
].join("")

export const SHOWCASE_RUNNER_INITIAL_OUTPUT = [
  "$ systemctl --user status deskfleet-runner.service\r\n",
  "\u001B[32m●\u001B[0m deskfleet-runner.service - DeskFleet Remote Build Runner (us-east)\r\n",
  "     Active: \u001B[32mactive (running)\u001B[0m since Sun 2026-04-12 08:00:00 UTC; 2h 18min ago\r\n",
  "$ ss -tlnp | grep -E '5173|5432'\r\n",
  "LISTEN 0      511        127.0.0.1:5173       0.0.0.0:*    users:((\"vite\",pid=4182,fd=19))\r\n",
  "LISTEN 0      244        127.0.0.1:5432       0.0.0.0:*    users:((\"postgres\",pid=1904,fd=7))\r\n",
  SHOWCASE_RUNNER_PROMPT,
].join("")

export function promptForShowcaseMachine(machineId: string): string {
  return machineId === SHOWCASE_REMOTE_MACHINE_ID ? SHOWCASE_RUNNER_PROMPT : SHOWCASE_STUDIO_PROMPT
}

export function createInitialShowcaseTerminals(): Record<string, ShowcaseTerminalRecord[]> {
  return {
    [SHOWCASE_LOCAL_MACHINE_ID]: [
      {
        id: "term-1",
        title: "zsh",
        cwd: "/workspace/deskfleet/.worktrees/feat-dev-showcase",
        worktreeId: "wt-sess-showcase",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: "2026-04-12T10:00:00.000Z",
      },
      {
        id: "term-2",
        title: "cargo watch",
        cwd: "/workspace/deskfleet",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: "2026-04-12T10:02:00.000Z",
      },
    ],
    [SHOWCASE_REMOTE_MACHINE_ID]: [
      {
        id: "term-runner-1",
        title: "release-watch",
        cwd: "/srv/deskfleet/release-pipeline",
        cols: 80,
        rows: 24,
        status: "running",
        createdAt: "2026-04-12T10:04:00.000Z",
      },
    ],
  }
}

export function createInitialShowcaseTerminalTranscripts(): Map<string, string> {
  return new Map<string, string>([
    ["term-1", SHOWCASE_INITIAL_SHELL_OUTPUT],
    ["term-2", `${SHOWCASE_TERMINAL_OUTPUT}${SHOWCASE_STUDIO_PROMPT}`],
    ["term-runner-1", SHOWCASE_RUNNER_INITIAL_OUTPUT],
  ])
}
