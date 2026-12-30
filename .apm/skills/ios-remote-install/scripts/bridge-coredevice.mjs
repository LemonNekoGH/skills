#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process"
import net from "node:net"
import os from "node:os"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const CONTROL_PORT = 49152
export const DEFAULT_PORT_WINDOW = 200
export const DEFAULT_MIN_VER = "8"
export const DEFAULT_VER = "26"
export const DEFAULT_FLAGS = "0"

export function parseArgs(argv, env = process.env) {
  const options = {
    targetIp: env.IOS_BRIDGE_TARGET_IP || null,
    identifier: env.IOS_BRIDGE_IDENTIFIER || null,
    authTag: env.IOS_BRIDGE_AUTH_TAG || null,
    udid: env.IOS_BRIDGE_UDID || null,
    hostname: env.IOS_BRIDGE_HOSTNAME || "Remote-iOS.local",
    interfaceName: env.IOS_BRIDGE_INTERFACE || null,
    bindIp: env.IOS_BRIDGE_BIND_IP || null,
    minVer: env.IOS_BRIDGE_MIN_VER || DEFAULT_MIN_VER,
    ver: env.IOS_BRIDGE_VER || DEFAULT_VER,
    flags: env.IOS_BRIDGE_FLAGS || DEFAULT_FLAGS,
    tunnelPortStart: null,
    portWindow: DEFAULT_PORT_WINDOW,
    autoProbe: true,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--target-ip" && argv[i + 1]) {
      options.targetIp = argv[++i]
    } else if (arg === "--identifier" && argv[i + 1]) {
      options.identifier = argv[++i]
    } else if (arg === "--auth-tag" && argv[i + 1]) {
      options.authTag = argv[++i]
    } else if (arg === "--udid" && argv[i + 1]) {
      options.udid = argv[++i]
    } else if (arg === "--hostname" && argv[i + 1]) {
      options.hostname = argv[++i]
    } else if (arg === "--interface" && argv[i + 1]) {
      options.interfaceName = argv[++i]
    } else if (arg === "--bind-ip" && argv[i + 1]) {
      options.bindIp = argv[++i]
    } else if (arg === "--min-ver" && argv[i + 1]) {
      options.minVer = argv[++i]
    } else if (arg === "--ver" && argv[i + 1]) {
      options.ver = argv[++i]
    } else if (arg === "--flags" && argv[i + 1]) {
      options.flags = argv[++i]
    } else if (arg === "--tunnel-port-start" && argv[i + 1]) {
      options.tunnelPortStart = Number(argv[++i])
    } else if (arg === "--port-window" && argv[i + 1]) {
      options.portWindow = Number(argv[++i])
    } else if (arg === "--no-auto-probe") {
      options.autoProbe = false
    } else if (arg === "--help" || arg === "-h") {
      options.help = true
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (options.help) return options

  if (!options.targetIp) throw new Error("Missing required --target-ip <EASYTIER_IP>.")
  if (!options.identifier) throw new Error("Missing required --identifier <BONJOUR_IDENTIFIER>.")
  if (!options.authTag) throw new Error("Missing required --auth-tag <BONJOUR_AUTH_TAG>.")
  if (!options.hostname.endsWith(".local")) {
    options.hostname = `${options.hostname}.local`
  }
  if (
    options.tunnelPortStart !== null
    && (!Number.isInteger(options.tunnelPortStart) || options.tunnelPortStart < 1024 || options.tunnelPortStart > 65535)
  ) {
    throw new Error(`Invalid --tunnel-port-start "${options.tunnelPortStart}". Expected 1024..65535.`)
  }
  if (!Number.isInteger(options.portWindow) || options.portWindow < 1 || options.portWindow > 2000) {
    throw new Error(`Invalid --port-window "${options.portWindow}". Expected 1..2000.`)
  }

  return options
}

export function detectDefaultLanInterface({ exec = execFileSync, interfaces = os.networkInterfaces() } = {}) {
  let interfaceName = null
  try {
    const out = exec("/sbin/route", ["-n", "get", "default"], { encoding: "utf8" })
    const match = /^\s*interface:\s*(\S+)\s*$/m.exec(out)
    if (match && !match[1].startsWith("utun") && !match[1].startsWith("lo")) {
      interfaceName = match[1]
    }
  } catch {
    // Fall through to scanning networkInterfaces()
  }

  if (interfaceName) {
    const entries = interfaces[interfaceName] || []
    const ipv4 = entries.find(item => item.family === "IPv4" && !item.internal)
    if (ipv4) {
      return { interfaceName, bindIp: ipv4.address }
    }
  }

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries || name.startsWith("utun") || name.startsWith("lo") || name.startsWith("awdl") || name.startsWith("llw")) {
      continue
    }
    const ipv4 = entries.find(item => item.family === "IPv4" && !item.internal)
    if (ipv4) {
      return { interfaceName: name, bindIp: ipv4.address }
    }
  }

  throw new Error("Could not detect a non-utun IPv4 LAN interface. Pass --interface <enX> and --bind-ip <LAN_IPV4>.")
}

