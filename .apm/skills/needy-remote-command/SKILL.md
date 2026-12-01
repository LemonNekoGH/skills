---
name: needy-remote-command
description: Run commands, manage detached processes, and copy files on remote machines enrolled as needy runners. Use when executing shell or CLI tasks on a remote runner, transferring artifacts or logs between local and remote hosts, or when another skill delegates remote host operations to $needy-remote-command.
---

# Needy Remote Command

Execute commands, manage background processes, and copy files on remote machines enrolled as `needy` runners.

## 1. Discover and resolve the runner

Never hardcode runner names, IP addresses, or control-plane addresses. Always query the live runner registry first:

```sh
needy runner ls -o json
```

Each entry includes `name`, `status`, `capabilities.executor`, `host.os`, `host.arch`, and `labels`.

Resolve the target runner in this order:

1. **Name match**: Match the user's machine name case-insensitively against `name` (runner names are lowercase DNS labels, while users often write mixed case like `WorkPC`).
2. **Label or OS match**: If the user refers to a capability or platform rather than a name (for example, "the Windows machine" or "the Android USB host"), filter by `labels` and `host.os`.
3. **Disambiguate**: If multiple online runners match, list the candidates with their `host.os` and `labels`, then ask the user which runner to use.

Require `status == "online"` and `"native"` in `capabilities.executor` (unless the user explicitly targets another executor type).

If the user explicitly targets the control-plane host itself (which may not appear in `needy runner ls`), use `--host` in place of `--runner <RUNNER>` on `needy proc exec` and `needy fs cp`.

### Strict failure boundary

If the target runner is missing, offline, or unreachable:

- Stop immediately and report the runner status from `needy runner ls -o json` (or the `needy` CLI error).
- Give concrete checks: run `needy config context check` to verify the active control plane and credentials, verify the runner host is reachable on the overlay/LAN, and check that `needy runner serve` is running on that machine.
- **Never bypass a failed or offline runner by opening a remote DeskFleet session, falling back to SSH, or switching transports unless the user explicitly asks you to.**

## 2. Run non-interactive commands

Default to `-n -T` on every non-interactive agent command:

```sh
needy proc exec -n -T --runner <RUNNER> -- <COMMAND...>
```

- `-n` disables stdin forwarding so commands like `adb` do not hang waiting for stdin EOF.
- `-T` forces pipes and keeps `stdout` and `stderr` separate.
- Add `--cwd <REMOTE_DIR>` to set the working directory and `-e KEY=VALUE` (repeatable) to inject environment variables.
- Add `-o json` when you need a single structured JSON result after exit (or `-o ndjson` for streaming events).
- Pass `--context <CTX>` or `--address <ADDR>` only when targeting a non-default control plane.

## 3. Adapt to the runner OS

Check `host.os` from `needy runner ls -o json` before constructing commands. Read [OS and process patterns](references/os-and-process-patterns.md) for quoting, shell wrappers, encoding, and detached log capture details.

- **Direct argv first**: For single commands on any OS, pass the executable and arguments directly after `--` (for example, `-- adb devices -l`) without wrapping in a shell.
- **Windows (`host.os == "windows"`)**: Use `powershell -NoProfile -Command '...'` (or `pwsh -NoProfile -Command '...'` when PowerShell 7 is installed) or `cmd /c "..."` only when you need pipes, redirection, globbing, or multiple commands. Account for `\r\n` line endings, backslash paths, and UTF-8 output encoding.
- **Linux and macOS (`host.os == "linux"` or `"macos"`)**: Use `sh -c '...'` when you need pipes, redirection, or compound commands.

## 4. Manage long-running processes

Never run a blocking command (`adb logcat`, packet capture, file watchers, temporary servers) in the foreground of `needy proc exec`.

1. **Start detached** with `-d` and record the returned `<PROCESS_ID>`:
   ```sh
   needy proc exec -d -n -T --runner <RUNNER> -- <COMMAND...>
   ```
2. **Prefer remote log files over `proc attach`**: `needy proc attach --read-only <PROCESS_ID>` streams until the process exits or detaches, which blocks non-interactive agent terminals. For log capture, redirect stdout/stderr to a file inside a task-owned remote temp directory, inspect it with bounded reads or `needy fs cp`, and use `needy proc ls --runner <RUNNER> -o json` to check process state. Use `proc attach --read-only` only when bounded by a timeout or short expected exit.
3. **Always clean up**: Before finishing—even after an error—stop every process this task started:
   ```sh
   needy proc kill <PROCESS_ID>
   ```
   Escalate with `needy proc kill -s SIGKILL <PROCESS_ID>` if it does not exit, then verify with `needy proc ls --runner <RUNNER> -o json`. Never kill processes you did not start.

## 5. Copy files between local and remote

Use `needy fs cp` for build artifacts, scripts, logs, and screenshots:

```sh
# Local file or directory -> remote directory
needy fs cp --runner <RUNNER> <LOCAL_SRC> remote:<REMOTE_DIR>

# Remote file or directory -> local directory
needy fs cp --runner <RUNNER> remote:<REMOTE_PATH> <LOCAL_DIR>
```

- The destination must be an **existing directory** (`remote:<REMOTE_DIR>` or `<LOCAL_DIR>`), not a renamed file path.
- Create a dedicated remote scratch directory per task (for example, `%TEMP%\needy-<task>` on Windows or `/tmp/needy-<task>` on Unix) before uploading or writing temporary logs, and remove it when the task completes unless the user asks to keep it.

## 6. Report cleanly

When reporting results, include:

- The resolved runner name and `host.os`.
- The key command outcomes and exit status on failure.
- Any local paths of pulled artifacts, and confirmation that task-owned detached processes and temporary remote files were cleaned up.
