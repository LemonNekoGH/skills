# Windows Hyper-V Virtual Kubelet and GPU-P

Use a Hyper-V VM managed by `hyperv-vk` whenever a Windows workspace needs an interactive desktop, DWM composition, D3D11 screen capture, or hardware video encoding. Windows containers run headless by default and cannot satisfy graphical desktop workloads.

All host commands execute through `$needy-remote-command` on the resolved Windows runner (`needy proc exec -n -T --runner <WIN_RUNNER> -- ...`). If a host command requires UAC elevation or an admin-only Hyper-V privilege that the runner lacks, stop and ask the user to elevate or authorize the operation.

## 1. Unattended Gen2 UEFI template VHDX and per-Pod differencing disks

1. **Base template VHDX (`<TEMPLATE_VHDX>`)**:
   - Build a Generation 2 (UEFI) Windows 11 image using unattended installation (`autounattend.xml`).
   - Pre-configure automatic console logon for `<VM_USER>` (so Console Session 1 is always logged in after boot), enable Win32-OpenSSH (`sshd`), install required base runtimes, and stage `rc-kube.exe`.
   - Mark `<TEMPLATE_VHDX>` read-only once generalized so concurrent Pods can safely share it as a parent disk.
2. **Per-Pod differencing VHDX**:
   - For each scheduled Pod, `hyperv-vk` creates an isolated differencing disk backed by `<TEMPLATE_VHDX>`:
     ```powershell
     New-VHD -ParentPath "<TEMPLATE_VHDX>" -Path "<POD_VHDX>" -Differencing
     ```
   - Deleting the Pod tears down the VM and deletes `<POD_VHDX>` without modifying the base template.
3. **Hyper-V KVP network and hostname injection**:
   - Push static IP, subnet mask, gateway, DNS servers, and hostname from the Hyper-V host into the guest via `Msvm_KvpExchangeComponent` (visible in the guest registry under `HKLM:\SOFTWARE\Microsoft\Virtual Machine\External`).
   - A guest boot script reads those KVP keys, applies the static network configuration and computer name, and brings the guest online at `<POD_IP>` without relying on external DHCP leases.

## 2. Interactive Session 1 hosting via Task Scheduler

### Why launching directly over Win32-OpenSSH fails

Do **not** start `rc-kube.exe serve` or GUI desktop applications directly as background children of an SSH command:

- Win32-OpenSSH places spawned processes in a Windows Job Object configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`. When the SSH connection exits, Windows terminates every background child immediately.
- SSH sessions do not attach to the logged-in interactive desktop (Console Session 1), so screen capture, DWM, and GUI windows fail or render blank.

### Register an Interactive Scheduled Task instead

Host `rc-kube.exe serve` (and any long-lived desktop agent) through Windows Task Scheduler bound to `<VM_USER>`'s interactive logon session:

```powershell
$action = New-ScheduledTaskAction `
  -Execute "C:\rc\rc-kube.exe" `
  -Argument "serve --listen 0.0.0.0:<RC_KUBE_PORT>"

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
  -TaskName "rc-kube-serve" `
  -Action $action `
  -Trigger $trigger `
  -Principal $principal `
  -Settings $settings `
  -Force

Start-ScheduledTask -TaskName "rc-kube-serve"
```

### Avoiding `rc-kube` `CREATE_NO_WINDOW` when visible windows are needed

`rc-kube` spawns non-interactive exec children with `CREATE_NO_WINDOW`. A console command or script launched directly through `rc-kube` will have no visible window on the desktop, making screen-capture verification show a static background.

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

## 3. Hyper-V GPU-P (GPU Partitioning) hardware acceleration

Without GPU-P, the guest only exposes `Microsoft Hyper-V Video` (basic display adapter). Direct3D 11 initialization (`D3D11CreateDevice`) fails with `0x887A0004` (`DXGI_ERROR_UNSUPPORTED`), blocking DXGI desktop duplication and hardware encoders (`h264`, `h265`, `av1`).

### Host-side VM configuration (VM powered off)

Run these commands on the Hyper-V host (requires Administrator privileges—stop and ask the user if elevation is blocked by UAC):

```powershell
Stop-VM -Name "<VM_NAME>" -Force

# Required for GPU-P: disable checkpoints, enable Write-Combining, and expand MMIO apertures
Set-VM -Name "<VM_NAME>" `
  -CheckpointType Disabled `
  -GuestControlledCacheTypes $true `
  -LowMemoryMappedIoSpace 1GB `
  -HighMemoryMappedIoSpace 8GB

# Attach a GPU partition adapter (omit -InstancePath to let Hyper-V pick the default partitionable GPU)
Add-VMGpuPartitionAdapter -VMName "<VM_NAME>"
Set-VMGpuPartitionAdapter -VMName "<VM_NAME>" `
  -MinPartitionVRAM 80000000 -MaxPartitionVRAM 100000000 -OptimalPartitionVRAM 100000000 `
  -MinPartitionEncode 80000000 -MaxPartitionEncode 100000000 -OptimalPartitionEncode 100000000 `
  -MinPartitionDecode 80000000 -MaxPartitionDecode 100000000 -OptimalPartitionDecode 100000000 `
  -MinPartitionCompute 80000000 -MaxPartitionCompute 100000000 -OptimalPartitionCompute 100000000
```

### Sync host GPU driver store and VC++ runtime into the guest

Hyper-V GPU-P requires the guest to carry the exact host driver binaries. Sync dynamically rather than hardcoding version numbers:

1. **Locate host GPU driver files** on the Hyper-V host:
   ```powershell
   # Example for NVIDIA hosts (adapt pattern for AMD/Intel GPUs)
   Get-ChildItem "C:\Windows\System32\DriverStore\FileRepository" -Directory -Filter "nv_dispig.inf_*"
   Get-ChildItem "C:\Windows\System32" -Filter "nv*.dll"
   ```
2. **Copy into the guest** (either by mounting `<POD_VHDX>` offline on the host or copying over SSH/SMB once booted):
   - Copy the matching `nv_dispig.inf_*` directory into `<GUEST_SYS>\System32\HostDriverStore\FileRepository\`.
   - Copy the host `nv*.dll` files (including `nvEncodeAPI64.dll`, `nvcuvid.dll`, `nvapi64.dll`, `nvcuda.dll`) into `<GUEST_SYS>\System32\`.
3. **Install or sync VC++ 2015–2022 x64 runtime DLLs**:
   - Missing `vcruntime140.dll`, `vcruntime140_1.dll`, or `msvcp140.dll` causes native Node addons and hardware encoder helpers to crash immediately with exit code `0xC0000135` (`STATUS_DLL_NOT_FOUND`).
   - Install the official Microsoft VC++ 2015–2022 x64 redistributable in the template VHDX (or copy the runtime DLLs into `C:\Windows\System32\`).

### Verify GPU-P inside Session 1

Boot the VM and verify from inside the guest:

```powershell
Get-CimInstance Win32_VideoController | Select-Object Name, Status, DriverVersion
```

Confirm the partitioned GPU reports `Status: OK` (no Code 43) and run your application's encoder probe to confirm hardware `h264` / `h265` / `av1` availability.
