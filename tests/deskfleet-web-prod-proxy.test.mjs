import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import {
  CookieJar,
  createWebProdProxyServer,
  isBackendPath,
  parseArgs,
  rewriteSetCookie,
} from "../.apm/skills/deskfleet-device-testing/scripts/serve-web-prod-proxy.mjs"

test("isBackendPath matches DeskFleet API and health routes only", () => {
  assert.equal(isBackendPath("/api"), true)
  assert.equal(isBackendPath("/api/auth/config"), true)
  assert.equal(isBackendPath("/api?foo=1"), true)
  assert.equal(isBackendPath("/healthz"), true)
  assert.equal(isBackendPath("/"), false)
  assert.equal(isBackendPath("/auth/login"), false)
  assert.equal(isBackendPath("/assets/app.js"), false)
  assert.equal(isBackendPath("/apiv2"), false)
})

test("rewriteSetCookie strips Secure, Domain, and relaxes SameSite=None", () => {
  const rewritten = rewriteSetCookie([
    "deskfleet_session=abc; Path=/; HttpOnly; Secure; Domain=.deskfleet.example; SameSite=None",
    "deskfleet_csrf=xyz; Path=/; SameSite=Lax; Secure",
  ])
  assert.deepEqual(rewritten, [
    "deskfleet_session=abc; Path=/; HttpOnly; SameSite=Lax",
    "deskfleet_csrf=xyz; Path=/; SameSite=Lax",
  ])
})

test("CookieJar ingests, expires, merges, and persists cookies", () => {
  const dir = mkdtempSync(join(tmpdir(), "df-proxy-jar-"))
  const jarPath = join(dir, "cookies.json")
  try {
    const jar = new CookieJar(jarPath)
    jar.ingest([
      "deskfleet_csrf=token1; Path=/; SameSite=Lax",
      "deskfleet_session=sess1; Path=/; HttpOnly",
    ])
    assert.equal(jar.size, 2)
    assert.equal(jar.merge(undefined), "deskfleet_csrf=token1; deskfleet_session=sess1")
    assert.equal(jar.merge("deskfleet_csrf=browser-override"), "deskfleet_csrf=browser-override; deskfleet_session=sess1")

    const reloaded = new CookieJar(jarPath)
    assert.equal(reloaded.size, 2)
    reloaded.ingest("deskfleet_session=; Path=/; Max-Age=0")
    assert.equal(reloaded.size, 1)
    assert.equal(reloaded.merge(undefined), "deskfleet_csrf=token1")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("parseArgs parses CLI options and validates port", () => {
  const parsed = parseArgs([
    "--dist", "/tmp/dist",
    "--backend", "https://example.test/ignored-path",
    "--port", "6000",
    "--cookie-jar", "/tmp/jar.json",
    "--debug",
  ], {})
  assert.equal(parsed.dist, "/tmp/dist")
  assert.equal(parsed.backend, "https://example.test")
  assert.equal(parsed.port, 6000)
  assert.equal(parsed.cookieJar, "/tmp/jar.json")
  assert.equal(parsed.debug, true)
  assert.throws(() => parseArgs(["--port", "99999"], {}), /Invalid --port/)
})

test("proxy serves SPA with iframe Capacitor shim, strips security headers, and replays jar cookies", async () => {
  const dir = mkdtempSync(join(tmpdir(), "df-proxy-e2e-"))
  const distDir = join(dir, "dist")
  mkdirSync(join(distDir, "assets"), { recursive: true })
  writeFileSync(join(distDir, "index.html"), "<!doctype html><html><head><title>App</title></head><body><div id=\"root\"></div></body></html>")
  writeFileSync(join(distDir, "assets/app.js"), "console.log('ok')")

  const seenRequests = []
  const upstream = http.createServer((req, res) => {
    seenRequests.push({
      method: req.method,
      url: req.url,
      host: req.headers.host,
      origin: req.headers.origin,
      cookie: req.headers.cookie,
    })
    if (req.url === "/api/auth/config") {
      res.writeHead(200, {
        "content-type": "application/json",
        "set-cookie": "deskfleet_csrf=secret_csrf_token_1234567890123456; Path=/; Secure; SameSite=Lax",
        "strict-transport-security": "max-age=31536000",
        "x-frame-options": "DENY",
        "content-security-policy": "default-src 'self'",
      })
      res.end(JSON.stringify({ csrfToken: "secret_csrf_token_1234567890123456" }))
      return
    }
    if (req.url === "/api/auth/captcha/challenge") {
      const hasCsrf = (req.headers.cookie || "").includes("deskfleet_csrf=secret_csrf_token_1234567890123456")
      res.writeHead(hasCsrf ? 200 : 403, { "content-type": "application/json" })
      res.end(JSON.stringify({ ok: hasCsrf }))
      return
    }
    if (req.url === "/api/redirect") {
      res.writeHead(302, { location: `http://127.0.0.1:${upstream.address().port}/auth/done` })
      res.end()
      return
    }
    res.writeHead(404)
    res.end()
  })

  await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve))
  const upstreamOrigin = `http://127.0.0.1:${upstream.address().port}`

  const proxy = createWebProdProxyServer({
    distDir,
    backendOrigin: upstreamOrigin,
    useCookieJar: true,
    debug: false,
    log: () => {},
    logError: () => {},
  })
  await new Promise(resolve => proxy.listen(0, "127.0.0.1", resolve))
  const proxyPort = proxy.address().port

  try {
    // 1. Root HTML includes Capacitor iframe shim
    const rootRes = await fetch(`http://127.0.0.1:${proxyPort}/`)
    assert.equal(rootRes.status, 200)
    const rootHtml = await rootRes.text()
    assert.match(rootHtml, /CapacitorCustomPlatform/)

    // 2. SPA route falls back to index.html, missing asset returns 404
    const spaRes = await fetch(`http://127.0.0.1:${proxyPort}/auth/login`)
    assert.equal(spaRes.status, 200)
    const missingAsset = await fetch(`http://127.0.0.1:${proxyPort}/assets/nope.js`)
    assert.equal(missingAsset.status, 404)

    // 3. GET /api/auth/config strips HSTS/XFO/CSP and captures CSRF cookie
    const cfgRes = await fetch(`http://127.0.0.1:${proxyPort}/api/auth/config`)
    assert.equal(cfgRes.status, 200)
    assert.equal(cfgRes.headers.get("strict-transport-security"), null)
    assert.equal(cfgRes.headers.get("x-frame-options"), null)
    assert.equal(cfgRes.headers.get("content-security-policy"), null)

    // 4. POST without client cookies succeeds because proxy jar replays deskfleet_csrf + rewrites Origin
    const postRes = await fetch(`http://127.0.0.1:${proxyPort}/api/auth/captcha/challenge`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "login" }),
    })
    assert.equal(postRes.status, 200)
    assert.equal(seenRequests[1].origin, upstreamOrigin)

    // 5. Location redirect rewrites upstream origin to dynamic forwarded Host header
    const redirectLocation = await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: "127.0.0.1",
        port: proxyPort,
        path: "/api/redirect",
        headers: { host: "127.0.0.1:49999" },
      }, res => {
        res.resume()
        resolve(res.headers.location)
      })
      req.on("error", reject)
      req.end()
    })
    assert.equal(redirectLocation, "http://127.0.0.1:49999/auth/done")
  } finally {
    await new Promise(resolve => proxy.close(resolve))
    await new Promise(resolve => upstream.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  }
})
