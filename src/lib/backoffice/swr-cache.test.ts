import { describe, expect, it, vi } from "vitest"

import {
  getCached,
  hasCached,
  invalidate,
  invalidatePrefix,
  isError,
  revalidate,
  resetSwrCache,
} from "./swr-cache"

/** A deferred promise so a test can order resolve vs. a later read. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe("swr-cache revalidate", () => {
  it("dedupes concurrent reads of the same key into one request", async () => {
    resetSwrCache()
    const d = deferred<string>()
    const fetcher = vi.fn(() => d.promise)

    const first = revalidate("k", fetcher)
    const second = revalidate("k", fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)

    d.resolve("value")
    await expect(first).resolves.toBe("value")
    await expect(second).resolves.toBe("value")
    expect(getCached<string>("k")).toBe("value")
  })

  it("serves a fresh value without calling the fetcher", async () => {
    resetSwrCache()
    const fetcher = vi.fn(async () => "v1")
    await revalidate("k", fetcher, { staleTime: 60_000 })
    expect(fetcher).toHaveBeenCalledTimes(1)

    const served = await revalidate("k", fetcher, { staleTime: 60_000 })
    expect(served).toBe("v1")
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it("revalidates once the value is stale", async () => {
    resetSwrCache()
    const fetcher = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2")
    await revalidate("k", fetcher, { staleTime: 0 })
    const served = await revalidate("k", fetcher, { staleTime: 0 })
    expect(served).toBe("v2")
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it("force ignores freshness and refetches", async () => {
    resetSwrCache()
    const fetcher = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2")
    await revalidate("k", fetcher, { staleTime: 60_000 })
    const served = await revalidate("k", fetcher, { force: true })
    expect(served).toBe("v2")
  })

  it("invalidate drops the value so the next read refetches", async () => {
    resetSwrCache()
    const fetcher = vi.fn().mockResolvedValueOnce("v1").mockResolvedValueOnce("v2")
    await revalidate("k", fetcher)
    expect(hasCached("k")).toBe(true)
    invalidate("k")
    expect(hasCached("k")).toBe(false)
    await revalidate("k", fetcher)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it("invalidatePrefix only drops matching keys", async () => {
    resetSwrCache()
    await revalidate("rekap:a", async () => 1)
    await revalidate("rekap:b", async () => 2)
    await revalidate("other", async () => 3)
    invalidatePrefix("rekap:")
    expect(hasCached("rekap:a")).toBe(false)
    expect(hasCached("rekap:b")).toBe(false)
    expect(hasCached("other")).toBe(true)
  })

  it("a superseded request never overwrites the newer value", async () => {
    resetSwrCache()
    const older = deferred<string>()
    const newer = deferred<string>()

    const first = revalidate("k", () => older.promise, { force: true })
    // A second forced read supersedes the first and aborts its signal.
    const second = revalidate("k", () => newer.promise, { force: true })

    // The newer lands first, then the stale one resolves late.
    newer.resolve("new")
    await expect(second).resolves.toBe("new")
    older.resolve("old")
    await expect(first).resolves.toBe("old")

    // The cache keeps the newer value: the late result was discarded.
    expect(getCached<string>("k")).toBe("new")
  })

  it("aborts the previous in-flight request when superseded", async () => {
    resetSwrCache()
    const signals: AbortSignal[] = []
    const first = deferred<string>()
    revalidate(
      "k",
      (signal) => {
        signals.push(signal)
        return first.promise
      },
      { force: true }
    )
    const second = deferred<string>()
    revalidate(
      "k",
      (signal) => {
        signals.push(signal)
        return second.promise
      },
      { force: true }
    )
    expect(signals).toHaveLength(2)
    expect(signals[0].aborted).toBe(true)
    expect(signals[1].aborted).toBe(false)
    second.resolve("ok")
  })

  it("stores the error but keeps any previously cached data", async () => {
    resetSwrCache()
    await revalidate("k", async () => "good")
    const failing = vi.fn().mockRejectedValue(new Error("boom"))
    await expect(
      revalidate("k", failing, { force: true })
    ).rejects.toThrow("boom")
    // A background failure must not erase the last good value.
    expect(getCached<string>("k")).toBe("good")
  })

  it("treats AbortError as not-an-error for callers", () => {
    const abort = Object.assign(new Error("cancelled"), { name: "AbortError" })
    expect(isError(abort)).toBe(false)
    expect(isError(new Error("real"))).toBe(true)
    expect(isError(undefined)).toBe(false)
  })
})
