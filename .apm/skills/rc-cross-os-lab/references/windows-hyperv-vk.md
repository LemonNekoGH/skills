# Windows Hyper-V Virtual Kubelet and GPU-P

Use a Hyper-V VM managed by `hyperv-vk` whenever a Windows workspace needs an interactive desktop, DWM composition, D3D11 screen capture, or hardware video encoding. Windows containers run headless by default and cannot satisfy graphical desktop workloads.

All host commands execute through `$needy-remote-command` on the resolved Windows runner (`needy proc exec -n -T --runner <WIN_RUNNER> -- ...`). During **one-time host administrator setup or repair (Part B)**, if a host command requires UAC elevation or an admin-only Hyper-V privilege that the runner lacks, stop and ask the host administrator to elevate or authorize the operation. During **routine automated verification inside ephemeral `rc` VMs (Part A)**, never pause waiting for a human to click an OS popup inside the VM—pre-bake all required guest permissions, services, and runtimes into `<TEMPLATE_VHDX>`.

---

## Part A: Routine Workspace scheduling and day-2 operation

Use this section for normal E2E and desktop testing on an already-enrolled `hyperv-vk` node. Do **not** alter host base VHDX templates or Hyper-V GPU-P settings during routine test runs.

### 1. Create the Windows Workspace with the Windows `StorageClass`

If the cluster's default `StorageClass` is Linux-only (such as `local-path` with `WaitForFirstConsumer`), creating a Windows Workspace without `--storage-class` leaves its home PVC stuck `Pending` (and can trigger an unschedulable Linux helper Pod). Pass the Windows `StorageClass` explicitly:

```sh
rcctl --kubeconfig <KUBECONFIG> workspace create <WIN_WS> \
  --os windows \
  --storage-class <WINDOWS_STORAGE_CLASS>

# Verify Pod scheduling and resolved Hyper-V guest IP
kubectl --kubeconfig <KUBECONFIG> -n <NAMESPACE> get pod -o wide
```

Verify basic command execution with `rcctl --kubeconfig <KUBECONFIG> exec <WIN_WS> -- cmd /c ver`.

### 2. Reach guest SSH and CDP through `<WIN_RUNNER>`

Hyper-V guest VMs usually sit on an internal Hyper-V NAT vSwitch (private RFC1918 subnet reachable only from the Hyper-V host). Never assume `<POD_IP>` is directly routable from another machine:

- Start detached SSH tunnels (`ssh -N -L` for guest CDP or `ssh -N -R` for loopback relays) **on `<WIN_RUNNER>`** via `needy proc exec -d -n -T --runner <WIN_RUNNER> -- ...`, using the guest SSH key configured for your `rc` cluster.
- When the test driver runs on a different host, forward the exposed port from `<WIN_RUNNER>` over your overlay network or a port-forward bridge rather than attempting direct routes to `<POD_IP>`.
- To troubleshoot `hyperv-vk` scheduling or VM boot failures, inspect the `hyperv-vk` service logs on `<WIN_RUNNER>` and `kubectl describe pod <WIN_POD>`.

### 3. Host long-lived daemons and GUI apps in Interactive Session 1

#### Why launching directly over Win32-OpenSSH fails

Do **not** start `rc-kube.exe serve` or GUI desktop applications directly as background children of an SSH command:

- Win32-OpenSSH places spawned processes in a Windows Job Object configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`. When the SSH connection exits, Windows terminates every background child immediately.
- SSH sessions do not attach to the logged-in interactive desktop (Console Session 1), so screen capture, DWM, and GUI windows fail or render blank.

#### Register an Interactive Scheduled Task instead

Host long-lived desktop apps (or `rc-kube.exe serve` inside a template) through Windows Task Scheduler bound to `<VM_USER>`'s interactive logon session:

```powershell
$action = New-ScheduledTaskAction `
  -Execute "<APP_EXE>" `
  -Argument "<APP_ARGS>"