export function buildDnsSdArgs({
  interfaceName,
  identifier,
  authTag,
  hostname,
  bindIp,
  controlPort = CONTROL_PORT,
  flags = DEFAULT_FLAGS,
  minVer = DEFAULT_MIN_VER,
  ver = DEFAULT_VER,
}) {
  return [
    "-i",
    interfaceName,
    "-P",
    identifier,
    "_remotepairing._tcp",
    "local",
    String(controlPort),
    hostname,
    bindIp,
    `authTag=${authTag}`,
    `flags=${flags}`,
    `identifier=${identifier}`,
    `minVer=${minVer}`,
    `ver=${ver}`,
  ]
}

export function parseTunnelEndpointPort(logLine, expectedBindIp = null) {
  const match = /Got tunnel endpoint:\s*'([^':%]+)(?:%[^':]+)?(?::(\d+))'/.exec(String(logLine))
  if (!match) return null
  const [, ip, rawPort] = match
  if (expectedBindIp && ip !== expectedBindIp) return null
  const port = Number(rawPort)
  if (!Number.isInteger(port) || port <= CONTROL_PORT || port > 65535) return null
  return port
}

export function computePortWindow(startPort, windowSize = DEFAULT_PORT_WINDOW) {
  const ports = []
  const maxPort = Math.min(65535, startPort + windowSize - 1)
  for (let p = startPort; p <= maxPort; p += 1) {
    if (p !== CONTROL_PORT) ports.push(p)
  }
  return ports
}

export function startTcpForwarder({ bindIp, listenPort, targetIp, targetPort = listenPort, onConnect = null, onError = null }) {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = net.createServer((clientSocket) => {
      const upstream = net.createConnection({ host: targetIp, port: targetPort })
      upstream.setNoDelay(true)
      clientSocket.setNoDelay(true)

      upstream.once("connect", () => {
        if (onConnect) onConnect(listenPort)
      })
      upstream.on("error", (err) => {
        if (onError) onError(listenPort, err)
        clientSocket.destroy()
      })
      clientSocket.on("error", () => {
        upstream.destroy()
      })
      clientSocket.on("close", () => upstream.destroy())
      upstream.on("close", () => clientSocket.destroy())

      clientSocket.pipe(upstream)
      upstream.pipe(clientSocket)
    })

    server.once("error", rejectPromise)
    server.listen(listenPort, bindIp, () => {
      server.removeListener("error", rejectPromise)
      resolvePromise(server)
    })
  })
}

