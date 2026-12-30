# Baton Host & Client Setup

One-time provisioning reference to make `git commit`, `git tag -s`, `ssh`, `git push`, `sudo`, and AI Agent MCP approvals work transparently with Baton v2.

Keep all deployment-specific hostnames, overlay IPs, and tokens in personal dotfiles or secret stores—never commit them to public repositories.

---

## 1. Hub (`baton serve`) and `baton-gui` enrollment

1. Start the persistent Hub on your always-on host (keep `--data-dir` on persistent storage, never `/tmp`, so PKI and enrolled devices survive restarts):

   ```sh
   baton serve \
     --listen :18443 \
     --data-dir ~/.local/share/baton/data \
     --hub-name <hub-name> \
     --tls-ip <hub-overlay-ip> \
     --mcp-listen <hub-overlay-ip>:18910 \
     --l1-signer secure-enclave \
     --print-pair-qr
   ```

   - Use `--l1-signer disabled` if you do not want Scoped L1 Leases, `--l1-signer secure-enclave` on macOS Apple Silicon hosts, or `--l1-signer software --allow-software-l1` only when explicitly opting into a software L1 key.
   - To generate a fresh pairing bundle later (QR on `stderr`, JSON on `stdout`):

     ```sh
     baton pair --data-dir ~/.local/share/baton/data --hub-url https://<hub-overlay-ip>:18443 --qr
     ```

2. Pair your `baton-gui` device(s) (iOS / Android via QR scan, or macOS / Windows / Linux desktop via JSON paste):
   - On Linux desktop with TPM 2.0 + polkit, install the bundled polkit policy once:

     ```sh
     sudo install -m 0644 gui/linux/polkit/ai.moeru.baton.policy /usr/share/polkit-1/actions/
     ```

3. Distribute the Hub's public CA (`pki/ca.crt`) and `client.token` (`chmod 0600`) into `BATON_DATA_DIR` (e.g. `~/.local/share/baton`) on each client machine, and export:

   ```sh
   export BATON_HUB_URL="https://<hub-overlay-ip>:18443"
   export BATON_DATA_DIR="$HOME/.local/share/baton"
   ```

4. Inspect enrolled L0 SSH public keys (and the optional Hub L1 public key):

   ```sh
   batonctl get devices
   batonctl get lease-key
   ```

   Add your enrolled L0 public key(s) (and L1 key if using Scoped L1 Leases) to GitHub **SSH and GPG keys** (as Signing Keys) and to your local `allowed_signers` file.

---

## 2. Transparent Git commit and tag signing

Configure Git once so plain `git commit` and `git tag -s` sign transparently through Baton:

```sh
git config --global gpg.format ssh
git config --global gpg.ssh.program "$(command -v baton)"
git config --global commit.gpgsign true
git config --global tag.gpgsign true
git config --global user.signingkey "<enrolled-l0-or-desktop-ssh-pubkey>"
git config --global gpg.ssh.allowedSignersFile "$HOME/.config/git/allowed_signers"
```

Put your email + enrolled L0 public key (and Hub L1 public key if enabled) in `~/.config/git/allowed_signers`:

```text
you@example.com ecdsa-sha2-nistp256 AAAA... baton-device
you@example.com ecdsa-sha2-nistp256 AAAA... baton-l1-lease
```

Verify with:

```sh
git commit --allow-empty -m "chore: verify baton git signing"
git verify-commit HEAD
```

---

## 3. Transparent SSH and `git push` (`baton agent` + optional `baton provider`)

1. *(Optional)* On each desktop running an existing SSH Agent (1Password, YubiKey, KeePassXC, `ssh-agent`), run the stateless upstream provider so unlocked desktops sign immediately and locked screens fast-skip with `423 Locked`:

   ```sh
   baton provider \
     --name <desktop-name> \
     --listen 0.0.0.0:18920 \
     --agent-socket "$UPSTREAM_SSH_AUTH_SOCK" \
     --data-dir "$BATON_DATA_DIR"
   ```