$trigger = New-ScheduledTaskTrigger -AtLogOn -User "<VM_USER>"

$principal = New-ScheduledTaskPrincipal `
  -UserId "<VM_USER>" `
  -LogonType Interactive `
  -RunLevel Highest

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Seconds 0) `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask `
  -TaskName "<TASK_NAME>" `
  -Action $action `
  -Trigger $trigger `
  -Principal $principal `
  -Settings $settings `
  -Force

Start-ScheduledTask -TaskName "<TASK_NAME>"
```

#### Avoiding `rc-kube` `CREATE_NO_WINDOW` when visible windows are needed

`rc-kube` spawns non-interactive exec children with `CREATE_NO_WINDOW`. A console command or script launched directly through `rcctl exec` will have no visible window on the desktop, making screen-capture verification show a static background.

Whenever you need a visible GUI or console window on the Windows desktop (for example, a live ticking terminal window during remote desktop verification), register and run a one-shot Interactive Scheduled Task:

```powershell
$action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoExit -Command `"while (`$true) { Get-Date -Format 'HH:mm:ss.fff'; Start-Sleep -Milliseconds 500 }`""
$principal = New-ScheduledTaskPrincipal -UserId "<VM_USER>" -LogonType Interactive
Register-ScheduledTask -TaskName "rc-visible-console" -Action $action -Principal $principal -Force
Start-ScheduledTask -TaskName "rc-visible-console"
```

Remove temporary tasks with `Unregister-ScheduledTask -TaskName "rc-visible-console" -Confirm:$false` during cleanup.

### 4. Verify GPU-P health inside the guest

Confirm the partitioned GPU reports `Status: OK` (no Code 43) inside the VM:

```powershell
Get-CimInstance Win32_VideoController | Select-Object Name, Status, DriverVersion
```

Then run your application's encoder probe inside Console Session 1 to confirm hardware `h264` / `h265` / `av1` availability.

---

## Part B: Initial Hyper-V host and template setup (one-time / repair)

Use this section only when provisioning a new `hyperv-vk` host, rebuilding the generalized base VHDX, or diagnosing a broken GPU-P setup (`D3D11CreateDevice` `0x887A0004` or `0xC0000135` missing DLL exits).

### 1. Unattended Gen2 UEFI template VHDX and per-Pod differencing disks

1. **Base template VHDX (`<TEMPLATE_VHDX>`)**:
   - Build a Generation 2 (UEFI) Windows 11 image using unattended installation (`autounattend.xml`).
   - Pre-configure automatic console logon for `<VM_USER>` (so Console Session 1 is always logged in after boot), enable Win32-OpenSSH (`sshd`), register the `rc-kube-serve` Interactive Scheduled Task, install required base runtimes, and stage `rc-kube.exe`.
   - Mark `<TEMPLATE_VHDX>` read-only once generalized so concurrent Pods can safely share it as a parent disk.
2. **Per-Pod differencing VHDX**:
   - For each scheduled Pod, `hyperv-vk` creates an isolated differencing disk backed by `<TEMPLATE_VHDX>`:
     ```powershell
     New-VHD -ParentPath "<TEMPLATE_VHDX>" -Path "<POD_VHDX>" -Differencing
     ```
   - Deleting the Workspace tears down the VM, deletes `<POD_VHDX>`, and lets the Windows storage provisioner reclaim the PV cleanly.
3. **Hyper-V KVP network and hostname injection**:
   - Push static IP, subnet mask, gateway, DNS servers, and hostname from the Hyper-V host into the guest via `Msvm_KvpExchangeComponent` (visible in the guest registry under `HKLM:\SOFTWARE\Microsoft\Virtual Machine\External`).
   - A guest boot script reads those KVP keys, applies the static network configuration and computer name, and brings the guest online at `<POD_IP>` without relying on external DHCP leases.

### 2. Hyper-V GPU-P (GPU Partitioning) hardware acceleration

