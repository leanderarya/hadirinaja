// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

function mockMatchMedia(standalone = false) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: standalone && query === "(display-mode: standalone)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

function setNavigatorProps({
  userAgent = "Mozilla/5.0 (Linux; Android 14) Chrome/130.0",
  platform = "Linux armv8l",
  maxTouchPoints = 5,
  standalone = false,
}: {
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
  standalone?: boolean
} = {}) {
  Object.defineProperty(navigator, "userAgent", {
    value: userAgent,
    configurable: true,
  })
  Object.defineProperty(navigator, "platform", {
    value: platform,
    configurable: true,
  })
  Object.defineProperty(navigator, "maxTouchPoints", {
    value: maxTouchPoints,
    configurable: true,
  })
  Object.defineProperty(navigator, "standalone", {
    value: standalone,
    configurable: true,
  })
}

function createInstallEvent(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true })
  const prompt = vi.fn(() => Promise.resolve())
  Object.assign(event, {
    prompt,
    userChoice: Promise.resolve({ outcome }),
  })
  return { event, prompt }
}

describe("install-prompt", () => {
  beforeEach(() => {
    vi.resetModules()
    mockMatchMedia(false)
    setNavigatorProps()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("reports unavailable by default without prompting automatically", async () => {
    const { getInstallPromptState, promptAppInstall } = await import(
      "./install-prompt"
    )
    expect(getInstallPromptState()).toBe("unavailable")
    expect(await promptAppInstall()).toBe("unavailable")
  })

  it("captures beforeinstallprompt, prevents default, and drops the event after one accepted prompt", async () => {
    const { getInstallPromptState, promptAppInstall } = await import(
      "./install-prompt"
    )
    const { event, prompt } = createInstallEvent("accepted")

    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(getInstallPromptState()).toBe("promptable")
    expect(prompt).not.toHaveBeenCalled()

    const outcome = await promptAppInstall()
    expect(outcome).toBe("accepted")
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(getInstallPromptState()).toBe("unavailable")
    expect(await promptAppInstall()).toBe("unavailable")
  })

  it("drops the captured prompt after dismissal", async () => {
    const { getInstallPromptState, promptAppInstall } = await import(
      "./install-prompt"
    )
    const { event, prompt } = createInstallEvent("dismissed")

    window.dispatchEvent(event)
    expect(getInstallPromptState()).toBe("promptable")

    const outcome = await promptAppInstall()
    expect(outcome).toBe("dismissed")
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(getInstallPromptState()).toBe("unavailable")
  })

  it("marks installed when appinstalled fires and clears any captured prompt", async () => {
    const { getInstallPromptState, promptAppInstall } = await import(
      "./install-prompt"
    )
    const { event } = createInstallEvent("accepted")

    window.dispatchEvent(event)
    expect(getInstallPromptState()).toBe("promptable")

    window.dispatchEvent(new Event("appinstalled"))
    expect(getInstallPromptState()).toBe("installed")
    expect(await promptAppInstall()).toBe("unavailable")
  })

  it("reports installed when running in standalone display mode or navigator.standalone", async () => {
    mockMatchMedia(true)
    let mod = await import("./install-prompt")
    expect(mod.getInstallPromptState()).toBe("installed")

    vi.resetModules()
    mockMatchMedia(false)
    setNavigatorProps({ standalone: true })
    mod = await import("./install-prompt")
    expect(mod.getInstallPromptState()).toBe("installed")
  })

  it("detects iPhone and iPadOS reporting as Mac with touch", async () => {
    setNavigatorProps({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
    })
    let mod = await import("./install-prompt")
    expect(mod.getInstallPromptState()).toBe("ios")

    vi.resetModules()
    setNavigatorProps({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      platform: "MacIntel",
      maxTouchPoints: 5,
    })
    mod = await import("./install-prompt")
    expect(mod.getInstallPromptState()).toBe("ios")

    vi.resetModules()
    setNavigatorProps({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      platform: "MacIntel",
      maxTouchPoints: 0,
    })
    mod = await import("./install-prompt")
    expect(mod.getInstallPromptState()).toBe("unavailable")
  })
})
