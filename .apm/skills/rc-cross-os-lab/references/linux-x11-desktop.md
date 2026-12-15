# Linux X11 desktop container

Use this workflow when a Linux `rc` workspace needs full graphical rendering, screen capture, and remote mouse/keyboard input. All remote commands run via `$needy-remote-command` (`needy proc exec -n -T --runner <LINUX_RUNNER> -- ...`).

## 1. Why `runner-wayland` is not enough for remote input

The standard `runner-wayland` workspace image runs `sway` with `xdg-desktop-portal-wlr`:

- `xdg-desktop-portal-wlr` implements `org.freedesktop.portal.ScreenCast` (video capture only).
- It does **not** implement `org.freedesktop.portal.RemoteDesktop` v2 / EIS (Emulated Input Server), so remote pointer and keyboard injection fail or remain unavailable.

When a test requires full remote desktop interaction—or predictable X11 automation—derive an X11 image with `Xvfb`, a lightweight window manager (`openbox` + `tint2`), `XTEST`/`RANDR` extensions, and GStreamer codecs.

## 2. Zero-repull derived image build on the Linux control plane

Avoid pulling multi-gigabyte base images again over the network. Export the already-cached `runner-wayland` image directly from containerd, layer packages with `buildah`, and re-import into the `k8s.io` namespace.

```sh
# 1. Inspect the cached base image tag in containerd
needy proc exec -n -T --runner <LINUX_RUNNER> -- \
  sudo ctr -n k8s.io images ls -q

# 2. Export the base image to a task-owned scratch archive
needy proc exec -n -T --runner <LINUX_RUNNER> -- sh -c '
  set -euo pipefail
  mkdir -p /tmp/rc-lab-x11
  sudo ctr -n k8s.io images export /tmp/rc-lab-x11/base.tar <BASE_IMAGE_REF>
'
```

Build the derived X11 + GStreamer image with `buildah`:

```sh
needy proc exec -n -T --runner <LINUX_RUNNER> -- sh -c '
  set -euo pipefail
  cid=$(sudo buildah from oci-archive:/tmp/rc-lab-x11/base.tar)
  trap "sudo buildah rm \"$cid\" >/dev/null 2>&1 || true" EXIT

  # --net=host + ForceIPv4 avoids container IPv6/bridge stalls during apt-get
  sudo buildah run --net=host "$cid" -- sh -c "
    set -euo pipefail
    export DEBIAN_FRONTEND=noninteractive
    apt-get -o Acquire::ForceIPv4=true update
    apt-get -o Acquire::ForceIPv4=true install -y --no-install-recommends \
      xvfb openbox tint2 xterm x11-xserver-utils xfonts-base dbus-x11 \
      gstreamer1.0-plugins-ugly gstreamer1.0-plugins-bad \
      gstreamer1.0-plugins-libav gstreamer1.0-tools scrot
    rm -rf /var/lib/apt/lists/*
  "

  sudo buildah commit --format oci "$cid" <DERIVED_IMAGE_REF>
  sudo buildah push <DERIVED_IMAGE_REF> oci-archive:/tmp/rc-lab-x11/x11-desktop.tar
  sudo ctr -n k8s.io images import /tmp/rc-lab-x11/x11-desktop.tar
'
```

Confirm the derived image is visible to kubelet/containerd:

```sh
needy proc exec -n -T --runner <LINUX_RUNNER> -- \
  sudo ctr -n k8s.io images ls -q | grep -F "<DERIVED_IMAGE_REF>"
```

## 3. Switch the `Workspace` image in place (preserving the Home PVC)

To upgrade an existing Linux `Workspace` without losing installed user binaries, caches, or configuration on its home volume:

1. Patch the `Workspace` (or Pod controller) spec to use `<DERIVED_IMAGE_REF>` and set `imagePullPolicy: Never` so kubelet loads the locally imported image instead of querying a registry.
2. Delete only the Pod (never the backing `PersistentVolumeClaim`) so the controller recreates the Pod on the same home PVC:
   ```sh
   needy proc exec -n -T --runner <LINUX_RUNNER> -- \
     kubectl -n <NAMESPACE> delete pod <LINUX_POD>
   needy proc exec -n -T --runner <LINUX_RUNNER> -- \
     kubectl -n <NAMESPACE> wait --for=condition=Ready pod/<LINUX_POD> --timeout=120s
   ```

## 4. Start the X11 display, window manager, and panel

Inside the running Linux Pod, start `Xvfb` on display `:99` with `RANDR` and `XTEST` enabled, then launch `openbox` and `tint2` inside a clean D-Bus session:

```sh
needy proc exec -n -T --runner <LINUX_RUNNER> -- \
  kubectl -n <NAMESPACE> exec <LINUX_POD> -- sh -c '
    set -euo pipefail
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

### Smoke-test the X11 display

```sh
needy proc exec -n -T --runner <LINUX_RUNNER> -- \
  kubectl -n <NAMESPACE> exec <LINUX_POD> -- sh -c '
    unset WAYLAND_DISPLAY
    export DISPLAY=:99
    xdpyinfo -display :99 | head -n 20
    scrot -o /tmp/x11-smoke.png
    ls -lh /tmp/x11-smoke.png
  '
```

## 5. Cleanup

After finishing the lab:

- Remove `/tmp/rc-lab-x11` (including `base.tar` and `x11-desktop.tar`) on `<LINUX_RUNNER>`.
- Remove temporary `buildah` images (`sudo buildah rmi <DERIVED_IMAGE_REF>`) if you do not plan to reuse them.
- Restore the original `Workspace` image or delete the temporary test `Workspace`.
