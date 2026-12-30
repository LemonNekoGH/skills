#!/usr/bin/env node
import { randomBytes } from "node:crypto"
import { createReadStream, statSync } from "node:fs"
import http from "node:http"
import { basename, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const DEFAULT_HOST = "127.0.0.1"
export const DEFAULT_PORT = 8787

export function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&apos;")
}

export function escapeHtml(value) {
  return escapeXml(value)
}

export function parseArgs(argv, env = process.env) {
  const options = {
    ipa: null,
    bundleId: null,
    version: "1.0",
    title: null,
    publicUrl: env.IOS_OTA_PUBLIC_URL || null,
    host: env.IOS_OTA_HOST || DEFAULT_HOST,
    port: Number(env.IOS_OTA_PORT || DEFAULT_PORT),
    token: undefined,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--ipa" && argv[i + 1]) {
      options.ipa = argv[++i]
    } else if (arg === "--bundle-id" && argv[i + 1]) {
      options.bundleId = argv[++i]
    } else if (arg === "--version" && argv[i + 1]) {
      options.version = argv[++i]
    } else if (arg === "--title" && argv[i + 1]) {
      options.title = argv[++i]
    } else if (arg === "--public-url" && argv[i + 1]) {
      options.publicUrl = argv[++i]
    } else if (arg === "--host" && argv[i + 1]) {
      options.host = argv[++i]
    } else if (arg === "--port" && argv[i + 1]) {
      options.port = Number(argv[++i])
    } else if (arg === "--token" && argv[i + 1]) {
      options.token = argv[++i]
    } else if (arg === "--no-token") {
      options.token = ""
    } else if (arg === "--help" || arg === "-h") {
      options.help = true
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (options.help) {
    return options
  }

  if (!options.ipa) {
    throw new Error("Missing required --ipa <path>.")
  }
  if (!options.bundleId) {
    throw new Error("Missing required --bundle-id <CFBundleIdentifier>.")
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    throw new Error(`Invalid --port "${options.port}". Expected an integer in 0..65535.`)
  }
  if (options.publicUrl) {
    const parsed = new URL(options.publicUrl)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error(`Unsupported --public-url protocol "${parsed.protocol}".`)
    }
    options.publicUrl = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "")
  }
  if (options.token === undefined) {
    options.token = randomBytes(12).toString("hex")
  } else if (options.token !== "" && !/^[A-Za-z0-9._-]+$/.test(options.token)) {
    throw new Error("Invalid --token. Use only letters, numbers, '.', '_', or '-'.")
  }
  if (!options.title) {
    options.title = basename(options.ipa).replace(/\.ipa$/i, "") || options.bundleId
  }

  return options
}

export function resolvePublicOrigin(req, configuredPublicUrl) {
  if (configuredPublicUrl) {
    return configuredPublicUrl.replace(/\/+$/, "")
  }
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
  const proto = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : "http"
  const forwardedHost = String(req.headers["x-forwarded-host"] || "")
    .split(",")[0]
    .trim()
  const host = forwardedHost || String(req.headers.host || `${DEFAULT_HOST}:${DEFAULT_PORT}`).trim()
  return `${proto}://${host}`
}

