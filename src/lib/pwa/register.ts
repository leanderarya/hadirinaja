export interface RegisterServiceWorkerOptions {
  isProd?: boolean
}

let registrationStarted = false

export function registerServiceWorker(
  options: RegisterServiceWorkerOptions = {}
): void {
  const isProd = options.isProd ?? import.meta.env.PROD
  if (!isProd || registrationStarted) {
    return
  }
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return
  }
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker) {
    return
  }

  registrationStarted = true

  const register = () => {
    try {
      void Promise.resolve(
        navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        })
      ).catch(() => {
        // Keep registration failures silent so app boot is never blocked.
      })
    } catch {
      // Ignore synchronous errors from restricted browser contexts.
    }
  }

  if (typeof document !== "undefined" && document.readyState === "complete") {
    register()
    return
  }

  window.addEventListener("load", register, { once: true })
}