function printHelp() {
  process.stdout.write(`Usage: bridge-coredevice.mjs --target-ip <EASYTIER_IP> --identifier <UUID> --auth-tag <TAG> [options]

Bridge a remote EasyTier-connected iOS device into macOS CoreDevice / xcrun devicectl / Xcode
by advertising _remotepairing._tcp on a local physical LAN interface via dns-sd -i -P and
forwarding TCP 49152 plus the dynamically allocated CoreDevice tunnel port(s) to the EasyTier IP.

Options:
  --target-ip <ip>           Target iOS device EasyTier IPv4 (required)
  --identifier <id>          Device _remotepairing._tcp Bonjour identifier (required)
  --auth-tag <tag>           Device _remotepairing._tcp Bonjour authTag (required)
  --udid <udid>              Optional device UDID for auto-probing the initial tunnel port
  --hostname <name>          Bonjour target hostname (default: Remote-iOS.local)
  --interface <enX>          Local physical LAN interface (auto-detected if omitted)
  --bind-ip <ipv4>           Local IPv4 on --interface (auto-detected if omitted)
  --min-ver <n>              Bonjour TXT minVer (default: ${DEFAULT_MIN_VER})
  --ver <n>                  Bonjour TXT ver (default: ${DEFAULT_VER})
  --flags <n>                Bonjour TXT flags (default: ${DEFAULT_FLAGS})
  --tunnel-port-start <p>    Pre-bind a tunnel port window starting at <p> immediately
  --port-window <n>          Number of sequential tunnel ports to bind (default: ${DEFAULT_PORT_WINDOW})
  --no-auto-probe            Skip automatic devicectl probe when --udid is provided
  -h, --help                 Show this help message
`)
}