2. Run `baton agent` as a user service (launchd / systemd / Windows Task Scheduler):

   ```sh
   # macOS / Linux (Unix socket)
   baton agent \
     --socket "$HOME/.local/state/baton/agent.sock" \
     --hub-url "$BATON_HUB_URL" \
     --data-dir "$BATON_DATA_DIR" \
     --origin-host <host-name> \
     --desktop <desktop-name>=http://<desktop-ip>:18920

   # Windows (Named Pipe via go-winio)
   baton agent \
     --socket "\\.\pipe\baton-agent" \
     --hub-url "$BATON_HUB_URL" \
     --data-dir "$BATON_DATA_DIR" \
     --origin-host <host-name>
   ```

   `baton agent` caps advertised keys to 5 identities so OpenSSH servers never trip `MaxAuthTries=6`.

3. Point your shell and OpenSSH client at the Baton socket:

   ```sh
   export SSH_AUTH_SOCK="$HOME/.local/state/baton/agent.sock"
   ```

   Or in `~/.ssh/config`:

   ```sshconfig
   Host *
     IdentityAgent ~/.local/state/baton/agent.sock
   ```

---

## 4. Transparent `sudo` via `pam_ssh_agent_auth`

With `pam_ssh_agent_auth`, plain `sudo <cmd>` challenges `SSH_AUTH_SOCK`; `baton agent` automatically recognizes `pam_ssh_agent_auth` payloads as **high-risk `sudo`** and hard-blocks Scoped L1 Leases so every elevation requires live approval.

Put only your trusted L0 hardware/desktop SSH public keys in `/etc/ssh/sudo_authorized_keys` (`chmod 0644`, owned by `root`). **Never** add a Hub L1 lease key to `sudo_authorized_keys`.

### NixOS

```nix
security.pam.sshAgentAuth.enable = true;
security.pam.services.sudo.sshAgentAuth = true;
security.sudo.extraConfig = ''
  Defaults env_keep += "SSH_AUTH_SOCK"
'';
```

Add your Baton L0 public keys to `users.users.<user>.openssh.authorizedKeys.keys` (or set `security.pam.sshAgentAuth.authorizedKeysFiles`).

### Debian / Ubuntu / standard Linux

```sh
sudo apt-get install -y libpam-ssh-agent-auth

# Keep SSH_AUTH_SOCK across sudo
echo 'Defaults env_keep += "SSH_AUTH_SOCK"' | sudo tee /etc/sudoers.d/baton-ssh-auth-sock
sudo chmod 0440 /etc/sudoers.d/baton-ssh-auth-sock
sudo visudo -cf /etc/sudoers.d/baton-ssh-auth-sock
```

Prepend to `/etc/pam.d/sudo` (before `@include common-auth`):

```text
auth sufficient pam_ssh_agent_auth.so file=/etc/ssh/sudo_authorized_keys
```

### macOS

macOS does not ship `pam_ssh_agent_auth.so` and SIP protects `/usr/lib/pam/`. Build or install `pam_ssh_agent_auth.so` into a writable root-owned path (e.g. `/usr/local/lib/pam/pam_ssh_agent_auth.so` or a Nix store path), keep `SSH_AUTH_SOCK` in `/etc/sudoers.d/baton-ssh-auth-sock`, and add to `/etc/pam.d/sudo_local` (which persists across macOS updates):

```text
auth sufficient /usr/local/lib/pam/pam_ssh_agent_auth.so file=/etc/ssh/sudo_authorized_keys
```

Verify in a fresh shell (keep a second root shell open while editing PAM!):

```sh
sudo -k && sudo true
```

*(Windows privileged elevation via `baton sudo` is planned for Phase 5B.)*

---

## 5. AI Agent MCP setup (`baton mcp`)

Connect your AI coding harness to either:

- **Embedded Streamable HTTP MCP** (served by `baton serve --mcp-listen <hub-ip>:18910`):
  - Endpoint: `http://<hub-overlay-ip>:18910/mcp`
  - Header: `Authorization: Bearer <client.token>`
- **Local stdio MCP**:
  - Command: `baton mcp --hub-url "$BATON_HUB_URL" --data-dir "$BATON_DATA_DIR"`

Non-interactive / CLI MCP clients that advertise `elicitation.url` but auto-decline URL prompts are handled transparently by `mode="auto"` (falling back to `progress` heartbeats without cancelling the Hub request on `baton` PR #10 / `b97cf9f` and later; older servers require `mode="progress"`).

Verify end-to-end health once configured:

```sh
batonctl get status
batonctl get nodes
```
