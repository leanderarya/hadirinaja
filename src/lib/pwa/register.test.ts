// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

function setReadyState(state: DocumentReadyState) {
  Object.defineProperty(document, "readyState", {
    value: state,
    configurable: true,
  })
}

function setServiceWorker(value: unknown) {
  Object.defineProperty(navigator, "serviceWorker", {
    value,
    configurable: true,
  })
}

describe("registerServiceWorker", () => {
  const originalReadyState = document.readyState
  const originalWindow = globalThis.window

  beforeEach(() => {
    vi.resetModules()
    setReadyState("complete")
  })

  afterEach(() => {
    setReadyState(originalReadyState)
    Object.defineProperty(globalThis, "window", {
      value: originalWindow,
      configurable: true,
    })
    vi.restoreAllMocks()
  })

  it("registers /sw.js with exact scope and updateViaCache options in production", async () => {
    const register = vi.fn(() => Promise.resolve({}))
    const addEventListener = vi.fn()
    setServiceWorker({ register, addEventListener })
    const reloadSpy = vi.fn()
    Object.defineProperty(window, "location", {
      value: { ...window.location, reload: reloadSpy },
      configurable: true,
    })

    const { registerServiceWorker } = await import("./register")
    registerServiceWorker({ isProd: true })

    expect(register).toHaveBeenCalledTimes(1)
    expect(register).toHaveBeenCalledWith("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    })
    expect(addEventListener).not.toHaveBeenCalled()
    expect(reloadSpy).not.toHaveBeenCalled()
  })

  it("does nothing outside production, without serviceWorker support, or without window", async () => {
    const register = vi.fn(() => Promise.resolve({}))
    setServiceWorker({ register })

    const { registerServiceWorker } = await import("./register")
    registerServiceWorker({ isProd: false })
    expect(register).not.toHaveBeenCalled()

    setServiceWorker(undefined)
    registerServiceWorker({ isProd: true })
    expect(register).not.toHaveBeenCalled()

    setServiceWorker({ register })
    Object.defineProperty(globalThis, "window", {
      value: undefined,
      configurable: true,
    })
    registerServiceWorker({ isProd: true })
    expect(register).not.toHaveBeenCalled()
  })

  it("waits for the window load event when the document is not yet complete", async () => {
    setReadyState("loading")
    const register = vi.fn(() => Promise.resolve({}))
    setServiceWorker({ register })

    const { registerServiceWorker } = await import("./register")
    registerServiceWorker({ isProd: true })
    expect(register).not.toHaveBeenCalled()

    window.dispatchEvent(new Event("load"))
    expect(register).toHaveBeenCalledTimes(1)
    expect(register).toHaveBeenCalledWith("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    })
  })

  it("registers only once across repeated calls", async () => {
    setReadyState("loading")
    const register = vi.fn(() => Promise.resolve({}))
    setServiceWorker({ register })

    const { registerServiceWorker } = await import("./register")
    registerServiceWorker({ isProd: true })
    registerServiceWorker({ isProd: true })

    window.dispatchEvent(new Event("load"))
    registerServiceWorker({ isProd: true })
    expect(register).toHaveBeenCalledTimes(1)
  })

  it("swallows rejected registration promises without throwing or reloading", async () => {
    const register = vi.fn(() => Promise.reject(new Error("SW blocked")))
    setServiceWorker({ register })
    const reloadSpy = vi.fn()
    Object.defineProperty(window, "location", {
      value: { ...window.location, reload: reloadSpy },
      configurable: true,
    })

    const { registerServiceWorker } = await import("./register")
    expect(() => registerServiceWorker({ isProd: true })).not.toThrow()
    await Promise.resolve()
    await Promise.resolve()
    expect(reloadSpy).not.toHaveBeenCalled()
  })
})
