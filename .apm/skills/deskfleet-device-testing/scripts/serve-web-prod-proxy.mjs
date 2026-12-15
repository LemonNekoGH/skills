#!/usr/bin/env node
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import http from "node:http"
import https from "node:https"
import net from "node:net"
import { dirname, extname, join, normalize, resolve } from "node:path"
import tls from "node:tls"
import { fileURLToPath } from "node:url"

export const DEFAULT_BACKEND_ORIGIN = "https://deskfleet.yetanother.ai"
export const DEFAULT_PORT = 5175

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
}

const STRIPPED_RESPONSE_HEADERS = [
  "strict-transport-security",
  "alt-svc",
  "speculation-rules",
  "x-frame-options",
  "content-security-policy",
]

export function parseArgs(argv, env = process.env) {
  const options = {
    repo: process.cwd(),
    dist: null,
    backend: env.DESKFLEET_PROD_BACKEND_URL || DEFAULT_BACKEND_ORIGIN,
    port: Number(env.DESKFLEET_PREVIEW_PORT || DEFAULT_PORT),
    host: null,
    cookieJar: null,
    useCookieJar: true,
    debug: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--repo" && argv[i + 1]) {
      options.repo = argv[++i]
    } else if (arg === "--dist" && argv[i + 1]) {
      options.dist = argv[++i]
    } else if (arg === "--backend" && argv[i + 1]) {
      options.backend = argv[++i]
    } else if (arg === "--port" && argv[i + 1]) {
      options.port = Number(argv[++i])
    } else if (arg === "--host" && argv[i + 1]) {
      options.host = argv[++i]
    } else if (arg === "--cookie-jar" && argv[i + 1]) {
      options.cookieJar = argv[++i]
    } else if (arg === "--no-cookie-jar") {
      options.useCookieJar = false
    } else if (arg === "--debug") {
      options.debug = true
    } else if (arg === "--help" || arg === "-h") {
      options.help = true
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    throw new Error(`Invalid --port "${options.port}". Expected an integer in 0..65535.`)
  }
  const backendUrl = new URL(options.backend)
  if (backendUrl.protocol !== "https:" && backendUrl.protocol !== "http:") {
    throw new Error(`Unsupported --backend protocol "${backendUrl.protocol}".`)
  }
  options.backend = backendUrl.origin
  return options
}

export function findDeskfleetRepoRoot(startDir) {
  let current = resolve(startDir)
  while (true) {
    if (
      existsSync(resolve(current, "apps/web/package.json"))
      && existsSync(resolve(current, "packages/components/package.json"))
    ) {
      return current
    }
    const parent = dirname(current)
    if (parent === current) {
      throw new Error(
        `Could not locate DeskFleet repository root from "${startDir}". Pass --repo /path/to/deskfleet or --dist /path/to/apps/web/dist.`,
      )
    }
    current = parent
  }
}

export function isBackendPath(url) {
  return url === "/api" || url.startsWith("/api/") || url.startsWith("/api?") || url === "/healthz"
}

export function rewriteSetCookie(cookies) {
  if (!cookies) return undefined
  const list = Array.isArray(cookies) ? cookies : [cookies]
  return list.map(cookie =>
    cookie
      .replace(/;\s*Secure\b/gi, "")
      .replace(/;\s*Domain=[^;]+/gi, "")
      .replace(/;\s*SameSite=None\b/gi, "; SameSite=Lax"),
  )
}

export class CookieJar {
  #cookies = new Map()
  #filePath

  constructor(filePath = null) {
    this.#filePath = filePath
    if (filePath && existsSync(filePath)) {
      try {
        const saved = JSON.parse(readFileSync(filePath, "utf8"))
        for (const [k, v] of Object.entries(saved)) {
          if (typeof v === "string") this.#cookies.set(k, v)
        }
      } catch {
        // Ignore corrupt scratch cookie jar.
      }
    }
  }

  get size() {
    return this.#cookies.size
  }

