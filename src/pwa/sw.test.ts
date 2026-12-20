import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import { describe, expect, it, vi } from "vitest"

const swPath = fileURLToPath(new URL("./sw.js", import.meta.url))
const swSource = readFileSync(swPath, "utf8")
const ORIGIN = "https://app.hadirinaja.test"

interface FakeCacheEntry {
  response: Response
}

interface FakeCache {
  store: Map<string, FakeCacheEntry>
  match: (request: Request | string) => Promise<Response | undefined>
  put: (request: Request | string, response: Response) => Promise<void>
  keys: () => Promise<string[]>
  delete: (request: Request | string) => Promise<boolean>
}

interface FakeResponseInit {
  status?: number
  headers?: Record<string, string>
  type?: ResponseType
}

function keyOf(request: Request | string): string {
  return typeof request === "string"
    ? new URL(request, ORIGIN).href
    : new URL(request.url, ORIGIN).href
}

function makeResponse(body: string, init: FakeResponseInit = {}): Response {
  const response = new Response(body, {
    status: init.status ?? 200,
    headers: init.headers ?? {},
  })
  if (init.type) {
    Object.defineProperty(response, "type", {
      value: init.type,
      configurable: true,
    })
  }
  return response
}

function createFakeCache(
  initial: Record<string, Response> = {},
  options: { failPut?: boolean } = {}
): FakeCache {
  const store = new Map<string, FakeCacheEntry>()
  for (const [key, response] of Object.entries(initial)) {
    store.set(keyOf(key), { response })
  }

  return {
    store,
    async match(request) {
      return store.get(keyOf(request))?.response.clone()
    },
    async put(request, response) {
      if (options.failPut) {
        throw new Error("QuotaExceededError")
      }
      store.set(keyOf(request), { response })
    },
    async keys() {
      return Array.from(store.keys())
    },
    async delete(request) {
      return store.delete(keyOf(request))
    },
  }
}

function createFakeCaches(initial: Record<string, FakeCache> = {}) {
  const map = new Map<string, FakeCache>(Object.entries(initial))
  return {
    map,
    async open(name: string) {
      let cache = map.get(name)
      if (!cache) {
        cache = createFakeCache()
        map.set(name, cache)
      }
      return cache
    },
    async keys() {
      return Array.from(map.keys())
    },
    async delete(name: string) {
      return map.delete(name)
    },
  }
}

type Listener = (event: Record<string, unknown>) => void

function loadServiceWorker(options: {
  fetchImpl: typeof fetch
  caches: ReturnType<typeof createFakeCaches>
  buildAssets?: string[]
}) {
  const listeners = new Map<string, Listener[]>()
  const skipWaiting = vi.fn(() => Promise.resolve())
  const claim = vi.fn(() => Promise.resolve())
  const source = options.buildAssets
    ? swSource.replace('"__HADIRINAJA_BUILD_ASSETS__"', () =>
        JSON.stringify(options.buildAssets)
      )
    : swSource

  const selfMock = {
    location: { origin: ORIGIN },
    clients: { claim },
    skipWaiting,
    addEventListener(type: string, listener: Listener) {
      const existing = listeners.get(type) ?? []
      existing.push(listener)
      listeners.set(type, existing)
    },
  }

  const context = vm.createContext({
    self: selfMock,
    caches: options.caches,
    fetch: options.fetchImpl,
    URL,
    Response,
    Headers,
    Set,
    Array,
    Promise,
    Error,
  })

  vm.runInContext(source, context, { filename: "sw.js" })

  function dispatchLifecycle(type: "install" | "activate") {
    const waited: Promise<unknown>[] = []
    for (const listener of listeners.get(type) ?? []) {
      listener({
        waitUntil(promise: Promise<unknown>) {
          waited.push(promise)
        },
      })
    }
    return { waited, done: Promise.all(waited) }
  }

  function dispatchMessage(data: unknown) {
    for (const listener of listeners.get("message") ?? []) {
      listener({ data })
    }
  }

  function dispatchFetch(request: {
    url: string
    method?: string
    mode?: RequestMode
  }) {
    let responsePromise: Promise<Response> | undefined
    const waited: Promise<unknown>[] = []
    const event = {
      request: {
        url: request.url,
        method: request.method ?? "GET",
        mode: request.mode ?? "cors",
      },
      respondWith(promise: Promise<Response>) {
        responsePromise = promise
      },
      waitUntil(promise: Promise<unknown>) {
        waited.push(promise)
      },
    }
    for (const listener of listeners.get("fetch") ?? []) {
      listener(event)
    }
    return {
      handled: responsePromise !== undefined,
      responsePromise,
      waited,
    }
  }

  return {
    skipWaiting,
    claim,
    dispatchLifecycle,
    dispatchMessage,
    dispatchFetch,
  }
}

