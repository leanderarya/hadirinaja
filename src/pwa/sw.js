const SHELL_CACHE = "hadirinaja-shell-v1"
const ASSETS_CACHE = "hadirinaja-assets-v1"
const CACHE_PREFIX = "hadirinaja-"
const CURRENT_CACHES = new Set([SHELL_CACHE, ASSETS_CACHE])

const SHELL_URL = "/_shell.html"
const OFFLINE_URL = "/offline.html"
const SW_URL = "/sw.js"
const VERSION_URL = "/version.json"
const BYPASS_PREFIXES = ["/api", "/sanctum", "/_serverFn"]
const BUILD_ASSETS = "__HADIRINAJA_BUILD_ASSETS__"

function hasSegmentPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

function isPassThroughPath(pathname) {
  if (BYPASS_PREFIXES.some((prefix) => hasSegmentPrefix(pathname, prefix))) {
    return true
  }
  if (pathname.toLowerCase().endsWith(".php")) {
    return true
  }
  return pathname === VERSION_URL || pathname === SW_URL
}

function hasFileExtension(pathname) {
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1)
  const dotIndex = lastSegment.lastIndexOf(".")
  return dotIndex > 0 && dotIndex < lastSegment.length - 1
}

function isHtmlResponse(response) {
  const contentType = response.headers.get("content-type") || ""
  return contentType.toLowerCase().includes("text/html")
}

function isCacheableAsset(response) {
  return (
    response.status === 200 &&
    response.type === "basic" &&
    !isHtmlResponse(response)
  )
}

function extractAssetUrls(html) {
  const urls = new Set()
  const pattern =
    /(?:^|\s)(?:href|src)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/gi
  let match = pattern.exec(html)

  while (match !== null) {
    const raw = match[1] ?? match[2] ?? match[3]
    if (raw) {
      try {
        const parsed = new URL(raw, self.location.origin)
        if (
          parsed.origin === self.location.origin &&
          parsed.pathname.startsWith("/assets/")
        ) {
          urls.add(`${parsed.pathname}${parsed.search}`)
        }
      } catch {
        // Ignore malformed attribute values in HTML.
      }
    }
    match = pattern.exec(html)
  }

  return Array.from(urls)
}

async function matchCached(cacheName, key) {
  try {
    const cache = await caches.open(cacheName)
    return await cache.match(key)
  } catch {
    return undefined
  }
}

async function cacheOfflinePage() {
  const response = await fetch(OFFLINE_URL, { cache: "no-cache" })
  if (!response.ok) {
    throw new Error(`Offline page fetch failed with status ${response.status}`)
  }
  const cache = await caches.open(SHELL_CACHE)
  await cache.put(OFFLINE_URL, response)
}

// Cache the shell only after every referenced asset is stored so an offline
// fallback never boots an HTML shell pointing at missing JS or CSS chunks.
async function refreshShell() {
  const response = await fetch(SHELL_URL, { cache: "no-cache" })
  if (!response.ok) {
    throw new Error(`Shell fetch failed with status ${response.status}`)
  }

  const html = await response.clone().text()
  const assetUrls = extractAssetUrls(html)
  const assetsCache = await caches.open(ASSETS_CACHE)

  for (const assetUrl of assetUrls) {
    const existing = await assetsCache.match(assetUrl)
    if (existing) {
      continue
    }
    const assetResponse = await fetch(assetUrl)
    if (!isCacheableAsset(assetResponse)) {
      throw new Error(`Asset fetch not cacheable: ${assetUrl}`)
    }
    await assetsCache.put(assetUrl, assetResponse)
  }

  const shellCache = await caches.open(SHELL_CACHE)
  await shellCache.put(SHELL_URL, response)
}

async function handleNavigation(event) {
  try {
    const response = await fetch(event.request)
    if (response.ok) {
      // Refresh in the background without delaying navigation or storing the URL.
      event.waitUntil(refreshShell().catch(() => {}))
    }
    return response
  } catch {
    const cachedShell = await matchCached(SHELL_CACHE, SHELL_URL)
    if (cachedShell) {
      return cachedShell
    }
    const cachedOffline = await matchCached(SHELL_CACHE, OFFLINE_URL)
    if (cachedOffline) {
      return cachedOffline
    }
    return Response.error()
  }
}

async function handleAsset(request) {
  const cached = await matchCached(ASSETS_CACHE, request)
  if (cached) {
    return cached
  }

  const response = await fetch(request)
  if (isCacheableAsset(response)) {
    try {
      const cache = await caches.open(ASSETS_CACHE)
      await cache.put(request, response.clone())
    } catch {
      // Quota or storage failures must not prevent returning the fetched asset.
    }
  }
  return response
}

// Evict only entries neither in the active build nor referenced by the cached
// shell so offline startup stays intact and unchanged chunks avoid re-downloads.
async function evictUnusedAssets() {
  if (!Array.isArray(BUILD_ASSETS)) {
    return
  }

  try {
    const keep = new Set()
    for (const assetPath of BUILD_ASSETS) {
      const parsed = new URL(assetPath, self.location.origin)
      keep.add(`${parsed.pathname}${parsed.search}`)
    }

    const shellCache = await caches.open(SHELL_CACHE)
    const cachedShell = await shellCache.match(SHELL_URL)
    if (cachedShell) {
      const html = await cachedShell.text()
      for (const assetUrl of extractAssetUrls(html)) {
        keep.add(assetUrl)
      }
    }

    const assetsCache = await caches.open(ASSETS_CACHE)
    const entries = await assetsCache.keys()
    await Promise.all(
      entries
        .filter((entry) => {
          const rawUrl = typeof entry === "string" ? entry : entry.url
          const parsed = new URL(rawUrl, self.location.origin)
          return !keep.has(`${parsed.pathname}${parsed.search}`)
        })
        .map((entry) => assetsCache.delete(entry))
    )
  } catch {
    // Eviction failures must not block activation or claiming clients.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    cacheOfflinePage()
      .catch(() => {})
      .then(() => refreshShell().catch(() => {}))
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.has(key)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => evictUnusedAssets())
      .then(() => self.clients.claim())
  )
})

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting()
  }
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") {
    return
  }

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) {
    return
  }

  // Must run before navigation handling so API/evidence tabs stay untouched.
  if (isPassThroughPath(url.pathname)) {
    return
  }

  if (request.mode === "navigate" && !hasFileExtension(url.pathname)) {
    event.respondWith(handleNavigation(event))
    return
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(handleAsset(request))
  }
})
