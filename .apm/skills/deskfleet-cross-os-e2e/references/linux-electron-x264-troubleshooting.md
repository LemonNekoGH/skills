# Linux Electron and `libx264` Troubleshooting

Use this guide when Linux X11 remote desktop hosting crashes silently on `Connect` inside Electron, or when a GPU-less Linux container fails to negotiate a viewer decoder against macOS or Windows hosts.

## 1. Electron PartitionAlloc × `libx264` 2 MiB THP alignment `SIGTRAP` crash

### Applicability

- This issue occurs on Linux distributions whose `libx264` is compiled with Transparent Huge Page (THP) alignment inside `x264_malloc` (for example Ubuntu 26.04 `x86_64`).
- The pre-built Debian Trixie X11 image (`Dockerfile.linux-x11`) or `arm64` builds may not exhibit this crash—always confirm with the A/B test and `objdump` before applying any workaround.
- **Architecture guard**: The `jle` -> `jmp` byte patch below is **x86_64-only**. Never apply x86_64 opcodes to an `aarch64` (`arm64`) shared library; if an `arm64` build ever triggers PartitionAlloc's 1 MiB alignment limit, inspect the `aarch64` disassembly and patch or rebuild `libx264` without THP alignment instead.

### Symptom

- On a Linux X11 desktop container, `deskfleet.node` reports `desktopSupported: true`, valid `captureDisplays`, and `supportedVideoCodecs: ["h264"]`.
- As soon as a remote viewer clicks **Connect**, the Linux host's Electron main process exits silently with no JS stack trace.
- Kernel logs (`dmesg`) on the Linux host show a `SIGTRAP` inside the capture/encoder thread:
  ```text
  traps: input:src[...] trap int3 ip:... sp:... error:0 in deskfleet[...]
  ```

### Root cause

Affected `libx264` builds call `memalign(0x200000, size)` (2 MiB alignment) inside `x264_malloc` for allocations larger than `1.75 MiB`:

- Inside Electron, Chromium's PartitionAlloc allocator shim intercepts `memalign` and enforces `PA_CHECK(alignment <= 1 MiB)` (`0x100000`), intentionally raising `int3` (`SIGTRAP`) when `0x200000` is requested.
- Plain `node` uses glibc `memalign` directly without PartitionAlloc, so standalone Node probes succeed while Electron crashes.

### Step 1: Confirm architecture, A/B repro, and `objdump`

Verify architecture and compare plain `node` against Electron running in Node mode (`ELECTRON_RUN_AS_NODE=1`):

```sh
uname -m

# 1. Plain Node (expected: succeeds without SIGTRAP)
node -e '
  const addon = require("<DESKFLEET_NODE_PATH>");
  console.log(addon.getRemoteDesktopCapabilities?.() ?? Object.keys(addon));
'

# 2. Electron runtime with PartitionAlloc (reproduces SIGTRAP when x264enc opens)
ELECTRON_RUN_AS_NODE=1 "<ELECTRON_BIN>" -e '
  const addon = require("<DESKFLEET_NODE_PATH>");
  // Exercise encoder initialization / capture pipeline that opens x264enc
  console.log("loaded under Electron PartitionAlloc");
'
```

Locate the system `libx264` library and disassemble `x264_malloc` to confirm whether a `0x200000` alignment branch is present:

```sh
LIBX264="$(ldconfig -p | awk '/libx264\.so\./ { print $NF; exit }')"
echo "libx264=$LIBX264"
objdump -d "$LIBX264" | grep -A 40 '<x264_malloc>:'
```

On affected `x86_64` builds, look for a size comparison (around `0x1c0000` / `1.75 MiB`) followed by a conditional jump (`jle`) that skips `mov $0x200000, %edi` / `call memalign` and jumps to the 64-byte (`0x40`) aligned allocation path.

### Step 2: Patch a private copy (`x86_64` only) and load via `LD_LIBRARY_PATH`

**Never modify files under `/usr`.** Copy `libx264.so.*` into a task-owned scratch directory, patch the single `x86_64` conditional jump (`jle`) to an unconditional jump (`jmp`) so `x264_malloc` always uses the 64-byte alignment path, and verify before launching Electron:

```sh
test "$(uname -m)" = "x86_64"
SCRATCH_LIB="<SCRATCH_DIR>/lib-patch"
mkdir -p "$SCRATCH_LIB"
LIBX264="$(ldconfig -p | awk '/libx264\.so\./ { print $NF; exit }')"
SONAME="$(basename "$LIBX264")"
cp -L "$LIBX264" "$SCRATCH_LIB/$SONAME"
```

Inspect the exact virtual address and opcode bytes of the `jle` instruction in `x264_malloc` from `objdump -d "$SCRATCH_LIB/$SONAME"`:

- Short conditional jump `jle rel8` (`7e <rel8>`) → replace opcode byte `0x7e` with `0xeb` (`jmp rel8`).
- Near conditional jump `jle rel32` (`0f 8e <rel32>`) → replace bytes `0f 8e` with `90 e9` (`nop; jmp rel32`).

Apply the verified byte patch to `$SCRATCH_LIB/$SONAME` using Python (computing the file offset from the `.text` section header via `readelf -S`), then re-verify with `objdump`:

```sh
# Confirm the branch is now an unconditional jmp to the 64-byte path
objdump -d "$SCRATCH_LIB/$SONAME" | grep -A 40 '<x264_malloc>:'
```

Launch the Linux DeskFleet Electron client with `LD_LIBRARY_PATH` pointing to `$SCRATCH_LIB`:

```sh
unset WAYLAND_DISPLAY
export DISPLAY=:99
export XDG_SESSION_TYPE=x11
export LD_LIBRARY_PATH="<SCRATCH_DIR>/lib-patch${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
"<ELECTRON_BIN>" --user-data-dir="<SCRATCH_DIR>/profile" --remote-debugging-port=<LINUX_CDP_PORT>
```

Confirm the process maps the patched copy:

```sh
grep libx264 "/proc/$(pgrep -f '<ELECTRON_BIN>' | head -n 1)/maps"
```

Delete `<SCRATCH_DIR>/lib-patch` during cleanup.

## 2. Software decoder fallback on GPU-less Linux containers

### Symptom

When a headless/software-rendered Linux container (no VA-API / NVDEC GPU decode) acts as the **viewer** connecting to a macOS or Windows remote desktop host, negotiation fails with:

```text
No common native desktop video codec is available
```

### Fix

Export `DESKFLEET_VIEWER_DECODER=software` before starting the Linux Electron client (requires `gstreamer1.0-libav` installed in the X11 container, as provided by `$rc-cross-os-lab`'s pre-built `Dockerfile.linux-x11`):

```sh
export DESKFLEET_VIEWER_DECODER=software
```

This enables GStreamer software decoders (`avdec_h264` / `avdec_h265`) on the viewer side so the Linux container can receive and display hardware-encoded streams from macOS (VideoToolbox) and Windows (GPU-P NVENC/AMF/QSV).
