import { useEffect, useSyncExternalStore } from "react"

export const CHECK_THROTTLE_MS = 5 * 60 * 1000
export const APPLY_TIMEOUT_MS = 3000
export const RELOAD_RECOVERY_MS = 1000

const VERSION_URL = "/version.json"
const ENTRY_SCRIPT_SELECTOR = 'script[type="module"][src^="/assets/"]'

export type AppUpdateStatus = "idle" | "available" | "applying"

export type AppUpdateSnapshot = {
  status: AppUpdateStatus
  available: boolean
  applying: boolean
  held: boolean
}

let runningBuild: string | null | undefined
let available = false
let applying = false
let holdCount = 0
let shellCount = 0
let lastCheckAt: number | null = null
let inFlightCheck: Promise<void> | null = null
let listenersAttached = false
let snapshotCache: AppUpdateSnapshot | null = null

const listeners = new Set<() => void>()

function extractBuildFromSrc(src: string): string | null {
  const clean = src.split(/[?#]/, 1)[0] ?? ""
  const slashIndex = clean.lastIndexOf("/")
  const fileName = slashIndex >= 0 ? clean.slice(slashIndex + 1) : clean
  if (!fileName) {
    return null
  }
  const dotIndex = fileName.lastIndexOf(".")
  const baseName = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName
  return baseName.trim().length > 0 ? baseName : null
}

function getRunningBuild(): string | null {
  if (runningBuild !== undefined) {
    return runningBuild
  }
  if (typeof document === "undefined") {
    return null
  }
  const script = document.querySelector<HTMLScriptElement>(
    ENTRY_SCRIPT_SELECTOR
  )
  const src = script?.getAttribute("src") ?? ""
  runningBuild = src.startsWith("/assets/") ? extractBuildFromSrc(src) : null
  return runningBuild
}

function computeStatus(): AppUpdateStatus {
  if (applying) {
    return "applying"
  }
  if (available) {
    return "available"
  }
  return "idle"
}

function buildSnapshot(): AppUpdateSnapshot {
  return {
    status: computeStatus(),
    available,
    applying,
    held: holdCount > 0,
  }
}

function emit(): void {
  snapshotCache = buildSnapshot()
  for (const listener of listeners) {
    listener()
  }
}

export function getAppUpdateSnapshot(): AppUpdateSnapshot {
  if (snapshotCache === null) {
    snapshotCache = buildSnapshot()
  }
  return snapshotCache
}

export function subscribeAppUpdate(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useAppUpdate(): AppUpdateSnapshot {
  return useSyncExternalStore(
    subscribeAppUpdate,
    getAppUpdateSnapshot,
    getAppUpdateSnapshot
  )
}

function parseVersionBuild(payload: unknown): string | null {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return null
  }
  const build = (payload as { build?: unknown }).build
  if (typeof build !== "string" || build.trim().length === 0) {
    return null
  }
  return build
}

function triggerServiceWorkerUpdate(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return
  }
  const sw = navigator.serviceWorker
  if (!sw || typeof sw.getRegistration !== "function") {
    return
  }
  try {
    void Promise.resolve(sw.getRegistration())
      .then((registration) => {
        if (registration && typeof registration.update === "function") {
          return registration.update()
        }
        return undefined
      })
      .catch(() => {
        // Ignore background SW refresh errors; the update remains available.
      })
  } catch {
    // Ignore synchronous errors in restricted browser contexts.
  }
}

export function checkForUpdate(): Promise<void> {
  const currentBuild = getRunningBuild()
  if (!currentBuild) {
    return Promise.resolve()
  }

  if (inFlightCheck) {
    return inFlightCheck
  }

  const now = Date.now()
  if (lastCheckAt !== null && now - lastCheckAt < CHECK_THROTTLE_MS) {
    return Promise.resolve()
  }

  lastCheckAt = now

  inFlightCheck = (async () => {
    try {
      const response = await fetch(VERSION_URL, { cache: "no-store" })
      if (!response.ok) {
        throw new Error(`Version check failed with status ${response.status}`)
      }
      const data: unknown = await response.json()
      const remoteBuild = parseVersionBuild(data)
      if (!remoteBuild) {
        throw new Error("Invalid version.json payload")
      }

      if (remoteBuild !== currentBuild) {
        available = true
        triggerServiceWorkerUpdate()
      } else {
        available = false
      }
    } catch {
      // Automatic check failures stay silent and never clear an available update.
    } finally {
      inFlightCheck = null
      emit()
    }
  })()

  return inFlightCheck
}

function handleVisibilityOrFocus(): void {
  if (
    typeof document !== "undefined" &&
    document.visibilityState === "hidden"
  ) {
    return
  }
  void checkForUpdate()
}

function attachShellListeners(): void {
  if (listenersAttached || typeof window === "undefined") {
    return
  }
  listenersAttached = true
  window.addEventListener("focus", handleVisibilityOrFocus)
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityOrFocus)
  }
}

