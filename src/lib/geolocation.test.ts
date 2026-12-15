// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sampledPosition } from "./geolocation"

describe("sampledPosition", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, "geolocation")
    vi.restoreAllMocks()
  })

  it("stops early when accuracy reaches targetAccuracy and calls clearWatch", async () => {
    let successCb: PositionCallback | undefined
    const clearWatch = vi.fn()
    const watchPosition = vi.fn((success: PositionCallback) => {
      successCb = success
      return 42
    })
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    const onSample = vi.fn()
    const promise = sampledPosition({
      durationMs: 15000,
      targetAccuracy: 50,
      onSample,
    })

    successCb?.({
      coords: { latitude: -6.2, longitude: 106.8, accuracy: 80 },
    } as GeolocationPosition)
    expect(clearWatch).not.toHaveBeenCalled()
    expect(onSample).toHaveBeenCalledWith({
      latitude: -6.2,
      longitude: 106.8,
      accuracy_meters: 80,
    })

    successCb?.({
      coords: { latitude: -6.2001, longitude: 106.8001, accuracy: 50 },
    } as GeolocationPosition)

    const result = await promise
    expect(result).toEqual({
      status: "provided",
      latitude: -6.2001,
      longitude: 106.8001,
      accuracy_meters: 50,
    })
    expect(clearWatch).toHaveBeenCalledTimes(1)
    expect(clearWatch).toHaveBeenCalledWith(42)
  })

  it("selects the tightest accuracy sample across the sampling window", async () => {
    let successCb: PositionCallback | undefined
    const clearWatch = vi.fn()
    const watchPosition = vi.fn((success: PositionCallback) => {
      successCb = success
      return 7
    })
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    const promise = sampledPosition({ durationMs: 15000, targetAccuracy: 20 })

    successCb?.({
      coords: { latitude: -6.2, longitude: 106.8, accuracy: 85 },
    } as GeolocationPosition)
    successCb?.({
      coords: { latitude: -6.2002, longitude: 106.8002, accuracy: 39 },
    } as GeolocationPosition)
    successCb?.({
      coords: { latitude: -6.2003, longitude: 106.8003, accuracy: 62 },
    } as GeolocationPosition)

    await vi.advanceTimersByTimeAsync(15000)

    expect(await promise).toEqual({
      status: "provided",
      latitude: -6.2002,
      longitude: 106.8002,
      accuracy_meters: 39,
    })
    expect(clearWatch).toHaveBeenCalledWith(7)
  })

  it("returns unavailable when the window expires with no fix and clears watch", async () => {
    let errorCb: PositionErrorCallback | undefined
    const clearWatch = vi.fn()
    const watchPosition = vi.fn(
      (_success: PositionCallback, error?: PositionErrorCallback) => {
        errorCb = error
        return 9
      }
    )
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    const promise = sampledPosition({ durationMs: 15000, targetAccuracy: 50 })
    errorCb?.({
      code: 2,
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
      message: "unavailable",
    } as GeolocationPositionError)

    await vi.advanceTimersByTimeAsync(15000)

    expect(await promise).toEqual({ status: "unavailable" })
    expect(clearWatch).toHaveBeenCalledWith(9)
  })

  it("returns permission_denied immediately and clears watch", async () => {
    let errorCb: PositionErrorCallback | undefined
    const clearWatch = vi.fn()
    const watchPosition = vi.fn(
      (_success: PositionCallback, error?: PositionErrorCallback) => {
        errorCb = error
        return 11
      }
    )
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    const promise = sampledPosition()
    errorCb?.({
      code: 1,
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
      message: "denied",
    } as GeolocationPositionError)

    expect(await promise).toEqual({ status: "permission_denied" })
    expect(clearWatch).toHaveBeenCalledWith(11)
  })

  it("clears watch when aborted and when watchPosition settles synchronously", async () => {
    const clearWatch = vi.fn()
    const watchPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: { latitude: 0, longitude: 0, accuracy: 12 },
      } as GeolocationPosition)
      return 99
    })
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    expect(await sampledPosition({ targetAccuracy: 50 })).toEqual({
      status: "provided",
      latitude: 0,
      longitude: 0,
      accuracy_meters: 12,
    })
    expect(clearWatch).toHaveBeenCalledWith(99)

    clearWatch.mockClear()
    watchPosition.mockImplementation(() => 100)
    const controller = new AbortController()
    const abortedPromise = sampledPosition({ signal: controller.signal })
    controller.abort()
    expect(await abortedPromise).toEqual({ status: "unavailable" })
    expect(clearWatch).toHaveBeenCalledWith(100)
  })
})
