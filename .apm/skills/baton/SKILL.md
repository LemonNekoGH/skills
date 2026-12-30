---
name: baton
description: Transparent-first operating rules and setup reference for Baton v2 hardware-backed signing and approval (`baton`, `batonctl`, `baton-gui`, and Baton MCP). Use when a signing command returns `approval required (request_id=...)` under `BATON_ASYNC=1` or times out waiting for approval, when coordinating Git commits across parallel agents/swarms, when explicitly overriding Baton routing or approval reason via `baton run`, when troubleshooting signing/provider state with read-only `batonctl` or Baton MCP tools (`baton_status`, `baton_list_pending`, `baton_await_approval`), or when the user asks how to configure Baton for Git, SSH, `sudo` (`pam_ssh_agent_auth`), or MCP. Do not invoke just to wrap ordinary `git commit`, `ssh`, or `sudo` commands that already work transparently, and never use to alter Git signing config, revoke devices without explicit instruction, or bypass human denials.
---

# Baton

On a Baton-provisioned host, everyday `git commit`, `git tag -s`, `ssh`, `git push`, and `sudo` (when `pam_ssh_agent_auth` is configured) are **transparent by default** via `gpg.ssh.program` and `SSH_AUTH_SOCK`. Run ordinary commands directly without extra wrappers, and use this skill for async approval waits, denial/security boundaries, swarm etiquette, explicit routing overrides, and read-only diagnostics.

## How Baton resolves a request

Every signing request passes through the same deterministic three-tier chain (no presence guessing):

1. **Scoped L1 Auto-Allow Lease** *(when Hub `--l1-signer` is enabled)*: Pre-authorized by an L0 hardware key via **Batch Approve Inbox** (includes a short retry grace window), **Approve + Next N Hours**, or a **Recurring Time Window**. Re-verified against the issuer's hardware control key before every signature. **Hard-blocked** for high-risk actions (`sudo`, `root` SSH, protected branches such as `main` / `release/*`, and release tags).
2. **Local Desktop Upstream SSH Agent Provider** *(synchronous callers via `baton provider`, e.g. 1Password, YubiKey, KeePassXC, `ssh-agent`)*: Unlocked desktop signs immediately; OS screen lock fast-skips (`423 Locked`); a `25s` sign timeout sets a 5-minute cooldown; an explicit deny aborts the entire chain.
3. **Hub Pending Inbox + `baton-gui` Hardware Enclave L0 Approval**:
   - **Mobile**: iOS Secure Enclave (Face ID / Touch ID) and Android StrongBox/TEE (`BiometricPrompt`).
   - **Desktop**: macOS Secure Enclave (Touch ID, Apple Watch, or `SecurityAgent` system password), Windows TPM 2.0 (Windows Hello, or native `Windows Security` CredUI password fallback when Hello is unconfigured), and Linux TPM 2.0 (`polkit` `auth_self`).
   - Enforces fresh per-request confirmation with WYSIWYS SHA-512 verification, 15s coalesced push notifications (bypassed immediately for high-risk requests), up to 12h async Pending Inbox TTL, and one-tap batch Inbox approval.

---

## 1. Transparent defaults (do not wrap ordinary commands)

When the host is configured with Baton:

- **Git commits & tags** (`gpg.ssh.program` points to `baton`): run plain `git commit -m "..."` and `git tag -s ...`—do **not** pass `--no-gpg-sign` preemptively. Confirm with `git log -1 --show-signature` (`Good "git" signature`) when verification is needed.
- **SSH & `git push`** (`SSH_AUTH_SOCK` points to `baton agent`): run plain `ssh` / `git push`.
- **`sudo`** (on Linux/macOS hosts configured with `pam_ssh_agent_auth` + `Defaults env_keep += "SSH_AUTH_SOCK"`): run plain `sudo <cmd>`. `baton agent` automatically detects `pam_ssh_agent_auth` challenges, classifies them as high-risk `sudo`, and hard-blocks L1 Leases.

If a host is not yet configured for transparent Git signing, SSH agent forwarding, `pam_ssh_agent_auth` `sudo`, or Baton MCP, read [Host & Client Setup](references/setup.md) and only apply changes when the user asks.

---

## 2. Async approval waits (`BATON_ASYNC=1` + Baton MCP) and deduplication

