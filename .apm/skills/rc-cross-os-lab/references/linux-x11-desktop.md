# Linux X11 desktop container

Use this workflow when a Linux `rc` workspace needs full graphical rendering, screen capture, and remote mouse/keyboard input.

## 1. Why `runner-wayland` is not enough for remote input

The standard `runner-wayland` workspace image runs `sway` with `xdg-desktop-portal-wlr`:

- `xdg-desktop-portal-wlr` implements `org.freedesktop.portal.ScreenCast` (video capture only).
- It does **not** implement `org.freedesktop.portal.RemoteDesktop` v2 / EIS (Emulated Input Server), so remote pointer and keyboard injection fail or remain unavailable.

When a test requires full remote desktop interaction—or predictable X11 automation—use a pre-built multi-arch X11 desktop image with `Xvfb`, a lightweight window manager (`openbox` + `tint2`), `XTEST`/`RANDR` extensions, and GStreamer codecs.

## 2. Primary path: use a pre-built multi-arch X11 image

Use the bundled [Dockerfile.linux-x11](../assets/Dockerfile.linux-x11) (layered on `ghcr.io/nekomeowww/rc/runner:<RC_VERSION>`, Debian Trixie, supporting both `linux/amd64` and `linux/arm64`) so routine runs do not require `buildah` or on-node package installation.

### Option A: pull an already-published pre-built image

If your registry (for example `ghcr.io/<OWNER>/rc-runner-x11:<RC_VERSION>` or a private cluster registry) already publishes the image built from `Dockerfile.linux-x11`, create the Linux Workspace directly with an explicit CPU architecture selector:

```sh
rcctl --kubeconfig <KUBECONFIG> workspace create <LINUX_WS> \
  --os linux \
  --image <LINUX_X11_IMAGE> \
  --node-selector kubernetes.io/arch=<TARGET_ARCH>
```

Always set `--node-selector kubernetes.io/arch=amd64` or `arm64` on multi-arch clusters so the Pod architecture matches the binaries you plan to test.

### Option B: build and publish the multi-arch image once

From any host with `docker buildx` and registry credentials:

```sh
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  --build-arg BASE_IMAGE=ghcr.io/nekomeowww/rc/runner:<RC_VERSION> \
  -f "<SKILL_DIR>/assets/Dockerfile.linux-x11" \
  -t "<LINUX_X11_IMAGE>" \
  --push \
  "<SKILL_DIR>/assets"
```

### Fallback (no registry): import directly onto the target worker node

If no container registry is reachable from the cluster, build a single-arch OCI tarball for `<TARGET_ARCH>` on a machine with Docker/Buildx, transfer it to the **target worker node** (never to a `NoSchedule` control plane), and import it into that worker's containerd:

```sh
# 1. Build a local tarball matching the target worker architecture
docker buildx build \
  --platform "linux/<TARGET_ARCH>" \
  --build-arg BASE_IMAGE=ghcr.io/nekomeowww/rc/runner:<RC_VERSION> \
  -f "<SKILL_DIR>/assets/Dockerfile.linux-x11" \
  -t "<LINUX_X11_IMAGE>" \
  --output type=docker,dest=/tmp/rc-lab-x11/x11-desktop.tar \
  "<SKILL_DIR>/assets"

# 2. Import into containerd ON THE TARGET WORKER NODE (K3s uses `k3s ctr`; standard containerd uses `ctr -n k8s.io`)
# K3s worker:
sudo k3s ctr images import /tmp/rc-lab-x11/x11-desktop.tar
sudo k3s ctr images ls -q | grep -F "<LINUX_X11_IMAGE>"

# Standard containerd worker:
sudo ctr -n k8s.io images import /tmp/rc-lab-x11/x11-desktop.tar
sudo ctr -n k8s.io images ls -q | grep -F "<LINUX_X11_IMAGE>"
```

When using a locally imported image without a registry, ensure `imagePullPolicy: Never` (or `IfNotPresent` with a non-`:latest` tag) and pin the Workspace to the exact worker node where the image was imported.

## 3. Switch an existing `Workspace` in place (preserving its Home PVC)

To switch an existing Linux `Workspace` to `<LINUX_X11_IMAGE>` without losing user binaries, caches, or config on its home volume:

1. Patch the `Workspace` spec's image field to `<LINUX_X11_IMAGE>` (and `imagePullPolicy: Never` if using a worker-local import).
2. Delete only the Pod (never the backing `PersistentVolumeClaim`) so the controller recreates the Pod on the same home PVC:
   ```sh
   kubectl --kubeconfig <KUBECONFIG> -n <NAMESPACE> delete pod <LINUX_POD>
   kubectl --kubeconfig <KUBECONFIG> -n <NAMESPACE> wait --for=condition=Ready pod/<LINUX_POD> --timeout=120s
   ```

## 4. Start the X11 display, window manager, and panel

Inside the running Linux Workspace, start `Xvfb` on display `:99` with `RANDR` and `XTEST` enabled, then launch `openbox` and `tint2` inside a clean D-Bus session:

```sh
rcctl --kubeconfig <KUBECONFIG> exec <LINUX_WS> -- sh -c '
  set -eu
  unset WAYLAND_DISPLAY
  export DISPLAY=:99
  export XDG_SESSION_TYPE=x11

  nohup Xvfb :99 -screen 0 1280x800x24 +extension RANDR +extension XTEST -ac \
    >/tmp/xvfb.log 2>&1 </dev/null &
  sleep 1

  eval "$(dbus-launch --sh-syntax)"
  printf "%s\n" "$DBUS_SESSION_BUS_ADDRESS" >/tmp/x11-dbus-addr

  nohup openbox >/tmp/openbox.log 2>&1 </dev/null &
  nohup tint2 >/tmp/tint2.log 2>&1 </dev/null &
'
```

### Critical environment rules for every GUI app

Always launch GUI apps (including Electron, browsers, and GStreamer capture tools) with:

```sh
unset WAYLAND_DISPLAY
export DISPLAY=:99
export XDG_SESSION_TYPE=x11
export DBUS_SESSION_BUS_ADDRESS="$(cat /tmp/x11-dbus-addr)"
```

Leaving `WAYLAND_DISPLAY` set causes Chromium/Electron and desktop portals to probe a dead or non-interactive Wayland socket instead of X11.

### Smoke-test the X11 display and GStreamer codecs

```sh
rcctl --kubeconfig <KUBECONFIG> exec <LINUX_WS> -- sh -c '
  set -eu
  unset WAYLAND_DISPLAY
  export DISPLAY=:99
  xdpyinfo -display :99 | grep -E "dimensions:|RANDR|XTEST"
  scrot -o /tmp/x11-smoke.png
  ls -lh /tmp/x11-smoke.png
  gst-inspect-1.0 x264enc >/dev/null
  gst-inspect-1.0 avdec_h264 >/dev/null
  echo "X11 and GStreamer smoke OK"
'
```

## 5. Cleanup

After finishing the lab:

- Delete temporary test Workspaces (`rcctl --kubeconfig <KUBECONFIG> workspace delete <LINUX_WS>`), or restore the original image if you patched a shared Workspace.
- Remove any temporary `/tmp/rc-lab-x11` tarballs on hosts touched during a fallback import.
