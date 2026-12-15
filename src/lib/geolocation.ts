import type { Coordinates } from "./geofence"

export type SampledCoordinates = Coordinates & { accuracy_meters: number }

export type SampledPositionResult =
  | ({ status: "provided" } & SampledCoordinates)
  | { status: "unavailable" | "permission_denied" }

export type SampledPositionOptions = {
  durationMs?: number
  targetAccuracy?: number
  onSample?: (sample: SampledCoordinates) => void
  signal?: AbortSignal
}

/**
 * Browser geolocation as a promise. Resolves null when the API is missing or
 * the user denies/fails the request, so callers can show one message.
 */
export function currentPosition(): Promise<SampledCoordinates | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation)
    return Promise.resolve(null)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_meters: position.coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    )
  })
}

/**
 * Collect GPS samples with watchPosition for up to `durationMs`, stopping early
 * when accuracy meets `targetAccuracy` and returning the tightest sample seen.
 * Always clears the active watch on settlement or abort.
 */
export function sampledPosition(
  options: SampledPositionOptions = {}
): Promise<SampledPositionResult> {
  const durationMs = options.durationMs ?? 15000
  const targetAccuracy = options.targetAccuracy ?? 50
  const { onSample, signal } = options

  if (signal?.aborted) {
    return Promise.resolve({ status: "unavailable" })
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve({ status: "unavailable" })
  }

  const geo = navigator.geolocation
  if (typeof geo.watchPosition !== "function") {
    if (typeof geo.getCurrentPosition !== "function") {
      return Promise.resolve({ status: "unavailable" })
    }
    return new Promise((resolve) => {
      geo.getCurrentPosition(
        (position) =>
          resolve({
            status: "provided",
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy_meters: position.coords.accuracy,
          }),
        (failure) =>
          resolve({
            status:
              failure.code === (failure.PERMISSION_DENIED ?? 1)
                ? "permission_denied"
                : "unavailable",
          }),
        { enableHighAccuracy: true, maximumAge: 0, timeout: durationMs }
      )
    })
  }

  return new Promise((resolve) => {
    let best: SampledCoordinates | null = null
    let settled = false
    let watchId: number | undefined
    let timerId: ReturnType<typeof setTimeout> | undefined

    const handleAbort = () => {
      finish(best ? { status: "provided", ...best } : { status: "unavailable" })
    }

    const finish = (result: SampledPositionResult) => {
      if (settled) return
      settled = true
      if (timerId !== undefined) clearTimeout(timerId)
      if (watchId !== undefined && typeof geo.clearWatch === "function") {
        geo.clearWatch(watchId)
      }
      signal?.removeEventListener("abort", handleAbort)
      resolve(result)
    }

    signal?.addEventListener("abort", handleAbort, { once: true })

    timerId = setTimeout(() => {
      finish(best ? { status: "provided", ...best } : { status: "unavailable" })
    }, durationMs)

    watchId = geo.watchPosition(
      (position) => {
        if (settled) return
        const { latitude, longitude, accuracy } = position.coords
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          !Number.isFinite(accuracy) ||
          accuracy <= 0
        ) {
          return
        }
        const sample: SampledCoordinates = {
          latitude,
          longitude,
          accuracy_meters: accuracy,
        }
        if (!best || sample.accuracy_meters < best.accuracy_meters) {
          best = sample
          onSample?.(sample)
        }
        if (best.accuracy_meters <= targetAccuracy) {
          finish({ status: "provided", ...best })
        }
      },
      (failure) => {
        if (settled) return
        if (failure.code === (failure.PERMISSION_DENIED ?? 1)) {
          finish(
            best
              ? { status: "provided", ...best }
              : { status: "permission_denied" }
          )
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: durationMs }
    )

    // Clear immediately when watchPosition settles synchronously before returning watchId.
    if (
      settled &&
      watchId !== undefined &&
      typeof geo.clearWatch === "function"
    ) {
      geo.clearWatch(watchId)
    }
  })
}
