import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import {
  buildLandingHtml,
  buildManifestPlist,
  createOtaServer,
  parseArgs,
  parseByteRange,
  resolvePublicOrigin,
} from "../.apm/skills/ios-remote-install/scripts/serve-ota.mjs"

function request(port, path, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
      const chunks = []
      res.on("data", chunk => chunks.push(chunk))
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        })
      })
    })
    req.on("error", reject)
    req.end()
  })
}

test("parseArgs validates required flags, public URL, port, and token", () => {
  const parsed = parseArgs([
    "--ipa", "/tmp/Demo.ipa",
    "--bundle-id", "com.example.demo",
    "--version", "2.3.4",
    "--title", "Demo App",
    "--public-url", "https://ota.example.com/sub/",
    "--port", "9000",
    "--token", "abc_123",
  ], {})

  assert.equal(parsed.ipa, "/tmp/Demo.ipa")
  assert.equal(parsed.bundleId, "com.example.demo")
  assert.equal(parsed.version, "2.3.4")
  assert.equal(parsed.title, "Demo App")
  assert.equal(parsed.publicUrl, "https://ota.example.com/sub")
  assert.equal(parsed.port, 9000)
  assert.equal(parsed.token, "abc_123")

  const autoToken = parseArgs(["--ipa", "/tmp/MyApp.ipa", "--bundle-id", "com.example.my"], {})
  assert.equal(autoToken.title, "MyApp")
  assert.match(autoToken.token, /^[0-9a-f]{24}$/)

  const noToken = parseArgs(["--ipa", "/tmp/MyApp.ipa", "--bundle-id", "com.example.my", "--no-token"], {})
  assert.equal(noToken.token, "")

  assert.throws(() => parseArgs(["--bundle-id", "com.example.x"], {}), /Missing required --ipa/)
  assert.throws(() => parseArgs(["--ipa", "/tmp/a.ipa"], {}), /Missing required --bundle-id/)
  assert.throws(() => parseArgs(["--ipa", "/tmp/a.ipa", "--bundle-id", "a", "--port", "70000"], {}), /Invalid --port/)
  assert.throws(() => parseArgs(["--ipa", "/tmp/a.ipa", "--bundle-id", "a", "--token", "../bad"], {}), /Invalid --token/)
})

test("buildManifestPlist escapes XML characters properly", () => {
  const xml = buildManifestPlist({
    ipaUrl: "https://ota.example.com/tok/app.ipa?a=1&b=2",
    bundleId: "com.example.app",
    version: "1.2.3",
    title: "App <Beta> & More",
  })
  assert.match(xml, /<string>https:\/\/ota\.example\.com\/tok\/app\.ipa\?a=1&amp;b=2<\/string>/)
  assert.match(xml, /<string>App &lt;Beta&gt; &amp; More<\/string>/)
  assert.match(xml, /<string>com\.example\.app<\/string>/)
  assert.match(xml, /<string>1\.2\.3<\/string>/)
})

test("parseByteRange handles explicit, open-ended, suffix, and invalid ranges", () => {
  assert.deepEqual(parseByteRange("bytes=0-3", 10), { start: 0, end: 3 })
  assert.deepEqual(parseByteRange("bytes=5-", 10), { start: 5, end: 9 })
  assert.deepEqual(parseByteRange("bytes=-4", 10), { start: 6, end: 9 })
  assert.deepEqual(parseByteRange("bytes=0-999", 10), { start: 0, end: 9 })
  assert.equal(parseByteRange("bytes=10-12", 10), null)
  assert.equal(parseByteRange("bytes=5-2", 10), null)
  assert.equal(parseByteRange("bytes=0-1, 3-4", 10), null)
  assert.equal(parseByteRange("invalid", 10), null)
})

test("resolvePublicOrigin prefers configured URL, then X-Forwarded headers, then Host", () => {
  assert.equal(
    resolvePublicOrigin({ headers: { host: "127.0.0.1:8787" } }, "https://fixed.example.com/"),
    "https://fixed.example.com",
  )
  assert.equal(
    resolvePublicOrigin({
      headers: {
        host: "127.0.0.1:8787",
        "x-forwarded-proto": "https, http",
        "x-forwarded-host": "demo.trycloudflare.com",
      },
    }, null),
    "https://demo.trycloudflare.com",
  )
  assert.equal(
    resolvePublicOrigin({ headers: { host: "127.0.0.1:8787" } }, null),
    "http://127.0.0.1:8787",
  )
})