  ingest(setCookieHeader) {
    if (!setCookieHeader) return
    const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader]
    for (const raw of list) {
      const parts = raw.split(";").map(p => p.trim())
      const pair = parts[0]
      if (!pair) continue
      const eq = pair.indexOf("=")
      if (eq <= 0) continue
      const name = pair.slice(0, eq).trim()
      const value = pair.slice(eq + 1).trim()
      const attrs = parts.slice(1).map(p => p.toLowerCase())
      const expired = value === "" || attrs.some(a => a === "max-age=0" || a.startsWith("max-age=-"))
      if (expired) {
        this.#cookies.delete(name)
      } else {
        this.#cookies.set(name, value)
      }
    }
    this.#save()
  }

  merge(incomingHeader) {
    const merged = new Map(this.#cookies)
    if (incomingHeader) {
      for (const piece of incomingHeader.split(";")) {
        const trimmed = piece.trim()
        const eq = trimmed.indexOf("=")
        if (eq > 0) {
          merged.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim())
        }
      }
    }
    if (merged.size === 0) return undefined
    return Array.from(merged.entries()).map(([k, v]) => `${k}=${v}`).join("; ")
  }

  #save() {
    if (!this.#filePath) return
    try {
      writeFileSync(
        this.#filePath,
        JSON.stringify(Object.fromEntries(this.#cookies.entries())),
        { mode: 0o600 },
      )
    } catch {
      // Non-fatal in scratch mode.
    }
  }
}

export function buildHeadSnippet({ debug = false } = {}) {
  const lines = [
    "<script>",
    "(function(){",
    "  if (window !== window.top) {",
    "    // Inside iOS Capacitor WKWebView iframe, window.webkit.messageHandlers.bridge is exposed",
    "    // without PluginHeaders, causing @capacitor/core to misdetect native iOS and crash.",
    '    window.CapacitorCustomPlatform = { name: "web", plugins: {} };',
    "  }",
  ]
  if (debug) {
    lines.push(
      "  function logDebug(kind, data) {",
      "    try {",
      '      fetch("/__debug_log", {',
      '        method: "POST",',
      '        headers: { "content-type": "application/json" },',
      "        body: JSON.stringify({ kind: kind, data: data, href: location.href, isTop: window === window.top }),",
      "      }).catch(function(){});",
      "    } catch(e){}",
      "  }",
      '  logDebug("boot", { cap: Boolean(window.Capacitor) });',
      '  window.addEventListener("error", function(e) {',
      "    var t = e.target;",
      "    if (t && t !== window) {",
      '      logDebug("resource-error", (t.tagName || "") + " " + (t.src || t.href || ""));',
      "    } else {",
      '      logDebug("window-error", (e.message || "") + " @ " + (e.filename || "") + ":" + (e.lineno || ""));',
      "    }",
      "  }, true);",
      '  window.addEventListener("unhandledrejection", function(e) {',
      "    var r = e.reason;",
      '    logDebug("unhandledrejection", (r && (r.stack || r.message)) || String(r));',
      "  });",
      "  var origCreateDC = window.RTCPeerConnection && window.RTCPeerConnection.prototype.createDataChannel;",
      "  if (origCreateDC) {",
      "    window.RTCPeerConnection.prototype.createDataChannel = function(label) {",
      "      var dc = origCreateDC.apply(this, arguments);",
      '      if (label === "deskfleet-input") {',
      '        logDebug("dc-created", {',
      '          coarse: Boolean(window.matchMedia && window.matchMedia("(any-pointer: coarse)").matches),',
      "          w: window.innerWidth, h: window.innerHeight",
      "        });",
      '        dc.addEventListener("message", function(ev) {',
      '          var raw = String(ev.data || "");',
      '          logDebug("dc-msg", raw.slice(0, 200));',
      '          if (raw.indexOf("textInputFocus") >= 0) {',
      "            setTimeout(function() {",
      '              logDebug("after-focus", {',
      '                hasMobileControls: Boolean(document.querySelector("[data-desktop-mobile-controls]")),',
      '                hasInputBar: Boolean(document.querySelector("[data-desktop-input-bar]")),',
      "                activeTag: document.activeElement && document.activeElement.tagName,",
      "                vvH: window.visualViewport && window.visualViewport.height,",
      "                innerH: window.innerHeight",
      "              });",
      "            }, 120);",
      "          }",
      "        });",
      "      }",
      "      return dc;",
      "    };",
      "  }",
    )
  }
  lines.push("})();", "</script>")
  return lines.join("\n")
}

export function injectHtmlHead(html, snippet) {
  return html.includes("<head>") ? html.replace("<head>", `<head>\n${snippet}`) : `${snippet}\n${html}`
}

export function createWebProdProxyServer({
  distDir,
  backendOrigin,
  useCookieJar = true,
  cookieJarPath = null,
  debug = false,
  log = line => console.log(line),
  logError = line => console.error(line),
}) {
  const resolvedDist = resolve(distDir)
  const backend = new URL(backendOrigin)
  const isHttps = backend.protocol === "https:"
  const backendPort = Number(backend.port || (isHttps ? 443 : 80))
  const cookieJar = useCookieJar ? new CookieJar(cookieJarPath) : null
  const headSnippet = buildHeadSnippet({ debug })

  function clientOriginOf(req) {
    const host = req.headers.host || `127.0.0.1:${DEFAULT_PORT}`
    return `http://${host}`
  }

  function proxyBackendHttp(req, res) {
    const url = req.url || "/"
    const clientOrigin = clientOriginOf(req)
    const headers = { ...req.headers }
    headers.host = backend.host
    if (headers.origin || (req.method && req.method !== "GET" && req.method !== "HEAD")) {
      headers.origin = backend.origin
    }
    if (typeof headers.referer === "string") {
      headers.referer = headers.referer.replace(clientOrigin, backend.origin)
    }
    if (cookieJar) {
      const merged = cookieJar.merge(typeof req.headers.cookie === "string" ? req.headers.cookie : undefined)
      if (merged) headers.cookie = merged
    }
    delete headers["accept-encoding"]

    const transport = isHttps ? https : http
    const upstream = transport.request(
      {
        hostname: backend.hostname,
        port: backendPort,
        path: url,
        method: req.method,
        headers,
        ...(isHttps ? { servername: backend.hostname } : {}),
      },
      upstreamRes => {
        const resHeaders = { ...upstreamRes.headers }
        for (const name of STRIPPED_RESPONSE_HEADERS) delete resHeaders[name]
        if (cookieJar) cookieJar.ingest(resHeaders["set-cookie"])
        const rewritten = rewriteSetCookie(resHeaders["set-cookie"])
        if (rewritten) resHeaders["set-cookie"] = rewritten
        if (typeof resHeaders.location === "string" && resHeaders.location.startsWith(backend.origin)) {
          resHeaders.location = resHeaders.location.replace(backend.origin, clientOrigin)
        }
        log(`[api] ${req.method} ${url} -> ${upstreamRes.statusCode}${cookieJar ? ` (jar=${cookieJar.size})` : ""}`)
        res.writeHead(upstreamRes.statusCode ?? 502, resHeaders)
        upstreamRes.pipe(res)
      },
    )

    upstream.on("error", err => {
      logError(`[api] ${req.method} ${url} error: ${err.message}`)
      if (!res.headersSent) {
        res.writeHead(502, { "content-type": "text/plain; charset=utf-8" })
      }
      res.end(`Proxy error: ${err.message}`)
    })

    if (debug && req.method === "POST" && (url === "/api/peers" || url.endsWith("/start"))) {
      const chunks = []
      req.on("data", chunk => { chunks.push(chunk); upstream.write(chunk) })
      req.on("end", () => {
        log(`[api-req] ${req.method} ${url} body=${Buffer.concat(chunks).toString("utf8").slice(0, 300)}`)
        upstream.end()
      })
    } else {
      req.pipe(upstream)
    }
  }

  async function serveStatic(req, res) {
    const rawPath = (req.url || "/").split("?")[0] || "/"
    let decoded = "/"
    try {
      decoded = decodeURIComponent(rawPath)
    } catch {
      res.writeHead(400)
      res.end("Bad request")
      return
    }
    const rel = normalize(decoded).replace(/^(\.\.[/\\])+/, "").replace(/^\/+/, "")
    let filePath = join(resolvedDist, rel || "index.html")
    if (!filePath.startsWith(resolvedDist)) {
      res.writeHead(403)
      res.end("Forbidden")
      return
    }

    let info = await stat(filePath).catch(() => null)
    if (!info || info.isDirectory()) {
      if (rel.startsWith("assets/")) {
        log(`[static] ${req.method} ${rawPath} -> 404`)
        res.writeHead(404)
        res.end("Not found")
        return
      }
      filePath = join(resolvedDist, "index.html")
      info = await stat(filePath).catch(() => null)
      if (!info) {
        res.writeHead(404)
        res.end("Missing index.html")
        return
      }
    }

    const ext = extname(filePath).toLowerCase()
    const contentType = MIME_TYPES[ext] || "application/octet-stream"
    if (debug || !rel.startsWith("assets/")) {
      log(`[static] ${req.method} ${rawPath} (host=${req.headers.host || ""}) -> 200`)
    }

    if (ext === ".html") {
      const html = await readFile(filePath, "utf8")
      const buf = Buffer.from(injectHtmlHead(html, headSnippet), "utf8")
      res.writeHead(200, {
        "content-type": contentType,
        "content-length": buf.length,
        "cache-control": "no-store",
      })
      if (req.method === "HEAD") {
        res.end()
        return
      }
      res.end(buf)
      return
    }

    res.writeHead(200, {
      "content-type": contentType,
      "content-length": info.size,
      "cache-control": rel.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    })
    if (req.method === "HEAD") {
      res.end()
      return
    }
    createReadStream(filePath).pipe(res)
  }

  function proxyUpgrade(req, clientSocket, head) {
    const url = req.url || "/"
    if (!isBackendPath(url)) {
      clientSocket.destroy()
      return
    }
    const clientOrigin = clientOriginOf(req)
    const upstreamSocket = isHttps
      ? tls.connect({ host: backend.hostname, port: backendPort, servername: backend.hostname })
      : net.connect({ host: backend.hostname, port: backendPort })

    upstreamSocket.once(isHttps ? "secureConnect" : "connect", () => forwardUpgrade(upstreamSocket))
    upstreamSocket.on("error", err => {
      logError(`[ws] ${url} error: ${err.message}`)
      clientSocket.destroy()
    })
    clientSocket.on("error", () => upstreamSocket.destroy())

    function forwardUpgrade(sock) {
      log(`[ws] UPGRADE ${url} -> ${backend.host}${cookieJar ? ` (jar=${cookieJar.size})` : ""}`)
      const lines = [`${req.method || "GET"} ${url} HTTP/1.1`]
      let sawCookie = false
      let sawOrigin = false
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const name = req.rawHeaders[i]
        let value = req.rawHeaders[i + 1]
        const lower = name.toLowerCase()
        if (lower === "host") {
          value = backend.host
        } else if (lower === "origin") {
          sawOrigin = true
          value = backend.origin
        } else if (lower === "referer") {
          value = value.replace(clientOrigin, backend.origin)
        } else if (lower === "cookie" && cookieJar) {
          sawCookie = true
          value = cookieJar.merge(value) ?? value
        }
        lines.push(`${name}: ${value}`)
      }
      if (!sawOrigin) lines.push(`Origin: ${backend.origin}`)
      if (!sawCookie && cookieJar) {
        const merged = cookieJar.merge(undefined)
        if (merged) lines.push(`Cookie: ${merged}`)
      }
      lines.push("", "")
      sock.write(lines.join("\r\n"))
      if (head.length) sock.write(head)
      sock.pipe(clientSocket)
      clientSocket.pipe(sock)
    }
  }

  const server = http.createServer((req, res) => {
    const url = req.url || "/"
    if (debug && url === "/__debug_log" && req.method === "POST") {
      const chunks = []
      req.on("data", c => chunks.push(c))
      req.on("end", () => {
        log(`[client-debug] ${Buffer.concat(chunks).toString("utf8")}`)
        res.writeHead(204)
        res.end()
      })
      return
    }
    if (isBackendPath(url)) {
      proxyBackendHttp(req, res)
      return
    }
    void serveStatic(req, res)
  })

  server.on("upgrade", proxyUpgrade)
  return server
}

