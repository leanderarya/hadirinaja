import { useSyncExternalStore } from "react"

export type InstallPromptState =
  | "installed"
  | "promptable"
  | "ios"
  | "unavailable"

export type InstallPromptOutcome = "accepted" | "dismissed" | "unavailable"

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>
}

type NavigatorWithStandalone = Navigator & { standalone?: boolean }

let deferredPrompt: BeforeInstallPromptEvent | null = null
let appInstalled = false
let listenersAttached = false

const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) {
    listener()
  }
}

function isStandalone(): boolean {
  if (typeof window === "undefined") {
    return false
  }
  const displayModeStandalone =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches
  const iosStandalone =
    typeof navigator !== "undefined" &&
    (navigator as NavigatorWithStandalone).standalone === true
  return displayModeStandalone || iosStandalone
}

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") {
    return false
  }
  const ua = navigator.userAgent || ""
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return true
  }
  const maxTouchPoints = navigator.maxTouchPoints ?? 0
  const platform = navigator.platform || ""
  // iPadOS Safari identifies as desktop Mac while exposing multi-touch.
  return (
    maxTouchPoints > 1 && (platform === "MacIntel" || /Macintosh/i.test(ua))
  )
}

function attachInstallListeners(): void {
  if (listenersAttached || typeof window === "undefined") {
    return
  }
  listenersAttached = true

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    emit()
  })

  window.addEventListener("appinstalled", () => {
    appInstalled = true
    deferredPrompt = null
    emit()
  })

  if (typeof window.matchMedia === "function") {
    const media = window.matchMedia("(display-mode: standalone)")
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", () => {
        emit()
      })
    }
  }
}

attachInstallListeners()

export function getInstallPromptState(): InstallPromptState {
  if (appInstalled || isStandalone()) {
    return "installed"
  }
  if (deferredPrompt) {
    return "promptable"
  }
  if (isIosDevice()) {
    return "ios"
  }
  return "unavailable"
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useInstallPromptState(): InstallPromptState {
  return useSyncExternalStore(
    subscribeInstallPrompt,
    getInstallPromptState,
    () => "unavailable"
  )
}

export async function promptAppInstall(): Promise<InstallPromptOutcome> {
  if (!deferredPrompt || appInstalled || isStandalone()) {
    return "unavailable"
  }

  const promptEvent = deferredPrompt
  // The browser event is one-shot; clear it before awaiting user choice.
  deferredPrompt = null
  emit()

  try {
    await promptEvent.prompt()
    const choice = promptEvent.userChoice
      ? await promptEvent.userChoice
      : undefined
    return choice?.outcome === "accepted" ? "accepted" : "dismissed"
  } catch {
    return "dismissed"
  }
}