Without GPU-P, the guest only exposes `Microsoft Hyper-V Video` (basic display adapter). Direct3D 11 initialization (`D3D11CreateDevice`) fails with `0x887A0004` (`DXGI_ERROR_UNSUPPORTED`), blocking DXGI desktop duplication and hardware encoders (`h264`, `h265`, `av1`).

#### Host-side VM configuration (VM powered off)

Run these commands on the Hyper-V host (requires Administrator privileges—stop and ask the user if elevation is blocked by UAC):

```powershell
Stop-VM -Name "<VM_NAME>" -Force

# Required for GPU-P: disable checkpoints, enable Write-Combining, and expand MMIO apertures.
# For GPUs with 12 GB+ VRAM (e.g., RTX 4070 / RTX 3060), HighMemoryMappedIoSpace 8GB causes UEFI to hang at boot;
# use LowMemoryMappedIoSpace 3GB and HighMemoryMappedIoSpace 32GB instead.
Set-VM -Name "<VM_NAME>" `
  -CheckpointType Disabled `
  -GuestControlledCacheTypes $true `
  -LowMemoryMappedIoSpace 3GB `
  -HighMemoryMappedIoSpace 32GB

# Attach a GPU partition adapter (omit -InstancePath to let Hyper-V pick the default partitionable GPU)
Add-VMGpuPartitionAdapter -VMName "<VM_NAME>"
Set-VMGpuPartitionAdapter -VMName "<VM_NAME>" `
  -MinPartitionVRAM 80000000 -MaxPartitionVRAM 100000000 -OptimalPartitionVRAM 100000000 `
  -MinPartitionEncode 80000000 -MaxPartitionEncode 100000000 -OptimalPartitionEncode 100000000 `
  -MinPartitionDecode 80000000 -MaxPartitionDecode 100000000 -OptimalPartitionDecode 100000000 `
  -MinPartitionCompute 80000000 -MaxPartitionCompute 100000000 -OptimalPartitionCompute 100000000
```

> **MMIO sizing for 12 GB+ VRAM GPUs:** On GPUs with 12 GB or more VRAM (such as RTX 4070 or RTX 3060), `-HighMemoryMappedIoSpace 8GB` is too small and causes the Gen2 UEFI firmware to hang during boot. Always configure `-LowMemoryMappedIoSpace 3GB` and `-HighMemoryMappedIoSpace 32GB`.

#### Sync host GPU driver store and VC++ runtime into the guest

Hyper-V GPU-P requires the guest to carry the exact host driver binaries. Sync dynamically rather than hardcoding version numbers:

1. **Locate host GPU driver files** on the Hyper-V host:
   ```powershell
   # Example for NVIDIA hosts (adapt pattern for AMD/Intel GPUs)
   Get-ChildItem "C:\Windows\System32\DriverStore\FileRepository" -Directory -Filter "nv_dispig.inf_*"
   Get-ChildItem "C:\Windows\System32" -Filter "nv*.dll"
   ```
2. **Copy into the guest** (either by mounting `<TEMPLATE_VHDX>` offline on the host or copying over SSH once booted):
   - Copy the matching `nv_dispig.inf_*` directory into `<GUEST_SYS>\System32\HostDriverStore\FileRepository\`.
   - Copy the host `nv*.dll` files (including `nvEncodeAPI64.dll`, `nvcuvid.dll`, `nvapi64.dll`, `nvcuda.dll`) into `<GUEST_SYS>\System32\`.
3. **Install or sync VC++ 2015–2022 x64 runtime DLLs**:
   - Missing `vcruntime140.dll`, `vcruntime140_1.dll`, or `msvcp140.dll` causes native Node addons and hardware encoder helpers to crash immediately with exit code `0xC0000135` (`STATUS_DLL_NOT_FOUND`).
   - Install the official Microsoft VC++ 2015–2022 x64 redistributable in the template VHDX (or copy the runtime DLLs into `C:\Windows\System32\`).