test("buildLandingHtml renders itms-services link and warns on non-HTTPS manifest", () => {
  const httpsHtml = buildLandingHtml({
    title: "My App",
    bundleId: "com.example.app",
    version: "1.0",
    manifestUrl: "https://demo.trycloudflare.com/tok/manifest.plist",
    ipaSizeBytes: 1024 * 1024,
  })
  assert.match(httpsHtml, /itms-services:\/\/\?action=download-manifest&amp;url=https%3A%2F%2Fdemo\.trycloudflare\.com%2Ftok%2Fmanifest\.plist/)
  assert.doesNotMatch(httpsHtml, /Warning: manifest URL is not HTTPS/)

  const httpHtml = buildLandingHtml({
    title: "My App",
    bundleId: "com.example.app",
    version: "1.0",
    manifestUrl: "http://127.0.0.1:8787/tok/manifest.plist",
    ipaSizeBytes: 1024,
  })
  assert.match(httpHtml, /Warning: manifest URL is not HTTPS/)
})

test("OTA server serves token-scoped landing page, dynamic manifest.plist, HEAD, and 206 byte ranges", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ios-ota-test-"))
  const ipaPath = join(dir, "Sample.ipa")
  const payload = Buffer.from("0123456789abcdefghijklmnopqrstuvwxyz", "utf8")
  writeFileSync(ipaPath, payload)

  const { server } = createOtaServer({
    ipa: ipaPath,
    bundleId: "com.example.sample",
    version: "0.9.1",
    title: "Sample",
    publicUrl: null,
    token: "secret42",
  })

  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  const port = server.address().port

  try {
    // Unscoped root must 404 when token is active
    const rootRes = await request(port, "/")
    assert.equal(rootRes.status, 404)

    // Token path without trailing slash redirects to trailing slash
    const redirRes = await request(port, "/secret42")
    assert.equal(redirRes.status, 302)
    assert.equal(redirRes.headers.location, "/secret42/")

    // Landing page derives HTTPS origin from forwarded headers
    const landingRes = await request(port, "/secret42/", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "sample.trycloudflare.com",
      },
    })
    assert.equal(landingRes.status, 200)
    assert.match(landingRes.body.toString("utf8"), /itms-services:\/\/\?action=download-manifest&amp;url=https%3A%2F%2Fsample\.trycloudflare\.com%2Fsecret42%2Fmanifest\.plist/)

    // Manifest resolves HTTPS IPA URL dynamically
    const manifestRes = await request(port, "/secret42/manifest.plist", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "sample.trycloudflare.com",
      },
    })
    assert.equal(manifestRes.status, 200)
    assert.match(manifestRes.headers["content-type"], /application\/xml/)
    assert.match(manifestRes.body.toString("utf8"), /<string>https:\/\/sample\.trycloudflare\.com\/secret42\/app\.ipa<\/string>/)

    // HEAD /app.ipa reports size and Accept-Ranges without body
    const headRes = await request(port, "/secret42/app.ipa", { method: "HEAD" })
    assert.equal(headRes.status, 200)
    assert.equal(headRes.headers["accept-ranges"], "bytes")
    assert.equal(headRes.headers["content-length"], String(payload.length))
    assert.equal(headRes.body.length, 0)

    // Full GET /app.ipa returns entire payload
    const fullRes = await request(port, "/secret42/app.ipa")
    assert.equal(fullRes.status, 200)
    assert.deepEqual(fullRes.body, payload)

    // Partial Range GET /app.ipa returns 206 Partial Content
    const rangeRes = await request(port, "/secret42/app.ipa", {
      headers: { range: "bytes=10-15" },
    })
    assert.equal(rangeRes.status, 206)
    assert.equal(rangeRes.headers["content-range"], `bytes 10-15/${payload.length}`)
    assert.equal(rangeRes.body.toString("utf8"), "abcdef")

    // Invalid range returns 416
    const badRangeRes = await request(port, "/secret42/app.ipa", {
      headers: { range: "bytes=500-600" },
    })
    assert.equal(badRangeRes.status, 416)
    assert.equal(badRangeRes.headers["content-range"], `bytes */${payload.length}`)
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
