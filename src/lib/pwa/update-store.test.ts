// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react"
import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

function addEntryScript(src = "/assets/index-AAA111.js") {
  const script = document.createElement("script")
  script.type = "module"
  script.src = src
  document.head.appendChild(script)
  return script
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function createServiceWorkerMock({
  waiting = null,
  installing = null,
  hasRegistration = true,
  update = vi.fn(() => Promise.resolve()),
}: {
  waiting?: { postMessage: ReturnType<typeof vi.fn> } | null
  installing?: {
    state: string
    postMessage: ReturnType<typeof vi.fn>
    addEventListener: (event: string, listener: () => void) => void
    removeEventListener: (event: string, listener: () => void) => void
  } | null
  hasRegistration?: boolean
  update?: ReturnType<typeof vi.fn>
} = {}) {
  const swListeners = new Map<string, Set<() => void>>()
  const regListeners = new Map<string, Set<() => void>>()

  const registration = {
    waiting,
    installing,
    update,
    addEventListener: vi.fn((event: string, listener: () => void) => {
      if (!regListeners.has(event)) regListeners.set(event, new Set())
      regListeners.get(event)?.add(listener)
    }),
    removeEventListener: vi.fn((event: string, listener: () => void) => {
      regListeners.get(event)?.delete(listener)
    }),
    dispatch(event: string) {
      for (const listener of regListeners.get(event) ?? []) listener()
    },
  }

  const serviceWorker = {
    getRegistration: vi.fn(() =>
      Promise.resolve(hasRegistration ? registration : undefined)
    ),
    addEventListener: vi.fn((event: string, listener: () => void) => {
      if (!swListeners.has(event)) swListeners.set(event, new Set())
      swListeners.get(event)?.add(listener)
    }),
    removeEventListener: vi.fn((event: string, listener: () => void) => {
      swListeners.get(event)?.delete(listener)
    }),
    dispatch(event: string) {
      for (const listener of swListeners.get(event) ?? []) listener()
    },
  }

  Object.defineProperty(navigator, "serviceWorker", {
    value: serviceWorker,
    configurable: true,
  })

  return { serviceWorker, registration }
}

function createInstallingWorker(initialState = "installing") {
  const listeners = new Map<string, Set<() => void>>()
  const worker = {
    state: initialState,
    postMessage: vi.fn(),
    addEventListener: vi.fn((event: string, listener: () => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)?.add(listener)
    }),
    removeEventListener: vi.fn((event: string, listener: () => void) => {
      listeners.get(event)?.delete(listener)
    }),
    setState(next: string) {
      worker.state = next
      for (const listener of listeners.get("statechange") ?? []) listener()
    },
  }
  return worker
}