function printUsage() {
  console.log([
    "Usage: node serve-web-prod-proxy.mjs [options]",
    "",
    "Serves built apps/web/dist (with SPA fallback) and proxies /api/* + /api/ws",
    "to a DeskFleet backend over port forwarding, with iOS WKWebView iframe shims.",
    "",
    "Options:",
    "  --repo <path>        DeskFleet checkout root (default: cwd)",
    "  --dist <path>        Explicit path to apps/web/dist",
    `  --backend <url>      Upstream DeskFleet backend origin (default: ${DEFAULT_BACKEND_ORIGIN})`,
    `  --port <number>      Listen port (default: ${DEFAULT_PORT})`,
    "  --host <host>        Bind host (default: dual-stack all interfaces)",
    "  --cookie-jar <path>  Optional file path to persist fallback cookies across restarts",
    "  --no-cookie-jar      Disable proxy-side fallback cookie jar",
    "  --debug              Inject client error + deskfleet-input DataChannel telemetry",
  ].join("\n"))
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    printUsage()
    process.exit(0)
  }
  const distDir = options.dist
    ? resolve(options.dist)
    : resolve(findDeskfleetRepoRoot(options.repo), "apps/web/dist")
  if (!existsSync(join(distDir, "index.html"))) {
    throw new Error(
      `Missing ${join(distDir, "index.html")}. Build @deskfleet/web first without VITE_DESKFLEET_SERVER_URL:\n  unset VITE_DESKFLEET_SERVER_URL && mise exec -- pnpm --filter @deskfleet/web build`,
    )
  }
  const server = createWebProdProxyServer({
    distDir,
    backendOrigin: options.backend,
    useCookieJar: options.useCookieJar,
    cookieJarPath: options.cookieJar,
    debug: options.debug,
  })
  const onListen = () => {
    const addr = server.address()
    const port = typeof addr === "object" && addr ? addr.port : options.port
    console.log(JSON.stringify({
      event: "ready",
      port,
      dist: distDir,
      backend: options.backend,
      cookieJar: options.useCookieJar ? (options.cookieJar ?? "memory") : "disabled",
      debug: options.debug,
    }))
  }
  if (options.host) {
    server.listen(options.port, options.host, onListen)
  } else {
    server.listen(options.port, onListen)
  }
}
