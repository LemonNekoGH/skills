import assert from "node:assert/strict"
import net from "node:net"
import test from "node:test"
import {
  buildDnsSdArgs,
  computePortWindow,
  detectDefaultLanInterface,
  parseArgs,
  parseTunnelEndpointPort,
  startTcpForwarder,
} from "../.apm/skills/ios-remote-install/scripts/bridge-coredevice.mjs"

test("parseArgs validates required arguments and normalizes hostname", () => {
  const parsed = parseArgs([
    "--target-ip", "198.51.100.4",
    "--identifier", "11111111-2222-3333-4444-555555555555",
    "--auth-tag", "TESTTAG=",
    "--udid", "00000000-0000000000000001",
    "--hostname", "Test-iPad",
    "--interface", "en12",
    "--bind-ip", "192.0.2.50",
    "--tunnel-port-start", "59900",
    "--port-window", "150",
  ], {})

  assert.equal(parsed.targetIp, "198.51.100.4")
  assert.equal(parsed.identifier, "11111111-2222-3333-4444-555555555555")
  assert.equal(parsed.authTag, "TESTTAG=")
  assert.equal(parsed.udid, "00000000-0000000000000001")
  assert.equal(parsed.hostname, "Test-iPad.local")
  assert.equal(parsed.interfaceName, "en12")
  assert.equal(parsed.bindIp, "192.0.2.50")
  assert.equal(parsed.tunnelPortStart, 59900)
  assert.equal(parsed.portWindow, 150)

  assert.throws(() => parseArgs(["--identifier", "id", "--auth-tag", "tag"], {}), /Missing required --target-ip/)
  assert.throws(() => parseArgs(["--target-ip", "1.2.3.4", "--auth-tag", "tag"], {}), /Missing required --identifier/)
  assert.throws(() => parseArgs(["--target-ip", "1.2.3.4", "--identifier", "id"], {}), /Missing required --auth-tag/)
  assert.throws(
    () => parseArgs(["--target-ip", "1.2.3.4", "--identifier", "id", "--auth-tag", "tag", "--port-window", "0"], {}),
    /Invalid --port-window/,
  )
})

test("detectDefaultLanInterface ignores utun/lo and picks default route interface", () => {
  const result = detectDefaultLanInterface({
    exec: () => "   route to: default\n  interface: en12\n",
    interfaces: {
      lo0: [{ family: "IPv4", address: "127.0.0.1", internal: true }],
      utun4: [{ family: "IPv4", address: "198.51.100.2", internal: false }],
      en12: [{ family: "IPv4", address: "192.0.2.235", internal: false }],
    },
  })
  assert.deepEqual(result, { interfaceName: "en12", bindIp: "192.0.2.235" })

  const fallback = detectDefaultLanInterface({
    exec: () => "  interface: utun4\n",
    interfaces: {
      utun4: [{ family: "IPv4", address: "198.51.100.2", internal: false }],
      en0: [{ family: "IPv4", address: "192.0.2.5", internal: false }],
    },
  })
  assert.deepEqual(fallback, { interfaceName: "en0", bindIp: "192.0.2.5" })
})

test("buildDnsSdArgs builds exact dns-sd -i -P command arguments", () => {
  const args = buildDnsSdArgs({
    interfaceName: "en12",
    identifier: "UUID-1",
    authTag: "TAG123==",
    hostname: "My-iPhone.local",
    bindIp: "192.168.1.20",
  })
  assert.deepEqual(args, [
    "-i", "en12",
    "-P",
    "UUID-1", "_remotepairing._tcp", "local", "49152",
    "My-iPhone.local", "192.168.1.20",
    "authTag=TAG123==", "flags=0", "identifier=UUID-1", "minVer=8", "ver=26",
  ])
})

test("parseTunnelEndpointPort extracts sequential tunnel port from remotepairingd log", () => {
  const line = "2026-12-29 20:15:57.139 Df remotepairingd[9814:2bbf84d] [com.apple.dt.remotepairing:networktunnelmanager] tunnel-139: Got tunnel endpoint: '192.0.2.235%en12:59882', includePeerToPeer: false"
  assert.equal(parseTunnelEndpointPort(line, "192.0.2.235"), 59882)
  assert.equal(parseTunnelEndpointPort(line, "192.0.2.1"), null)
  assert.equal(parseTunnelEndpointPort("unrelated log line", "192.0.2.235"), null)
})

test("computePortWindow clamps at 65535 and skips control port 49152", () => {
  assert.deepEqual(computePortWindow(65533, 10), [65533, 65534, 65535])
  assert.deepEqual(computePortWindow(49151, 3), [49151, 49153])
})

test("startTcpForwarder forwards bidirectional TCP streams", async () => {
  const echoServer = net.createServer((socket) => {
    socket.on("data", chunk => socket.write(Buffer.from(`echo:${chunk.toString("utf8")}`)))
  })
  await new Promise(res => echoServer.listen(0, "127.0.0.1", res))
  const echoPort = echoServer.address().port

  const forwarder = await startTcpForwarder({
    bindIp: "127.0.0.1",
    listenPort: 0,
    targetIp: "127.0.0.1",
    targetPort: echoPort,
  })
  const fwdPort = forwarder.address().port

  try {
    const reply = await new Promise((resolvePromise, rejectPromise) => {
      const client = net.createConnection({ host: "127.0.0.1", port: fwdPort }, () => {
        client.write("ping")
      })
      client.once("data", (buf) => {
        client.destroy()
        resolvePromise(buf.toString("utf8"))
      })
      client.once("error", rejectPromise)
    })
    assert.equal(reply, "echo:ping")
  } finally {
    forwarder.close()
    echoServer.close()
  }
})