describe("update-store", () => {
  const reloadSpy = vi.fn()
  const originalLocation = window.location

  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    reloadSpy.mockReset()
    document.head.querySelectorAll('script[type="module"]').forEach((node) => {
      node.remove()
    })
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, reload: reloadSpy },
      configurable: true,
    })
    Object.defineProperty(navigator, "serviceWorker", {
      value: undefined,
      configurable: true,
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Object.defineProperty(window, "location", {
      value: originalLocation,
      configurable: true,
    })
  })

  it("does nothing on automatic checks when the page has no module entry script", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const { checkForUpdate, getAppUpdateSnapshot } = await import(
      "./update-store"
    )
    await checkForUpdate()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(getAppUpdateSnapshot().status).toBe("idle")
  })

  it("treats equal builds as idle and different builds (including rollbacks) as available", async () => {
    addEntryScript("/assets/index-BBB222.js")
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ build: "index-BBB222" }))
      .mockResolvedValueOnce(jsonResponse({ build: "index-AAA111" }))
    vi.stubGlobal("fetch", fetchMock)
    const { registration } = createServiceWorkerMock()

    const { CHECK_THROTTLE_MS, checkForUpdate, getAppUpdateSnapshot } =
      await import("./update-store")

    await checkForUpdate()
    expect(fetchMock).toHaveBeenCalledWith("/version.json", {
      cache: "no-store",
    })
    expect(getAppUpdateSnapshot().status).toBe("idle")
    expect(getAppUpdateSnapshot().available).toBe(false)
    expect(registration.update).not.toHaveBeenCalled()

    vi.advanceTimersByTime(CHECK_THROTTLE_MS)
    await checkForUpdate()
    expect(getAppUpdateSnapshot().status).toBe("available")
    expect(getAppUpdateSnapshot().available).toBe(true)
    expect(registration.update).toHaveBeenCalledTimes(1)
    expect(reloadSpy).not.toHaveBeenCalled()
  })

  it("ignores malformed, 404, and offline responses silently", async () => {
    addEntryScript("/assets/index-AAA111.js")
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ build: "   " }))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    vi.stubGlobal("fetch", fetchMock)

    const { CHECK_THROTTLE_MS, checkForUpdate, getAppUpdateSnapshot } =
      await import("./update-store")

    await checkForUpdate()
    expect(getAppUpdateSnapshot().status).toBe("idle")

    vi.advanceTimersByTime(CHECK_THROTTLE_MS)
    await checkForUpdate()
    expect(getAppUpdateSnapshot().status).toBe("idle")

    vi.advanceTimersByTime(CHECK_THROTTLE_MS)
    await checkForUpdate()
    expect(getAppUpdateSnapshot().status).toBe("idle")
  })

  it("never clears an already known available update when later checks fail", async () => {
    addEntryScript("/assets/index-AAA111.js")
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ build: "index-NEW999" }))
      .mockRejectedValueOnce(new TypeError("Offline"))
    vi.stubGlobal("fetch", fetchMock)
    createServiceWorkerMock({
      update: vi.fn(() => Promise.reject(new Error("update blocked"))),
    })

    const { CHECK_THROTTLE_MS, checkForUpdate, getAppUpdateSnapshot } =
      await import("./update-store")

    await checkForUpdate()
    expect(getAppUpdateSnapshot().available).toBe(true)
    expect(getAppUpdateSnapshot().status).toBe("available")

    vi.advanceTimersByTime(CHECK_THROTTLE_MS)
    await checkForUpdate()
    expect(getAppUpdateSnapshot().available).toBe(true)
    expect(getAppUpdateSnapshot().status).toBe("available")
    expect(reloadSpy).not.toHaveBeenCalled()
  })

  it("throttles checks to 5 minutes and shares one in-flight request", async () => {
    addEntryScript("/assets/index-AAA111.js")
    let resolveFetch: ((value: Response) => void) | undefined
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        })
    )
    vi.stubGlobal("fetch", fetchMock)

    const { CHECK_THROTTLE_MS, checkForUpdate, getAppUpdateSnapshot } =
      await import("./update-store")

    const firstPromise = checkForUpdate()
    const secondPromise = checkForUpdate()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getAppUpdateSnapshot().status).toBe("idle")

    resolveFetch?.(jsonResponse({ build: "index-AAA111" }))
    await Promise.all([firstPromise, secondPromise])
    expect(getAppUpdateSnapshot().status).toBe("idle")

    // Check within 5 minutes is throttled.
    vi.advanceTimersByTime(CHECK_THROTTLE_MS - 1000)
    await checkForUpdate()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // After 5 minutes, check runs again.
    vi.advanceTimersByTime(1000)
    fetchMock.mockResolvedValueOnce(jsonResponse({ build: "index-AAA111" }))
    await checkForUpdate()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("checks on mount, focus, and visibilitychange only while mounted and cleans up listeners", async () => {
    addEntryScript("/assets/index-AAA111.js")
    const fetchMock = vi.fn(() =>
      Promise.resolve(jsonResponse({ build: "index-AAA111" }))
    )
    vi.stubGlobal("fetch", fetchMock)

    const { CHECK_THROTTLE_MS, useAppUpdateChecks } = await import(
      "./update-store"
    )

    function ShellProbe() {
      useAppUpdateChecks()
      return null
    }

    const { unmount } = render(createElement(ShellProbe))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // No interval polling.
    await act(async () => {
      vi.advanceTimersByTime(CHECK_THROTTLE_MS * 2)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Focus triggers a check after throttle window.
    await act(async () => {
      window.dispatchEvent(new Event("focus"))
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    unmount()

    await act(async () => {
      vi.advanceTimersByTime(CHECK_THROTTLE_MS * 2)
      window.dispatchEvent(new Event("focus"))
      document.dispatchEvent(new Event("visibilitychange"))
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("applies update in order: SKIP_WAITING, controllerchange, then one reload; ignores standalone controllerchange", async () => {
    addEntryScript("/assets/index-AAA111.js")
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ build: "index-NEW999" })))
    )
    const callOrder: string[] = []
    const waiting = {
      postMessage: vi.fn((message: unknown) => {
        callOrder.push(`postMessage:${JSON.stringify(message)}`)
      }),
    }
    reloadSpy.mockImplementation(() => {
      callOrder.push("reload")
    })
    const { serviceWorker } = createServiceWorkerMock({ waiting })

    const { applyAppUpdate, checkForUpdate } = await import("./update-store")
    await checkForUpdate()

    // A controllerchange outside applyAppUpdate must never reload.
    serviceWorker.dispatch("controllerchange")
    expect(reloadSpy).not.toHaveBeenCalled()

    const applyPromise = applyAppUpdate()
    // Double tap is ignored while applying.
    void applyAppUpdate()

    await Promise.resolve()
    await Promise.resolve()
    expect(waiting.postMessage).toHaveBeenCalledTimes(1)
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" })
    expect(reloadSpy).not.toHaveBeenCalled()

    serviceWorker.dispatch("controllerchange")
    await applyPromise

    expect(callOrder).toEqual(['postMessage:{"type":"SKIP_WAITING"}', "reload"])
    expect(reloadSpy).toHaveBeenCalledTimes(1)
  })

  it("waits for an installing worker to finish, sends SKIP_WAITING, and falls back after 3 seconds", async () => {
    addEntryScript("/assets/index-AAA111.js")
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ build: "index-NEW999" })))
    )
    const installing = createInstallingWorker("installing")
    createServiceWorkerMock({ waiting: null, installing })

    const { APPLY_TIMEOUT_MS, applyAppUpdate, checkForUpdate } = await import(
      "./update-store"
    )
    await checkForUpdate()

    const applyPromise = applyAppUpdate()
    await Promise.resolve()
    await Promise.resolve()

    expect(installing.postMessage).not.toHaveBeenCalled()
    installing.setState("installed")
    expect(installing.postMessage).toHaveBeenCalledWith({
      type: "SKIP_WAITING",
    })
    expect(reloadSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(APPLY_TIMEOUT_MS - 1)
    expect(reloadSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    await applyPromise
    expect(reloadSpy).toHaveBeenCalledTimes(1)
  })

  it("reloads directly when no service worker is present", async () => {
    addEntryScript("/assets/index-AAA111.js")
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ build: "index-NEW999" })))
    )

    const { applyAppUpdate, checkForUpdate } = await import("./update-store")
    await checkForUpdate()
    await applyAppUpdate()
    await applyAppUpdate()

    expect(reloadSpy).toHaveBeenCalledTimes(1)
  })

  it("returns to available if the browser keeps the page alive after a cancelled reload", async () => {
    addEntryScript("/assets/index-AAA111.js")
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ build: "index-NEW999" })))
    )

    const {
      RELOAD_RECOVERY_MS,
      applyAppUpdate,
      checkForUpdate,
      getAppUpdateSnapshot,
    } = await import("./update-store")
    await checkForUpdate()
    await applyAppUpdate()
    expect(getAppUpdateSnapshot().status).toBe("applying")
    expect(reloadSpy).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(RELOAD_RECOVERY_MS)
    expect(getAppUpdateSnapshot().status).toBe("available")

    await applyAppUpdate()
    expect(reloadSpy).toHaveBeenCalledTimes(2)
  })

  it("reference-counts holds, blocks apply while held, and releases on unmount", async () => {
    addEntryScript("/assets/index-AAA111.js")
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ build: "index-NEW999" })))
    )

    const {
      applyAppUpdate,
      checkForUpdate,
      getAppUpdateSnapshot,
      useAppUpdateHold,
    } = await import("./update-store")
    await checkForUpdate()

    function HoldProbe({ active }: { active: boolean }) {
      useAppUpdateHold(active)
      return null
    }

    const first = render(createElement(HoldProbe, { active: true }))
    const second = render(createElement(HoldProbe, { active: true }))
    expect(getAppUpdateSnapshot().held).toBe(true)

    await applyAppUpdate()
    expect(reloadSpy).not.toHaveBeenCalled()

    first.unmount()
    expect(getAppUpdateSnapshot().held).toBe(true)

    second.unmount()
    expect(getAppUpdateSnapshot().held).toBe(false)

    await applyAppUpdate()
    expect(reloadSpy).toHaveBeenCalledTimes(1)
  })

  it("aborts reload and returns to available if a hold starts during the wait before controllerchange or timeout", async () => {
    addEntryScript("/assets/index-AAA111.js")
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ build: "index-NEW999" })))
    )
    const waiting = { postMessage: vi.fn() }
    const { serviceWorker } = createServiceWorkerMock({ waiting })

    const {
      APPLY_TIMEOUT_MS,
      applyAppUpdate,
      checkForUpdate,
      getAppUpdateSnapshot,
      useAppUpdateHold,
    } = await import("./update-store")
    await checkForUpdate()

    function HoldProbe({ active }: { active: boolean }) {
      useAppUpdateHold(active)
      return null
    }

    // Case 1: hold starts before controllerchange
    const firstApply = applyAppUpdate()
    await Promise.resolve()
    await Promise.resolve()
    const hold1 = render(createElement(HoldProbe, { active: true }))
    serviceWorker.dispatch("controllerchange")
    await firstApply
    expect(reloadSpy).not.toHaveBeenCalled()
    expect(getAppUpdateSnapshot().status).toBe("available")

    // Releasing the hold must never reload automatically
    hold1.unmount()
    expect(reloadSpy).not.toHaveBeenCalled()

    // Case 2: hold starts before 3-second timeout
    const secondApply = applyAppUpdate()
    await Promise.resolve()
    await Promise.resolve()
    const hold2 = render(createElement(HoldProbe, { active: true }))
    vi.advanceTimersByTime(APPLY_TIMEOUT_MS)
    await secondApply
    expect(reloadSpy).not.toHaveBeenCalled()
    expect(getAppUpdateSnapshot().status).toBe("available")

    // Releasing the hold must never reload automatically
    hold2.unmount()
    expect(reloadSpy).not.toHaveBeenCalled()

    // Tapping again after release reloads once
    const thirdApply = applyAppUpdate()
    await Promise.resolve()
    await Promise.resolve()
    serviceWorker.dispatch("controllerchange")
    await thirdApply
    expect(reloadSpy).toHaveBeenCalledTimes(1)
  })

  it("reloads immediately without waiting when registration has neither waiting nor installing worker", async () => {
    addEntryScript("/assets/index-AAA111.js")
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ build: "index-NEW999" })))
    )
    const { registration } = createServiceWorkerMock({
      waiting: null,
      installing: null,
    })

    const { applyAppUpdate, checkForUpdate } = await import("./update-store")
    await checkForUpdate()

    await applyAppUpdate()
    expect(reloadSpy).toHaveBeenCalledTimes(1)
    expect(registration.addEventListener).not.toHaveBeenCalled()
  })
})