function emitEvent(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

async function runCli() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`)
    process.exit(2)
  }

  if (options.help) {
    printHelp()
    process.exit(0)
  }

  if (process.platform !== "darwin") {
    process.stderr.write("Error: bridge-coredevice.mjs requires macOS (dns-sd + remotepairingd).\n")
    process.exit(1)
  }

  let interfaceName = options.interfaceName
  let bindIp = options.bindIp
  if (!interfaceName || !bindIp) {
    const detected = detectDefaultLanInterface()
    interfaceName = interfaceName || detected.interfaceName
    bindIp = bindIp || detected.bindIp
  }

  const servers = new Map()
  const children = []
  let shuttingDown = false

  const cleanup = () => {
    if (shuttingDown) return
    shuttingDown = true
    for (const child of children) {
      try {
        child.kill("SIGTERM")
      } catch {
        // ignore
      }
    }
    for (const srv of servers.values()) {
      try {
        srv.close()
      } catch {
        // ignore
      }
    }
    servers.clear()
  }

  process.on("SIGTERM", () => {
    cleanup()
    process.exit(0)
  })
  process.on("SIGINT", () => {
    cleanup()
    process.exit(0)
  })

  async function ensureTunnelWindow(startPort) {
    const ports = computePortWindow(startPort, options.portWindow)
    let newlyBound = 0
    for (const port of ports) {
      if (servers.has(port)) continue
      try {
        const srv = await startTcpForwarder({
          bindIp,
          listenPort: port,
          targetIp: options.targetIp,
          onConnect: connectedPort => emitEvent({ event: "tunnel_connected", port: connectedPort, targetIp: options.targetIp }),
        })
        servers.set(port, srv)
        newlyBound += 1
      } catch {
        // Skip already-in-use local ports
      }
    }
    if (newlyBound > 0) {
      emitEvent({
        event: "tunnel_window_bound",
        startPort,
        endPort: ports[ports.length - 1],
        newlyBound,
        totalBound: servers.size,
      })
    }
  }

  let controlConnectedResolve
  const controlConnectedPromise = new Promise((res) => {
    controlConnectedResolve = res
  })

  // 1. Bind control channel port 49152
  const controlServer = await startTcpForwarder({
    bindIp,
    listenPort: CONTROL_PORT,
    targetIp: options.targetIp,
    onConnect: () => {
      emitEvent({ event: "control_connected", port: CONTROL_PORT, targetIp: options.targetIp })
      if (controlConnectedResolve) {
        controlConnectedResolve()
        controlConnectedResolve = null
      }
    },
  })
  servers.set(CONTROL_PORT, controlServer)

  if (options.tunnelPortStart !== null) {
    await ensureTunnelWindow(options.tunnelPortStart)
  }

  // 2. Watch remotepairingd logs to auto-discover sequential tunnel ports
  let tunnelPortDiscoveredResolve
  const tunnelPortDiscoveredPromise = new Promise((res) => {
    tunnelPortDiscoveredResolve = res
  })

  const logStream = spawn(
    "/usr/bin/log",
    [
      "stream",
      "--style",
      "compact",
      "--predicate",
      'process == "remotepairingd" AND composedMessage CONTAINS "Got tunnel endpoint"',
    ],
    { stdio: ["ignore", "pipe", "ignore"] },
  )
  children.push(logStream)

  let logBuf = ""
  logStream.stdout.on("data", (chunk) => {
    logBuf += chunk.toString("utf8")
    const lines = logBuf.split("\n")
    logBuf = lines.pop() || ""
    for (const line of lines) {
      const port = parseTunnelEndpointPort(line, bindIp)
      if (port !== null) {
        emitEvent({ event: "tunnel_port_detected", port })
        ensureTunnelWindow(port).then(() => {
          if (tunnelPortDiscoveredResolve) {
            tunnelPortDiscoveredResolve(port)
            tunnelPortDiscoveredResolve = null
          }
        })
      }
    }
  })

  // 3. Advertise _remotepairing._tcp on physical LAN interface via dns-sd -i <if> -P
  const dnssdArgs = buildDnsSdArgs({
    interfaceName,
    identifier: options.identifier,
    authTag: options.authTag,
    hostname: options.hostname,
    bindIp,
    flags: options.flags,
    minVer: options.minVer,
    ver: options.ver,
  })
  const dnssd = spawn("/usr/bin/dns-sd", dnssdArgs, { stdio: ["ignore", "ignore", "pipe"] })
  children.push(dnssd)
  dnssd.stderr.on("data", (chunk) => {
    const msg = chunk.toString("utf8").trim()
    if (msg) emitEvent({ event: "dnssd_stderr", message: msg })
  })
  dnssd.on("exit", (code) => {
    if (!shuttingDown) {
      emitEvent({ event: "dnssd_exited", code })
      cleanup()
      process.exit(code || 1)
    }
  })

  emitEvent({
    event: "advertising",
    interfaceName,
    bindIp,
    targetIp: options.targetIp,
    identifier: options.identifier,
    hostname: options.hostname,
  })

  // 4. Optional auto-probe: wait briefly for control channel, trigger one devicectl probe so
  //    remotepairingd reveals its sequential tunnel port, then bind the window immediately.
  if (options.udid && options.autoProbe && options.tunnelPortStart === null) {
    await Promise.race([
      controlConnectedPromise,
      new Promise(res => setTimeout(res, 6000)),
    ])
    await new Promise(res => setTimeout(res, 1200))

    const probe = spawn(
      "/usr/bin/xcrun",
      ["devicectl", "--timeout", "6", "device", "info", "lockState", "--device", options.udid],
      { stdio: ["ignore", "ignore", "ignore"] },
    )
    children.push(probe)
    await Promise.race([
      tunnelPortDiscoveredPromise,
      new Promise(res => probe.once("exit", res)),
      new Promise(res => setTimeout(res, 7000)),
    ])
    try {
      probe.kill("SIGTERM")
    } catch {
      // ignore
    }
  }

  emitEvent({
    event: "ready",
    interfaceName,
    bindIp,
    targetIp: options.targetIp,
    udid: options.udid,
    boundPorts: servers.size,
  })
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])
if (isMain) {
  runCli().catch((err) => {
    process.stderr.write(`Error: ${err.message}\n`)
    process.exit(1)
  })
}
