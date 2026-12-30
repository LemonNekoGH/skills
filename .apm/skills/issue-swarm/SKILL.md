---
name: issue-swarm
description: Autonomous multi-agent issue-to-merge workflow with Coordinator triage/splitting, honest reproduction, mandatory first-principles root-cause questioning, sudden mid-flight Challenger interrogation, parallel E2E/PR packaging plus zero-context alint code and PR-description review, a single shared GraphQL CI Shepherd, and streaming per-PR notifications. Use when tackling multiple GitHub issues concurrently with a swarm of agents without creating a human code-review bottleneck.
---

# Issue Swarm Workflow

Coordinate multiple agents to reproduce, rethink, fix, verify, slim, and shepherd GitHub issues to merge—delivering high throughput **without** dumping bloated, unreviewed diffs or jargon-heavy PRs onto a human maintainer.

## Non-negotiable invariants

1. **Zero author-side review bias**: Never ask the agent that wrote a fix (or a `fork` of its conversation) to audit its own diff or PR description for over-engineering or clarity. Always run adversarial code review (`alint` + cross-file verification) and PR-description review in a **fresh, zero-context** agent.
2. **Question before patching**: Never jump straight from reproduction into coding. Every worker must pause to interrogate whether the issue is real, whether a deeper layer is broken, and whether deleting code solves it better than adding guards.
3. **Single writer per PR branch**: Never let two agents push to the same branch concurrently. Hand off branch write ownership cleanly and always push with `git push --force-with-lease=<branch>:<expected_oid>` (never bare `--force`).
4. **Zero personal host-screen capture**: All visual reproduction and verification must follow `$e2e-acceptance` and `$screen-recording` (clean headless browsers, device-framebuffer simulators, or ephemeral `rc` VMs—never the user's live personal desktop).
5. **Stream results per PR**: Notify the user immediately when a single PR needs a product decision or reaches merge-ready green state—never hold completed PRs until all `N` tasks finish.

## End-to-end workflow

```mermaid
flowchart LR
    A["1-2. Triage, deduplicate & split umbrella issues"] --> B["3-5. Reproduce, post Before proof & assign"]
    B --> C["6. First-principles pause (root cause, delete code, formal spec)"]
    C -->|Product decision| U1["Escalate concise A/B card to user"]
    U1 --> D
    C -->|Clear root cause| D["7. Minimal fix + fast cross-OS pre-check"]
    D -.->|Sudden mid-flight drop-in| CH["Challenger: deeper flaw or cleaner way?"]
    CH -.-> D
    D --> E["8. Track A: $e2e-acceptance + $pr (Draft PR)"]
    D --> F["9. Track B (parallel or drop-in): Zero-context alint code & PR-description review"]
    E --> G["10. Single-writer convergence -> Mark Ready & shared GraphQL CI Shepherd"]
    F --> G
    G -->|Each PR green| U2["11. Stream ready PR to user immediately"]
```

### Steps 1–2 · Coordinator triage, deduplication, and pre-splitting

1. Inspect open candidate issues and filter out ones that require unavailable physical hardware.
2. **Deduplicate and assign cleanly**: Give each worker one distinct issue in its own isolated workspace/worktree (`workspace: "share"` or dedicated branch/worktree)—never let `N` workers race for the same issue list.
3. **Split umbrella or diverging-strategy issues up front**: `"1 issue = 1 PR"` applies to atomic issues. If one issue bundles unrelated subsystems or incompatible OS strategies (e.g., Android foreground service vs. iOS Web Preview tiers), split it into independent scopes (`Relates to #N`) *before* spawning implementation workers.

### Steps 3–5 · Honest reproduction, Issue evidence, and claiming

1. Each worker attempts to reproduce its assigned issue in the smallest privacy-safe honest environment (`$e2e-acceptance`).
2. **Serialize scarce local singletons**: Headless web checks (`T1`/`T2`) run fully in parallel; coordinate a simple board lock for scarce singleton resources (e.g., macOS Tart VMs subject to Apple Virtualization Framework's 2-VM cap, Android AVD, or iOS Simulator) so workers do not collide.
3. **Allow honest falsification**: If a bug cannot be reproduced, is already fixed on `main`, or depends on unavailable physical hardware, report concrete evidence and swap to another issue—never fabricate a reproduction.
4. Once reproduced:
   - Comment on the GitHub Issue with concise reproduction steps, logs, and **English-UI / English-labeled `Before` visual evidence** (when visual).
   - Assign the issue to the maintainer/user.

### Step 6 · Mandatory first-principles pause (before editing code)

Before touching production code, every worker must stop and explicitly answer:

- **Where is the real root cause?** Does this problem genuinely exist, and would a human user realistically hit it?
- **Is it the wrong symptom?** Could this be user misuse, misleading UI copy/state, or architectural overfitting rather than a missing guard?
- **Can we delete code instead of adding code?** Are we preserving a broken/unwanted legacy behavior when removing it is cleaner?
- **Are we overcomplicating it?** Is there a much simpler fix one layer deeper?
- **Does it touch concurrency, races, retries, grace periods, TOCTOU, or lifecycle cleanup?** If the repo uses formal specs (such as Quint `.qnt`), plan to update the spec **and** wire real-code trace replay (never leave new models in standalone/exempt lists where drift passes CI).

**Product decision gate**: If the cleanest fix involves a product or UX call (e.g., deleting a feature, changing a default behavior, or splitting platform UX), do **not** guess. Send a short 2–3 option card (`Question + Option A / Option B + Recommendation`) to the Coordinator, who escalates it to the user immediately while the other `N-1` workers continue unimpeded.

### Step 7 · Minimal fix, cross-OS pre-check, and sudden Challenger drop-in

1. Implement the minimal root-cause fix without speculative extras, unrequested webhooks/adapters, or hand-rolled tables that upstream libraries already provide.
2. **Fast cross-OS pre-check**: Draft PRs often skip cross-OS CI matrices. When changing cross-platform native/Rust code, run a fast remote compile check (e.g., via `$needy-remote-command` / remote dev runner) before opening the PR instead of waiting 15 minutes for GitHub Actions.
3. **Sudden First-Principles Challenger (mid-flight drop-in)**:
   - At any moment during Steps 6–7—especially if a diff grows large, adds a new state machine/abstraction, patches a caller instead of the source, or spans multiple OSes—the Coordinator may unexpectedly dispatch a fresh, zero-sunk-cost **Challenger** agent.
   - The Challenger inspects **1–2 layers deeper** than the worker's files and fires three direct questions at the worker:
     1. *Can this only be written this way?*
     2. *Is there a cleaner, simpler way (including deleting code)?*
     3. *Is there a deeper underlying flaw that we should fix first instead of patching the surface?*
   - **Convergence rule**: Challenges must cite concrete code evidence and converge in **one round**—adopt the cleaner/deeper fix, rebut with concrete facts, or escalate a scope/product call to the user.

### Steps 8 ∥ 9 · Parallel delivery and zero-context `alint` + PR-description review

Steps 8 and 9 do **not** have to be strictly serial; overlapping them saves wall-clock time, and re-recording clean E2E footage after a slimming change is cheap.

- **Track A · Verification & Draft PR (`$e2e-acceptance` + `$pr`)**:
  - Produce verified Before/After evidence (`$e2e-acceptance`: zero personal host display capture; separate equal-dimension MP4s for wide desktop captures).
  - Follow `$baton` for hardware/Baton signing across swarm workers—default to non-blocking `BATON_ASYNC=1` + `baton_await_approval` so requests coalesce cleanly for one-tap Batch Approve without shell timeouts or prompt spam (respect denials strictly; fall back to `--no-gpg-sign` only on timeout/offline when permitted or explicitly instructed).
  - Open a concise Draft PR via `$pr` (`After` or `Before/After` belongs on the PR, never on the Issue).
- **Track B · Zero-context `alint` Code Review + Cold-Reader PR Description Review (parallel or sudden drop-in)**:
  - Spawn a **brand-new zero-context agent** (never reuse or `fork` the author; pass only the branch/PR + Issue link).
  - **Code review**: Run `alint` (covering correctness, pragmatic design, and over-testing), verify findings cross-file to filter out hits on untouched legacy code, and verify platform manifests/permissions plus Quint real-code replay bindings.
  - **PR description review (`$pr` Mode 2)**: Audit the PR title, body, claims-vs-diff accuracy (especially after slimming or splitting), Mermaid rendering, and media readability as a cold reader who has never seen the author's session—rewriting jargon, trimming CI-redundant verification lines, and fixing any drift between the PR description and the slimmed diff.
- **Safe convergence**: Keep Track B read-only while Track A pushes. Once findings are ready, hand write ownership cleanly to one writer (`--force-with-lease=<branch>:<expected_oid>`) to apply slimming fixes and refresh the PR description. If slimming changes visible UI or behavior, quickly re-record the affected `$e2e-acceptance` clip and update the PR attachment.

### Step 10 · Mark Ready and register with ONE shared GraphQL CI Shepherd

1. Once code slimming, PR-description review, and evidence converge, mark the PR **Ready for Review** (`gh pr ready <pr>`) so the full cross-OS CI matrix runs.
2. **Use ONE shared CI Shepherd for all active PRs** (never spawn `N` separate polling agents):
   - Poll all watched PRs in a **single GraphQL query** on a recurring schedule (e.g., every 10–15 minutes) to preserve GitHub REST rate limits for logs and media uploads.
   - If a PR becomes `CONFLICTING` (e.g., after an earlier PR merges into `main`): `git fetch origin --prune`, rebase in an isolated temporary `/tmp/watch-<pr>` detached worktree, run focused checks, push `--force-with-lease=<branch>:<expected_oid>`, and delete the temp worktree. Never touch other active sessions' worktrees.
   - If a CI check fails: inspect the failed job log; rerun confirmed unrelated flakes (`gh run rerun <runId> --failed`), or fix genuine defects and re-verify.
   - Automatically cancel the recurring schedule once zero watched PRs remain open.

### Step 11 · Streaming per-PR notifications

Never batch all `N` PRs into a single end-of-run wall of text. Notify the user immediately at only two high-signal points per PR:

1. **Product/design decision needed** (Step 6 / Challenger escalation) → concise option card.
2. **PR merge-ready** (Step 9 code + PR description reviewed/slimmed + Step 10 Ready & full CI green) → PR link, 1–2 sentence plain summary, and key proof (E2E evidence, `alint` slimming delta, formal-spec replay) so the user can merge immediately while remaining issues continue in parallel.

## Skill composition

- **`$e2e-acceptance`** & **`$screen-recording`**: Privacy-safe Before/After reproduction and verification.
- **`$pr`**: Concise PR authoring (Mode 1) and zero-context PR description review (Mode 2).
- **`$needy-remote-command`**: Fast cross-OS compilation pre-checks on remote runners before full CI.