describe("src/pwa/sw.js", () => {
  it("passes through non-GET, cross-origin, bypass paths, .php, /version.json, /sw.js, and static extensions", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const caches = createFakeCaches()
    const sw = loadServiceWorker({ fetchImpl, caches })

    const passThroughRequests: Array<{
      url: string
      method?: string
      mode?: RequestMode
    }> = [
      { url: `${ORIGIN}/jadwal`, method: "POST", mode: "navigate" },
      { url: "https://other.example/jadwal", mode: "navigate" },
      { url: `${ORIGIN}/api`, mode: "navigate" },
      { url: `${ORIGIN}/api/v1/evidence/123`, mode: "navigate" },
      { url: `${ORIGIN}/sanctum/csrf-cookie`, mode: "navigate" },
      { url: `${ORIGIN}/_serverFn/test`, mode: "cors" },
      { url: `${ORIGIN}/index.php`, mode: "navigate" },
      { url: `${ORIGIN}/nested/report.PHP`, mode: "navigate" },
      { url: `${ORIGIN}/version.json`, mode: "cors" },
      { url: `${ORIGIN}/sw.js`, mode: "cors" },
      { url: `${ORIGIN}/manifest.json`, mode: "navigate" },
      { url: `${ORIGIN}/robots.txt`, mode: "navigate" },
      { url: `${ORIGIN}/icons/icon-192.png`, mode: "no-cors" },
    ]

    for (const req of passThroughRequests) {
      const result = sw.dispatchFetch(req)
      expect(result.handled, `expected pass-through for ${req.url}`).toBe(false)
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("treats /apiary as a normal navigation rather than /api", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      makeResponse("<h1>Apiary</h1>", {
        status: 200,
        headers: { "content-type": "text/html" },
      })
    )
    const caches = createFakeCaches()
    const sw = loadServiceWorker({ fetchImpl, caches })

    const result = sw.dispatchFetch({
      url: `${ORIGIN}/apiary`,
      mode: "navigate",
    })
    expect(result.handled).toBe(true)
    const response = await result.responsePromise
    expect(response?.status).toBe(200)
    expect(await response?.text()).toContain("Apiary")
  })

  it("returns online navigation responses as is, including 500", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      makeResponse("Server error", {
        status: 500,
        headers: { "content-type": "text/html" },
      })
    )
    const caches = createFakeCaches()
    const sw = loadServiceWorker({ fetchImpl, caches })

    const result = sw.dispatchFetch({
      url: `${ORIGIN}/hari-ini`,
      mode: "navigate",
    })
    expect(result.handled).toBe(true)
    const response = await result.responsePromise
    expect(response?.status).toBe(500)
    expect(await response?.text()).toBe("Server error")
    expect(result.waited).toHaveLength(0)
  })

  it("falls back offline from shell to offline.html to Response.error()", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch")
    })

    const withShell = loadServiceWorker({
      fetchImpl,
      caches: createFakeCaches({
        "hadirinaja-shell-v1": createFakeCache({
          "/_shell.html": makeResponse("shell"),
          "/offline.html": makeResponse("offline"),
        }),
      }),
    })
    const shellRes = await withShell.dispatchFetch({
      url: `${ORIGIN}/jadwal`,
      mode: "navigate",
    }).responsePromise
    expect(await shellRes?.text()).toBe("shell")

    const withOfflineOnly = loadServiceWorker({
      fetchImpl,
      caches: createFakeCaches({
        "hadirinaja-shell-v1": createFakeCache({
          "/offline.html": makeResponse("offline"),
        }),
      }),
    })
    const offlineRes = await withOfflineOnly.dispatchFetch({
      url: `${ORIGIN}/jadwal`,
      mode: "navigate",
    }).responsePromise
    expect(await offlineRes?.text()).toBe("offline")

    const withNeither = loadServiceWorker({
      fetchImpl,
      caches: createFakeCaches(),
    })
    const errorRes = await withNeither.dispatchFetch({
      url: `${ORIGIN}/jadwal`,
      mode: "navigate",
    }).responsePromise
    expect(errorRes?.type).toBe("error")
  })

  it("never stores a navigation URL or response with sensitive tokens", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url
      if (url === "/_shell.html") {
        return makeResponse(
          '<html><head><script src="/assets/app.js"></script></head></html>',
          { status: 200, headers: { "content-type": "text/html" } }
        )
      }
      if (url === "/assets/app.js") {
        return makeResponse("console.log('ok')", {
          status: 200,
          type: "basic",
          headers: { "content-type": "application/javascript" },
        })
      }
      return makeResponse("activation page", {
        status: 200,
        headers: { "content-type": "text/html" },
      })
    })
    const caches = createFakeCaches()
    const sw = loadServiceWorker({ fetchImpl, caches })

    const result = sw.dispatchFetch({
      url: `${ORIGIN}/activate?token=secret`,
      mode: "navigate",
    })
    const response = await result.responsePromise
    expect(await response?.text()).toBe("activation page")
    await Promise.all(result.waited)

    for (const cache of caches.map.values()) {
      for (const key of await cache.keys()) {
        expect(key).not.toContain("activate")
        expect(key).not.toContain("secret")
      }
    }
    expect(
      await (await caches.open("hadirinaja-shell-v1")).match("/_shell.html")
    ).toBeDefined()
  })

  it("serves /assets/* cache-first, stores only 200 basic non-HTML, and survives failed cache writes", async () => {
    const cachedAsset = makeResponse("cached-js", {
      status: 200,
      type: "basic",
      headers: { "content-type": "application/javascript" },
    })
    const fetchHit = vi.fn<typeof fetch>()
    const swHit = loadServiceWorker({
      fetchImpl: fetchHit,
      caches: createFakeCaches({
        "hadirinaja-assets-v1": createFakeCache({
          "/assets/hit.js": cachedAsset,
        }),
      }),
    })
    const hitRes = await swHit.dispatchFetch({
      url: `${ORIGIN}/assets/hit.js`,
    }).responsePromise
    expect(await hitRes?.text()).toBe("cached-js")
    expect(fetchHit).not.toHaveBeenCalled()

    const fetchMiss = vi.fn<typeof fetch>(async (input) => {
      const url = (input as Request).url
      if (url.endsWith("/good.js")) {
        return makeResponse("good-js", {
          status: 200,
          type: "basic",
          headers: { "content-type": "application/javascript" },
        })
      }
      if (url.endsWith("/missing.js")) {
        return makeResponse("not found", {
          status: 404,
          type: "basic",
          headers: { "content-type": "application/javascript" },
        })
      }
      if (url.endsWith("/cors.js")) {
        return makeResponse("cors-js", {
          status: 200,
          type: "cors",
          headers: { "content-type": "application/javascript" },
        })
      }
      return makeResponse("<html>fallback</html>", {
        status: 200,
        type: "basic",
        headers: { "content-type": "text/html; charset=utf-8" },
      })
    })
    const missCaches = createFakeCaches()
    const swMiss = loadServiceWorker({
      fetchImpl: fetchMiss,
      caches: missCaches,
    })

    const goodRes = await swMiss.dispatchFetch({
      url: `${ORIGIN}/assets/good.js`,
    }).responsePromise
    expect(await goodRes?.text()).toBe("good-js")
    const missingRes = await swMiss.dispatchFetch({
      url: `${ORIGIN}/assets/missing.js`,
    }).responsePromise
    expect(missingRes?.status).toBe(404)
    const corsRes = await swMiss.dispatchFetch({
      url: `${ORIGIN}/assets/cors.js`,
    }).responsePromise
    expect(await corsRes?.text()).toBe("cors-js")
    const htmlRes = await swMiss.dispatchFetch({
      url: `${ORIGIN}/assets/spa-fallback.js`,
    }).responsePromise
    expect(await htmlRes?.text()).toContain("fallback")

    const assetsCache = await missCaches.open("hadirinaja-assets-v1")
    expect(await assetsCache.keys()).toEqual([`${ORIGIN}/assets/good.js`])

    const swQuota = loadServiceWorker({
      fetchImpl: vi.fn<typeof fetch>(async () =>
        makeResponse("quota-js", {
          status: 200,
          type: "basic",
          headers: { "content-type": "application/javascript" },
        })
      ),
      caches: createFakeCaches({
        "hadirinaja-assets-v1": createFakeCache({}, { failPut: true }),
      }),
    })
    const quotaRes = await swQuota.dispatchFetch({
      url: `${ORIGIN}/assets/quota.js`,
    }).responsePromise
    expect(await quotaRes?.text()).toBe("quota-js")
  })

  it("keeps the previous shell when any referenced asset fails during refresh", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url
      if (url === "/offline.html") {
        return makeResponse("offline-page", {
          status: 200,
          type: "basic",
          headers: { "content-type": "text/html" },
        })
      }
      if (url === "/_shell.html") {
        return makeResponse(
          '<html><link rel="stylesheet" href="/assets/ok.css"><script src="/assets/broken.js"></script><script src="/assets/ok.css"></script><script src="https://cdn.example/assets/ext.js"></script></html>',
          {
            status: 200,
            type: "basic",
            headers: { "content-type": "text/html" },
          }
        )
      }
      if (url === "/assets/ok.css") {
        return makeResponse("body{}", {
          status: 200,
          type: "basic",
          headers: { "content-type": "text/css" },
        })
      }
      return makeResponse("missing", {
        status: 404,
        type: "basic",
        headers: { "content-type": "application/javascript" },
      })
    })
    const caches = createFakeCaches({
      "hadirinaja-shell-v1": createFakeCache({
        "/_shell.html": makeResponse("previous-shell"),
      }),
    })
    const sw = loadServiceWorker({ fetchImpl, caches })

    await sw.dispatchLifecycle("install").done
    const shell = await (await caches.open("hadirinaja-shell-v1")).match(
      "/_shell.html"
    )
    expect(await shell?.text()).toBe("previous-shell")
    const offline = await (await caches.open("hadirinaja-shell-v1")).match(
      "/offline.html"
    )
    expect(await offline?.text()).toBe("offline-page")
    expect(fetchImpl).toHaveBeenCalledWith("/_shell.html", {
      cache: "no-cache",
    })
    expect(fetchImpl).not.toHaveBeenCalledWith(
      "https://cdn.example/assets/ext.js"
    )
  })

  it("never skips waiting on install or unrelated messages, only on SKIP_WAITING", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      makeResponse("ok", {
        status: 200,
        type: "basic",
        headers: { "content-type": "text/html" },
      })
    )
    const sw = loadServiceWorker({ fetchImpl, caches: createFakeCaches() })

    await sw.dispatchLifecycle("install").done
    expect(sw.skipWaiting).not.toHaveBeenCalled()

    sw.dispatchMessage(null)
    sw.dispatchMessage({ type: "OTHER" })
    expect(sw.skipWaiting).not.toHaveBeenCalled()

    sw.dispatchMessage({ type: "SKIP_WAITING" })
    expect(sw.skipWaiting).toHaveBeenCalledTimes(1)
  })

  it("deletes only outdated hadirinaja- caches on activate and claims clients", async () => {
    const caches = createFakeCaches({
      "hadirinaja-shell-v0": createFakeCache(),
      "hadirinaja-assets-old": createFakeCache(),
      "hadirinaja-shell-v1": createFakeCache(),
      "hadirinaja-assets-v1": createFakeCache(),
      "other-app-cache-v1": createFakeCache(),
    })
    const sw = loadServiceWorker({
      fetchImpl: vi.fn<typeof fetch>(),
      caches,
    })

    await sw.dispatchLifecycle("activate").done
    const remaining = (await caches.keys()).sort()
    expect(remaining).toEqual([
      "hadirinaja-assets-v1",
      "hadirinaja-shell-v1",
      "other-app-cache-v1",
    ])
    expect(sw.claim).toHaveBeenCalledTimes(1)
  })

  it("evicts stale assets while keeping listed and cached-shell assets", async () => {
    const assetsCache = createFakeCache({
      "/assets/keep-current.js": makeResponse("current"),
      "/assets/keep-shell-only.css": makeResponse("shell-css"),
      "/assets/stale-old.js": makeResponse("stale"),
    })
    const shellCache = createFakeCache({
      "/_shell.html": makeResponse(
        '<html><link rel="stylesheet" href="/assets/keep-shell-only.css"></html>'
      ),
    })
    const caches = createFakeCaches({
      "hadirinaja-assets-v1": assetsCache,
      "hadirinaja-shell-v1": shellCache,
    })
    const sw = loadServiceWorker({
      fetchImpl: vi.fn<typeof fetch>(),
      caches,
      buildAssets: ["/assets/keep-current.js", "/assets/not-cached-yet.js"],
    })

    await sw.dispatchLifecycle("activate").done
    expect((await assetsCache.keys()).sort()).toEqual([
      `${ORIGIN}/assets/keep-current.js`,
      `${ORIGIN}/assets/keep-shell-only.css`,
    ])
    expect(sw.claim).toHaveBeenCalledTimes(1)
  })

  it("evicts assets using Request entries returned by cache.keys()", async () => {
    const assetsCache = createFakeCache({
      "/assets/keep.js": makeResponse("keep"),
      "/assets/drop.js": makeResponse("drop"),
    })
    const baseKeys = assetsCache.keys.bind(assetsCache)
    assetsCache.keys = async () =>
      (await baseKeys()).map((url) => ({ url }) as unknown as string)

    const caches = createFakeCaches({
      "hadirinaja-assets-v1": assetsCache,
    })
    const sw = loadServiceWorker({
      fetchImpl: vi.fn<typeof fetch>(),
      caches,
      buildAssets: ["/assets/keep.js"],
    })

    await sw.dispatchLifecycle("activate").done
    expect(await baseKeys()).toEqual([`${ORIGIN}/assets/keep.js`])
    expect(sw.claim).toHaveBeenCalledTimes(1)
  })

  it("evicts nothing when the build assets placeholder is unsubstituted", async () => {
    const assetsCache = createFakeCache({
      "/assets/old-1.js": makeResponse("1"),
      "/assets/old-2.js": makeResponse("2"),
    })
    const caches = createFakeCaches({
      "hadirinaja-assets-v1": assetsCache,
    })
    const sw = loadServiceWorker({
      fetchImpl: vi.fn<typeof fetch>(),
      caches,
    })

    await sw.dispatchLifecycle("activate").done
    expect((await assetsCache.keys()).sort()).toEqual([
      `${ORIGIN}/assets/old-1.js`,
      `${ORIGIN}/assets/old-2.js`,
    ])
    expect(sw.claim).toHaveBeenCalledTimes(1)
  })

  it("still claims clients when eviction throws", async () => {
    const failingAssetsCache = createFakeCache({
      "/assets/old.js": makeResponse("old"),
    })
    failingAssetsCache.keys = async () => {
      throw new Error("IndexedDB unavailable")
    }
    const caches = createFakeCaches({
      "hadirinaja-assets-v1": failingAssetsCache,
    })
    const sw = loadServiceWorker({
      fetchImpl: vi.fn<typeof fetch>(),
      caches,
      buildAssets: ["/assets/new.js"],
    })

    await sw.dispatchLifecycle("activate").done
    expect(sw.claim).toHaveBeenCalledTimes(1)
  })
})
