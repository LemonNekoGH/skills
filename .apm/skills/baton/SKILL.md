---
name: baton
description: Hardware-backed Git commit/tag signing, SSH and sudo approval wrapping, async MCP approval waiting, multi-agent signing etiquette, and read-only Baton diagnostics. Use whenever a repo or environment uses Baton for Git signing (`gpg.ssh.program`), returns `approval required (request_id=...)` under `BATON_ASYNC=1`, exposes Baton MCP tools (`baton_status`, `baton_list_pending`, `baton_await_approval`), needs `baton run` / `baton agent` for SSH or `sudo`, coordinates signing across parallel agents or swarms, or needs `batonctl` troubleshooting. Do not use to alter Git signing config, revoke devices without explicit instruction, or bypass human denials.
---

# Baton

Operate cleanly with Baton v2's hardware-backed signing and approval system (`baton`, `batonctl`, `baton-gui`, and Baton MCP) without spamming prompts, creating duplicate requests, or violating hardware-key boundaries.

## How Baton resolves a request

Every signing request passes through the same deterministic three-tier chain (no presence guessing):

1. **Scoped L1 Auto-Allow Lease** *(when Hub `--l1-signer` is enabled)*: Pre-authorized by an L0 hardware key via **Batch Approve Inbox** (includes a short retry grace window), **Approve + Next N Hours**, or a **Recurring Time Window**. Re-verified against the issuer's hardware control key before every signature. **Hard-blocked** for high-risk actions (`sudo`, `root` SSH, and protected branches such as `main` or release branches).
2. **Local Desktop Upstream SSH Agent Provider** *(synchronous callers via `baton provider`, e.g. 1Password, YubiKey, KeePassXC, `ssh-agent`)*: Unlocked desktop signs immediately; OS screen lock fast-skips (`423 Locked`); a 12s timeout sets a 5-minute cooldown; an explicit deny aborts the entire chain.
3. **Hub Pending Inbox + `baton-gui` Hardware Enclave L0 Approval** *(Apple Secure Enclave, Android StrongBox/TEE, Windows TPM 2.0 + Hello, Linux TPM 2.0 + polkit)*: Biometric confirmation with WYSIWYS SHA-512 verification, 15s coalesced push notifications (bypassed immediately for high-risk requests), up to 12h async Pending Inbox TTL, and one-tap batch Inbox approval.

---

## 1. Git commit and tag signing

### Default synchronous flow

When Git is configured to sign with Baton (`gpg.ssh.program`), run normal signed commands first—do **not** pass `--no-gpg-sign` preemptively:

```sh
git commit -m "feat: add feature"
git tag -s v1.2.3 -m "Release v1.2.3"
```

When verification is useful, confirm the signature with:

```sh
git log -1 --show-signature
```

Look for `Good "git" signature`.

### Non-blocking async flow (`BATON_ASYNC=1` + Baton MCP)

Use async mode when your shell tool has a short command timeout or the human is away from the keyboard and may approve later (up to the Hub's async TTL, default 12h):

1. Run the Git command with `BATON_ASYNC=1`:

   ```sh
   BATON_ASYNC=1 git commit -m "feat: add feature"
   ```

   - If an active Scoped L1 Lease matches the repo/branch/kind, the Hub still signs immediately and `git commit` exits `0`.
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

   - `timeout_seconds` defaults to `300` and supports up to `604800`.
   - Leave `mode` as `"auto"` (default) so Baton MCP negotiates MCP Tasks -> URL Elicitation -> Progress heartbeats automatically.

3. Resume after `approved`:
   - If the user approved via **Batch Approve** (short retry grace) or **Approve + Next N Hours** / an active **Scoped L1 Lease**, re-running `git commit ...` hits the active L1 lease and signs immediately.
   - Because `git commit` generates a fresh commit timestamp/payload on retry, a single one-off L0 approval without an active L1 lease will cause a fresh `git commit` to create a new request. Check `baton_list_pending` before retrying so you do not stack duplicate cards.

### Deduplicate before retrying

If a synchronous `git commit` times out in your shell tool or disconnects, **the Pending Inbox card stays alive on the Hub**. Always call `baton_list_pending` (or `batonctl get requests`) before re-running `git commit` so you do not flood `baton-gui` with duplicate pending cards.

---

## 2. Wrapping SSH, `sudo`, and remote commands

Use `baton run` to run a command with an ephemeral Baton OpenSSH Agent (`SSH_AUTH_SOCK`) and clear WYSIWYS approval metadata shown in `baton-gui`:

```sh
baton run --target "<host-or-node>" --reason "<concise purpose>" -- ssh <user>@<host> "<command>"
```

- Pass `--sudo` when invoking `sudo` (`pam_ssh_agent_auth`) or root-privileged operations:

  ```sh
  baton run --sudo --target "<host-or-node>" --reason "Restart service for verification" -- ssh <user>@<host> "sudo systemctl restart <service>"
  ```

  `--sudo` explicitly disables Scoped L1 auto-allow leases so privileged actions always require live hardware confirmation.
- Use `baton agent` only when a persistent OpenSSH Agent Unix socket or Windows Named Pipe is explicitly required by the workflow.

---

## 3. Read-only preflight and diagnostics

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

## 4. Multi-agent and swarm etiquette

Parallel agents (such as `$issue-swarm` workers) can easily create alert fatigue if every worker fires hardware prompts simultaneously:

- **Serialize or coalesce signing**: Coordinate final commits across workers rather than letting many agents trigger live biometric prompts at the same instant. Grouping routine requests lets the Hub's 15s push coalescing window bundle notifications for one-tap Batch Approve in `baton-gui`.
- **Suggest a bounded Scoped L1 Lease for large batches**: When executing a multi-PR batch on feature branches, tell the user they can tap **Approve + Next N Hours** or configure a **Recurring Time Window** in `baton-gui` (high-risk actions and protected branches remain hard-blocked).
- **Avoid unnecessary re-signs**: Finish code review, slimming, and squash/amend preparation before asking for repeated final signatures.
- **Draft WIP fallback only when permitted**: Only leave intermediate WIP commits unsigned on draft feature branches when the user or repository workflow explicitly permits it (for example, when GitHub Squash/Merge signs `main`). Never push unsigned commits to protected branches.

---

## 5. Outcome handling (non-negotiable)

| Outcome | Required behavior |
| --- | --- |
| **`approved`** | Proceed with the authorized action. |
| **`denied`** | **STOP immediately.** Do not retry automatically, do not re-submit with different wording, and **never** bypass with `--no-gpg-sign` or alternate keys. Report the denial and device/error detail to the user. |
| **`expired` / `cancelled` / Hub unreachable** | Do not loop silently. Report the state to the user. Fall back to `git commit --no-gpg-sign` **only** when the workflow or user explicitly allows unsigned commits, and state clearly in your reply/PR that the commit is unsigned. |

---

## 6. Hard security and hardware-key redlines

- **Never modify Git signing configuration** (`gpg.format`, `gpg.ssh.program`, `user.signingkey`, `commit.gpgsign`) to work around a Baton prompt or failure.
- **Never read, print, copy, or alter** Hub PKI private keys, `client.token`, or device registrations.
- **Never uninstall or wipe `baton-gui`** or clear OS enclave/keychain/keystore storage on user devices—hardware enclave keys are non-exportable.
- **Never attempt to automate, mock, or bypass** biometric or hardware confirmation prompts.
