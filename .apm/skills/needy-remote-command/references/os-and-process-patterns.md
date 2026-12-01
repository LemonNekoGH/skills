# OS and process patterns for needy runners

## Runner JSON fields

`needy runner ls -o json` returns an array of runner records. The fields relevant to command dispatch are:

- `name`: Canonical lowercase runner name passed to `--runner`.
- `status`: Must be `"online"` before dispatching work.
- `capabilities.executor`: Must include `"native"` for host commands.
- `host.os` / `host.arch`: Target OS (`"windows"`, `"linux"`, `"macos"`) and architecture.
- `labels`: Key-value metadata map (for example, `{"android": "true", "ios": "true", "os": "windows"}` or `{"android": "usb"}`).

## Windows runner patterns (`host.os == "windows"`)

### Prefer direct argv execution

Avoid wrapping simple commands in PowerShell or `cmd.exe`:

```sh
needy proc exec -n -T --runner <RUNNER> -- adb devices -l
needy proc exec -n -T --runner <RUNNER> -- where adb
```

### When a shell is required

Use `powershell -NoProfile -Command '...'` (single-quoted locally so `$env:...` is not expanded by the local shell) for compound commands, environment variable expansion, creating temp directories, or redirecting output:

```sh
needy proc exec -n -T --runner <RUNNER> -- \
  powershell -NoProfile -Command \
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; New-Item -ItemType Directory -Force -Path "$env:TEMP\needy-task" | Out-Null; Write-Output "$env:TEMP\needy-task"'
```

Use `cmd /c "..."` only when a command relies on `cmd.exe` syntax or `.bat`/`.cmd` semantics.

### Windows pitfalls to avoid

- **Binary stdout over pipes**: Avoid streaming raw binary payloads (for example, PNG screenshots via `adb exec-out`) directly through Windows text pipes or PowerShell pipelines, which can corrupt bytes or alter `\n` to `\r\n`. Write binary output to a remote file first, then copy it back with `needy fs cp`.
- **Quoting**: Remember your local shell (macOS/Linux `zsh`/`sh`) parses the command line first before `needy` forwards argv to Windows. Single-quote the PowerShell script argument locally when it contains `$env:...` so the local shell does not expand it.
- **Line endings**: Strip trailing `\r` when parsing captured lines locally.

## Unix runner patterns (`host.os == "linux"` or `"macos"`)

Pass single commands directly:

```sh
needy proc exec -n -T --runner <RUNNER> -- ls -la /tmp
```

Use `sh -c '...'` for pipes, redirection, or multi-step commands:

```sh
needy proc exec -n -T --runner <RUNNER> -- \
  sh -c 'mkdir -p /tmp/needy-task && command -v adb curl'
```

## Detached process capture and cleanup

When capturing continuous output (such as logs or network traces), write to a file in the task's remote scratch directory so you can inspect bounded slices without blocking on `needy proc attach`.

### Windows example

```sh
# 1. Start detached capture writing to a remote file
pid=$(needy proc exec -d -n -T --runner <RUNNER> -- \
  powershell -NoProfile -Command \
  'adb -s SERIAL logcat -v threadtime *> "$env:TEMP\needy-task\logcat.txt"')

# 2. Check running processes
needy proc ls --runner <RUNNER> -o json

# 3. Stop capture after reproducing the issue
needy proc kill "$pid"

# 4. Pull the captured log to a local directory
needy fs cp --runner <RUNNER> "remote:C:\Users\<USER>\AppData\Local\Temp\needy-task\logcat.txt" ./artifacts
```

(Resolve the exact `%TEMP%` path once at the start of the task so `remote:<REMOTE_PATH>` uses an absolute path without unexpanded `%TEMP%` tokens.)

### Unix example

```sh
pid=$(needy proc exec -d -n -T --runner <RUNNER> -- \
  sh -c 'adb -s SERIAL logcat -v threadtime > /tmp/needy-task/logcat.txt 2>&1')

needy proc ls --runner <RUNNER> -o json
needy proc kill "$pid"
needy fs cp --runner <RUNNER> remote:/tmp/needy-task/logcat.txt ./artifacts
```

### Cleanup verification

After killing task-owned process IDs:

1. Run `needy proc ls --runner <RUNNER> -o json` to confirm none of your task-owned IDs remain active.
2. Remove the remote scratch directory (`Remove-Item -Recurse -Force` on Windows; `rm -rf` on Unix) unless the user asked to keep files on the remote machine.

## Troubleshooting unreachable or offline runners

When `needy runner ls -o json` fails or shows the runner offline:

1. Run `needy config context check` to verify whether the active control plane and credentials are healthy.
2. Check whether `needy runner ls` shows a stale `last_seen_at_ms` or `status: "offline"`.
3. Report the exact error and ask the user to check network connectivity (such as EasyTier) and `needy runner serve` on the target host. Do not pivot to another remote control mechanism without explicit user instruction.
