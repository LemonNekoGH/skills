# Remote-LAN discovery and debugging over a needy runner

Use this workflow when a target device is on the **remote runner's local network** (which the local machine may not be able to route to directly). Run all discovery and debugging commands from the remote runner via `$needy-remote-command`.

## 1. Inspect the remote runner's network context

Identify the active LAN interface and subnet on the runner before searching for devices:

- **Windows (`host.os == "windows"`)**:
  ```sh
  needy proc exec -n -T --runner <RUNNER> -- \
    powershell -NoProfile -Command \
    'Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } | Select-Object InterfaceAlias,IPAddress,PrefixLength | Format-Table -AutoSize'
  ```
- **Linux**:
  ```sh
  needy proc exec -n -T --runner <RUNNER> -- ip -4 -br addr
  ```
- **macOS**:
  ```sh
  needy proc exec -n -T --runner <RUNNER> -- sh -c 'ifconfig | grep -E "^[a-z0-9]+:|inet "'
  ```

## 2. Discover candidate devices gently

Prefer passive or targeted discovery first. Do not run broad aggressive port scans across a subnet unless the user explicitly approves and narrows the scope.

1. **User-supplied address**: If the user gave an IP or `.local` hostname, verify reachability directly from the runner (`ping -n 2 <HOST>` on Windows; `ping -c 2 <HOST>` on Unix).
2. **ARP / neighbor table** (fast, passive):
   - Windows: `arp -a`
   - Linux: `ip neigh`
   - macOS: `arp -a`
3. **mDNS / Bonjour discovery**:
   - Android wireless debugging: `adb mdns services`
   - iOS paired Wi-Fi devices (macOS runner): `xcrun devicectl list devices`
   - Linux: `avahi-browse -a -t -r` (note `-t` terminates automatically so it does not hang)
   - macOS: `dns-sd` runs indefinitely—if used, run with a strict timeout or detached for a few seconds, then `needy proc kill <PROCESS_ID>` and read the captured output file.
   - Windows: `Resolve-DnsName <name>.local` when the hostname is known, or `adb mdns services` for Android devices.

If multiple hosts match, report their IP, MAC/interface, or advertised service name and ask the user to confirm the target before sending mutating debug commands.

## 3. Connect and debug over the remote LAN

- **Android Wireless ADB**: Follow [Android workflow](android.md) (`adb pair` if needed → `adb connect <IP>:<PORT>` → lock `-s <IP>:<PORT>`).
- **iOS Wi-Fi debugging**: Follow [iOS workflow](ios.md) (`xcrun devicectl --device <UDID>` on macOS, or `pymobiledevice3` where Wi-Fi pairing is already enabled).
- **HTTP / REST / DevTools endpoints**: Probe from the runner with bounded timeouts:
  ```sh
  # Unix or Windows (curl.exe on Windows to avoid PowerShell's curl alias)
  needy proc exec -n -T --runner <RUNNER> -- \
    curl.exe -fsS --max-time 10 "http://<DEVICE_IP>:<PORT>/health"
  ```
  (Use `curl` on Linux/macOS; on Windows PowerShell, call `curl.exe` explicitly or `Invoke-RestMethod -TimeoutSec 10`.)
- **SSH endpoints**: Always force non-interactive mode so SSH never hangs waiting for a password or host-key prompt:
  ```sh
  needy proc exec -n -T --runner <RUNNER> -- \
    ssh -o BatchMode=yes -o ConnectTimeout=10 <USER>@<DEVICE_IP> "<REMOTE_CMD>"
  ```
  If key auth or `known_hosts` verification fails, stop and report the exact authentication requirement to the user.

## 4. Artifact retrieval and cleanup

- Save larger HTTP responses, packet captures, or device logs into `<REMOTE_DIR>` on the runner, then copy them back with `needy fs cp`.
- Kill any detached watchers or mDNS/log probes started on the runner and verify with `needy proc ls --runner <RUNNER> -o json`.
- Disconnect temporary wireless ADB sessions (`adb disconnect <IP>:<PORT>`) only if the user asks to tear down the pairing/connection; otherwise state clearly that the wireless connection remains active.