function detachShellListeners(): void {
  if (!listenersAttached || typeof window === "undefined") {
    return
  }
  listenersAttached = false
  window.removeEventListener("focus", handleVisibilityOrFocus)
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", handleVisibilityOrFocus)
  }
}

export function useAppUpdateChecks(): void {
  useEffect(() => {
    shellCount += 1
    attachShellListeners()
    void checkForUpdate()

    return () => {
      shellCount = Math.max(0, shellCount - 1)
      if (shellCount === 0) {
        detachShellListeners()
      }
    }
  }, [])
}

export function useAppUpdateHold(active: boolean): void {
  useEffect(() => {
    if (!active) {
      return
    }
    holdCount += 1
    emit()
    return () => {
      holdCount = Math.max(0, holdCount - 1)
      emit()
    }
  }, [active])
}

function performReload(): void {
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined

  const clearRecovery = () => {
    if (recoveryTimer !== undefined) {
      clearTimeout(recoveryTimer)
      recoveryTimer = undefined
    }
  }

  // If the user cancels a beforeunload prompt, the page stays alive; return
  // to "available" so they can retry without being stuck on "Memperbarui…".
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", clearRecovery, { once: true })
  }
  recoveryTimer = setTimeout(() => {
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", clearRecovery)
    }
    recoveryTimer = undefined
    if (applying) {
      applying = false
      emit()
    }
  }, RELOAD_RECOVERY_MS)

  if (typeof window !== "undefined") {
    window.location.reload()
  }
}

export function applyAppUpdate(): Promise<void> {
  if (!available || applying || holdCount > 0) {
    return Promise.resolve()
  }

  applying = true
  emit()

  if (
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !navigator.serviceWorker ||
    typeof navigator.serviceWorker.getRegistration !== "function"
  ) {
    performReload()
    return Promise.resolve()
  }

  const sw = navigator.serviceWorker

  return new Promise<void>((resolve) => {
    let settled = false
    let skipSent = false
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    let activeRegistration: ServiceWorkerRegistration | null = null
    let watchedInstalling: ServiceWorker | null = null

    const onControllerChange = () => {
      finish()
    }

    const onStateChange = () => {
      if (!watchedInstalling) {
        return
      }
      if (watchedInstalling.state === "installed") {
        sendSkipWaiting(activeRegistration?.waiting ?? watchedInstalling)
        return
      }
      if (
        watchedInstalling.state === "redundant" &&
        !activeRegistration?.waiting
      ) {
        finish()
      }
    }

    const watchInstalling = (worker: ServiceWorker | null | undefined) => {
      if (!worker || worker === watchedInstalling) {
        return
      }
      if (
        watchedInstalling &&
        typeof watchedInstalling.removeEventListener === "function"
      ) {
        watchedInstalling.removeEventListener("statechange", onStateChange)
      }
      watchedInstalling = worker
      if (worker.state === "installed") {
        sendSkipWaiting(activeRegistration?.waiting ?? worker)
        return
      }
      if (typeof worker.addEventListener === "function") {
        worker.addEventListener("statechange", onStateChange)
      }
    }

    const sendSkipWaiting = (worker: ServiceWorker | null | undefined) => {
      if (skipSent || !worker || typeof worker.postMessage !== "function") {
        return
      }
      skipSent = true
      worker.postMessage({ type: "SKIP_WAITING" })
    }

    const cleanup = () => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId)
        timeoutId = undefined
      }
      if (typeof sw.removeEventListener === "function") {
        sw.removeEventListener("controllerchange", onControllerChange)
      }
      if (
        watchedInstalling &&
        typeof watchedInstalling.removeEventListener === "function"
      ) {
        watchedInstalling.removeEventListener("statechange", onStateChange)
      }
    }

    const finish = () => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      // Re-check holds right before reload so work started during the wait is never interrupted.
      if (holdCount > 0) {
        applying = false
        emit()
        resolve()
        return
      }
      performReload()
      resolve()
    }

    timeoutId = setTimeout(finish, APPLY_TIMEOUT_MS)

    if (typeof sw.addEventListener === "function") {
      sw.addEventListener("controllerchange", onControllerChange)
    }

    Promise.resolve(sw.getRegistration())
      .then((registration) => {
        if (settled) {
          return
        }
        if (!registration) {
          finish()
          return
        }
        activeRegistration = registration
        if (registration.waiting) {
          sendSkipWaiting(registration.waiting)
          return
        }
        if (registration.installing) {
          watchInstalling(registration.installing)
          return
        }
        // Navigation is network-first, so reload immediately when no worker is waiting or installing.
        finish()
      })
      .catch(() => {
        finish()
      })
  })
}