Use async mode whenever running as a **swarm / background / unattended worker** (the default for parallel agents), when your shell tool has a short command timeout, or when the human is away from the keyboard and may approve later (up to the Hub's async TTL, default 12h):

1. Run the Git command with `BATON_ASYNC=1`:

   ```sh
   BATON_ASYNC=1 git commit -m "feat: add feature"
   ```

   - If an active Scoped L1 Lease matches, the Hub signs immediately and `git commit` exits `0`.
   - Otherwise, Baton queues the request in Pending Inbox and exits with HTTP 202 and:
     `approval required (request_id=req_...). Call MCP tool baton_await_approval(request_id="req_...") to wait for approval`

2. Wait via Baton MCP instead of polling in a shell loop:

   ```text
   baton_await_approval(
     request_id="req_...",
     intent="Sign commit for <short human-readable summary>",
     timeout_seconds=300
   )
   ```

   - `timeout_seconds` defaults to `300` (max `604800`).
   - Leave `mode` as `"auto"` (default): Baton MCP negotiates MCP Tasks -> URL Elicitation -> Progress heartbeats automatically and falls back cleanly to `progress` heartbeats without cancelling the Hub card if a non-interactive MCP client declines or fails URL elicitation. (Only pass `mode="progress"` explicitly if connected to an older Hub/MCP build predating `baton#10` that cancels on elicitation decline.)
   - `baton_await_approval` wakes the agent automatically upon hardware approval or denial—never poll `baton_list_pending` in a loop.

3. Resume after `approved`:
   - If approved via **Batch Approve** (short retry grace) or **Approve + Next N Hours** / an active **Scoped L1 Lease**, re-running `git commit ...` hits the active L1 lease and signs immediately.
   - Because `git commit` generates a fresh commit timestamp/payload on retry, a single one-off L0 approval without an active L1 lease will cause a retry to open a new request. Check `baton_list_pending` before retrying so you do not stack duplicate cards.

### Deduplicate before retrying

If a synchronous `git commit` times out in your shell tool or disconnects, **the Pending Inbox card stays alive on the Hub**. Always call `baton_list_pending` (or `batonctl get requests`) before re-running `git commit` so you do not flood `baton-gui` with duplicate pending cards.

---

## 3. Optional routing or metadata overrides (`baton run`)

Only use `baton run` when you explicitly need to override transparent defaults—for example, to attach a custom WYSIWYS `--reason`, pin a specific **Baton approval signer node** with `--target`, force high-risk `--sudo` mode, or run in a shell where `SSH_AUTH_SOCK` does not already point to `baton agent`:

```sh
# Attach explicit approval context while keeping the default signer priority chain
baton run --reason "Inspect staging logs" -- ssh <user>@<host> "<command>"

# Force approval directly to Hub mobile/desktop baton-gui (skipping L1 Lease and desktop providers)
baton run --target hub --sudo --reason "Restart service for verification" -- sudo systemctl restart <service>

# Remote sudo over SSH requires agent forwarding (-A) and pam_ssh_agent_auth on the target host
baton run --sudo --reason "Restart service on remote host" -- ssh -A <user>@<host> "sudo systemctl restart <service>"
```

- `--target` selects a **Baton signer node** (`hub` or a desktop provider name from `batonctl get nodes`), **not** the remote SSH hostname. Passing `--target` bypasses Scoped L1 Leases and the default routing order—omit it unless you intentionally want to pin a signer.
- `--sudo` forces `kind=sudo` / `risk=high` and hard-disables Scoped L1 Leases.
- Use `baton agent` only when a persistent OpenSSH Agent Unix socket or Windows Named Pipe is explicitly required by the workflow.

---

## 4. Read-only preflight and diagnostics

Use read-only MCP and `batonctl` commands to check health or troubleshoot failures:

| Need | Tool / Command |
| --- | --- |
| Check Hub reachability, TLS 1.3, enrolled devices, pending count | `baton_status` MCP tool or `batonctl get status` |
| Check pending requests before retrying a commit | `baton_list_pending` MCP tool or `batonctl get requests` |
| Inspect one request's details or failure reason | `batonctl describe request <request-id>` |
| Inspect enrolled hardware devices | `batonctl get devices` |
| Inspect desktop provider nodes and 5m cooldowns | `batonctl get nodes` |
| Inspect active Scoped L1 Leases or Hub L1 public key | `batonctl get leases` / `batonctl get lease-key` |
| Inspect recent outcomes, stats, or audit stream | `batonctl get audit` / `batonctl stats` / `batonctl logs` |

Do **not** run mutating `batonctl approve`, `batonctl deny`, or `batonctl revoke` commands unless the user explicitly asks you to.

---

## 5. Multi-agent and swarm etiquette

Swarm and background workers (such as `$issue-swarm` workers) run asynchronously and can easily hit shell timeouts or cause alert fatigue if every worker fires blocking prompts simultaneously:

- **Default to `BATON_ASYNC=1` + `baton_await_approval` in swarms**: Background/parallel workers should queue signing with `BATON_ASYNC=1` and wait via Baton MCP (`baton_await_approval`) instead of blocking shell commands. Requests coalesce cleanly into the Hub's 15s push window and 12h Pending Inbox so the human can unblock the entire swarm with one **Batch Approve** tap in `baton-gui`.
- **Suggest a bounded Scoped L1 Lease for large batches**: When executing a multi-PR batch on feature branches, tell the user they can tap **Approve + Next N Hours** or configure a **Recurring Time Window** in `baton-gui` (high-risk actions and protected branches remain hard-blocked).
- **Avoid unnecessary re-signs**: Finish code review, slimming, and squash/amend preparation before asking for repeated final signatures.
- **Draft WIP fallback only when permitted**: Only leave intermediate WIP commits unsigned on draft feature branches when the user or repository workflow explicitly permits it (for example, when GitHub Squash/Merge signs `main`). Never push unsigned commits to protected branches.

---

## 6. Outcome handling (non-negotiable)

| Outcome | Required behavior |
| --- | --- |
| **`approved`** | Proceed with the authorized action. |
| **`denied`** | **STOP immediately.** Do not retry automatically, do not re-submit with different wording, and **never** bypass with `--no-gpg-sign` or alternate keys. Report the denial and device/error detail to the user. |
| **`expired` / `cancelled` / Hub unreachable** | Do not loop silently. Report the state to the user. Fall back to `git commit --no-gpg-sign` **only** when the workflow or user explicitly allows unsigned commits, and state clearly in your reply/PR that the commit is unsigned. |

---

## 7. Hard security and hardware-key redlines

- **Never modify Git signing configuration** (`gpg.format`, `gpg.ssh.program`, `user.signingkey`, `commit.gpgsign`) to work around a Baton prompt or failure.
- **Never read, print, copy, or alter** Hub PKI private keys, `client.token`, or device registrations.
- **Never uninstall or wipe `baton-gui`** or clear OS enclave/keychain/keystore storage on user devices—hardware enclave keys are non-exportable.
- **Never attempt to automate, mock, or bypass** biometric or hardware confirmation prompts.