export function buildManifestPlist({ ipaUrl, bundleId, version, title }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>items</key>
  <array>
    <dict>
      <key>assets</key>
      <array>
        <dict>
          <key>kind</key>
          <string>software-package</string>
          <key>url</key>
          <string>${escapeXml(ipaUrl)}</string>
        </dict>
      </array>
      <key>metadata</key>
      <dict>
        <key>bundle-identifier</key>
        <string>${escapeXml(bundleId)}</string>
        <key>bundle-version</key>
        <string>${escapeXml(version)}</string>
        <key>kind</key>
        <string>software</string>
        <key>title</key>
        <string>${escapeXml(title)}</string>
      </dict>
    </dict>
  </array>
</dict>
</plist>
`
}

export function buildLandingHtml({ title, bundleId, version, manifestUrl, ipaSizeBytes }) {
  const itmsHref = `itms-services://?action=download-manifest&url=${encodeURIComponent(manifestUrl)}`
  const isHttps = manifestUrl.startsWith("https://")
  const sizeMiB = (ipaSizeBytes / (1024 * 1024)).toFixed(2)
  const warningHtml = isHttps
    ? ""
    : `<p class="warn">Warning: manifest URL is not HTTPS (${escapeHtml(manifestUrl)}). iOS OTA installation requires a CA-trusted HTTPS URL.</p>`

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Install ${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 2rem auto; max-width: 30rem; padding: 0 1.25rem; color: #111; }
    h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
    .meta { color: #555; font-size: 0.9rem; margin-bottom: 1.5rem; }
    .btn { display: inline-block; background: #007aff; color: #fff; text-decoration: none; font-weight: 600; padding: 0.85rem 1.4rem; border-radius: 0.75rem; font-size: 1.05rem; }
    .note { margin-top: 1.25rem; color: #444; font-size: 0.9rem; line-height: 1.45; }
    .warn { background: #fff3cd; border: 1px solid #ffda6a; color: #664d03; padding: 0.75rem; border-radius: 0.5rem; font-size: 0.85rem; }
    code { word-break: break-all; font-size: 0.8rem; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">${escapeHtml(bundleId)} · v${escapeHtml(version)} · ${sizeMiB} MiB</div>
  ${warningHtml}
  <p><a class="btn" href="${escapeHtml(itmsHref)}">Install on iOS</a></p>
  <p class="note">Open this page in <strong>iOS Safari</strong>, tap <strong>Install on iOS</strong>, confirm the prompt, then return to the Home Screen to monitor installation.</p>
  <p class="note">Manifest: <code>${escapeHtml(manifestUrl)}</code></p>
</body>
</html>
`
}

export function parseByteRange(rangeHeader, fileSize) {
  if (!rangeHeader || fileSize <= 0) return null
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader).trim())
  if (!match) return null
  const [, rawStart, rawEnd] = match
  if (rawStart === "" && rawEnd === "") return null

  let start
  let end
  if (rawStart === "") {
    const suffixLength = Number(rawEnd)
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) return null
    start = Math.max(0, fileSize - suffixLength)
    end = fileSize - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === "" ? fileSize - 1 : Math.min(Number(rawEnd), fileSize - 1)
  }

  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= fileSize || start > end) {
    return null
  }
  return { start, end }
}

export function createOtaServer(options) {
  const ipaPath = resolve(options.ipa)
  const ipaStat = statSync(ipaPath)
  if (!ipaStat.isFile()) {
    throw new Error(`--ipa path is not a regular file: ${ipaPath}`)
  }
  const ipaSize = ipaStat.size
  const ipaFilename = basename(ipaPath).replace(/[^A-Za-z0-9._-]/g, "_") || "app.ipa"
  const prefix = options.token ? `/${options.token}` : ""
  const landingPath = `${prefix}/`
  const manifestPath = `${prefix}/manifest.plist`
  const ipaRoutePath = `${prefix}/app.ipa`

  const server = http.createServer((req, res) => {
    const method = (req.method || "GET").toUpperCase()
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" })
      res.end("Method Not Allowed\n")
      return
    }

    const pathname = new URL(req.url || "/", "http://127.0.0.1").pathname

    if (prefix && pathname === prefix) {
      res.writeHead(302, { location: landingPath, "cache-control": "no-store" })
      res.end()
      return
    }

    if (pathname === landingPath) {
      const origin = resolvePublicOrigin(req, options.publicUrl)
      const manifestUrl = `${origin}${manifestPath}`
      const html = buildLandingHtml({
        title: options.title,
        bundleId: options.bundleId,
        version: options.version,
        manifestUrl,
        ipaSizeBytes: ipaSize,
      })
      const body = Buffer.from(html, "utf8")
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-length": String(body.length),
        "cache-control": "no-store",
      })
      res.end(method === "HEAD" ? undefined : body)
      return
    }

    if (pathname === manifestPath) {
      const origin = resolvePublicOrigin(req, options.publicUrl)
      const ipaUrl = `${origin}${ipaRoutePath}`
      const xml = buildManifestPlist({
        ipaUrl,
        bundleId: options.bundleId,
        version: options.version,
        title: options.title,
      })
      const body = Buffer.from(xml, "utf8")
      res.writeHead(200, {
        "content-type": "application/xml; charset=utf-8",
        "content-length": String(body.length),
        "cache-control": "no-store",
      })
      res.end(method === "HEAD" ? undefined : body)
      return
    }

    if (pathname === ipaRoutePath) {
      const rangeHeader = req.headers.range
      const baseHeaders = {
        "content-type": "application/octet-stream",
        "accept-ranges": "bytes",
        "content-disposition": `attachment; filename="${ipaFilename}"`,
        "cache-control": "no-store",
      }

      if (rangeHeader) {
        const range = parseByteRange(rangeHeader, ipaSize)
        if (!range) {
          res.writeHead(416, {
            ...baseHeaders,
            "content-range": `bytes */${ipaSize}`,
          })
          res.end()
          return
        }
        const length = range.end - range.start + 1
        res.writeHead(206, {
          ...baseHeaders,
          "content-length": String(length),
          "content-range": `bytes ${range.start}-${range.end}/${ipaSize}`,
        })
        if (method === "HEAD") {
          res.end()
          return
        }
        createReadStream(ipaPath, { start: range.start, end: range.end }).pipe(res)
        return
      }

      res.writeHead(200, {
        ...baseHeaders,
        "content-length": String(ipaSize),
      })
      if (method === "HEAD") {
        res.end()
        return
      }
      createReadStream(ipaPath).pipe(res)
      return
    }

    res.writeHead(404, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" })
    res.end("Not Found\n")
  })

  return {
    server,
    paths: { landingPath, manifestPath, ipaRoutePath },
    ipaSize,
  }
}

function printHelp() {
  process.stdout.write(`Usage: serve-ota.mjs --ipa <App.ipa> --bundle-id <id> [options]

Serve an iOS OTA manifest.plist, signed .ipa (with HEAD and byte-range 206),
and Safari install landing page for cellular-only fallback installs.

Options:
  --ipa <path>          Path to signed .ipa file (required)
  --bundle-id <id>      CFBundleIdentifier (required)
  --version <ver>       CFBundleShortVersionString (default: 1.0)
  --title <name>        Display title (default: IPA filename)
  --public-url <url>    External HTTPS base URL (optional if proxy sets X-Forwarded-Proto + Host)
  --host <addr>         Bind host (default: ${DEFAULT_HOST})
  --port <port>         Bind port (default: ${DEFAULT_PORT})
  --token <str>         Custom URL path prefix token (default: random 24-hex)
  --no-token            Serve directly at /, /manifest.plist, /app.ipa
  -h, --help            Show this help message
`)
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])
if (isMain) {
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

  const { server, paths, ipaSize } = createOtaServer(options)
  server.listen(options.port, options.host, () => {
    const addr = server.address()
    const boundPort = typeof addr === "object" && addr ? addr.port : options.port
    const localBase = `http://${options.host}:${boundPort}`
    const publicBase = options.publicUrl || null
    process.stdout.write(
      `${JSON.stringify({
        event: "ready",
        host: options.host,
        port: boundPort,
        token: options.token || null,
        ipaSizeBytes: ipaSize,
        localUrl: `${localBase}${paths.landingPath}`,
        manifestPath: paths.manifestPath,
        ipaPath: paths.ipaRoutePath,
        publicUrl: publicBase ? `${publicBase}${paths.landingPath}` : null,
      })}\n`,
    )
  })
}
