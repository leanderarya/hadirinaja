import { useCallback, useEffect, useRef, useSyncExternalStore } from "react"

/**
 * A tiny stale-while-revalidate cache shared by every backoffice page. No new
 * dependency: one module-level map of `key → { data, fetchedAt, error }`, one
 * in-flight request per key, and a listener set so the React hook re-renders
 * when a background refresh lands.
 *
 * Rules this enforces for its callers:
 * - a mount with cached data renders it immediately and revalidates in the
 *   background; a skeleton is only for a true first load;
 * - concurrent reads of the same key share one request (dedupe);
 * - a late response never overwrites newer state (generation guard, so an
 *   aborted or superseded read cannot clobber a fresher write).
 */

export type SwrFetcher<T> = (signal: AbortSignal) => Promise<T>

export type SwrOptions = {
  /** Skip the request when the cached value is younger than this. Default 30 s. */
  staleTime?: number
  /** Ignore freshness and start a request now. */
  force?: boolean
  enabled?: boolean
}

export type SwrSnapshot<T> = {
  data: T | undefined
  error: unknown
  fetchedAt: number
}

type SwrRecord<T = unknown> = {
  data: T | undefined
  fetchedAt: number
  error: unknown
  snapshot: SwrSnapshot<T>
  inflight: Promise<T> | null
  controller: AbortController | null
  generation: number
  listeners: Set<() => void>
}

const DEFAULT_STALE_MS = 30_000

const records = new Map<string, SwrRecord>()

const EMPTY: SwrSnapshot<never> = {
  data: undefined,
  error: undefined,
  fetchedAt: 0,
}

function recordFor<T>(key: string): SwrRecord<T> {
  let record = records.get(key) as SwrRecord<T> | undefined
  if (!record) {
    record = {
      data: undefined,
      fetchedAt: 0,
      error: undefined,
      snapshot: EMPTY as SwrSnapshot<T>,
      inflight: null,
      controller: null,
      generation: 0,
      listeners: new Set(),
    }
    records.set(key, record)
  }
  return record
}

function emit<T>(record: SwrRecord<T>) {
  record.snapshot = {
    data: record.data,
    error: record.error,
    fetchedAt: record.fetchedAt,
  }
  for (const listener of record.listeners) listener()
}

/** The cached value for a key, if any. Safe to call during render. */
export function getCached<T>(key: string): T | undefined {
  return records.get(key)?.data as T | undefined
}

/** The whole cached snapshot for a key, for seeding an initial state. */
export function getCachedSnapshot<T>(key: string): SwrSnapshot<T> {
  return (
    (records.get(key)?.snapshot as SwrSnapshot<T>) ?? (EMPTY as SwrSnapshot<T>)
  )
}

export function hasCached(key: string): boolean {
  const record = records.get(key)
  return Boolean(record && record.data !== undefined)
}

function subscribeKey(key: string, listener: () => void): () => void {
  const record = recordFor(key)
  record.listeners.add(listener)
  return () => {
    record.listeners.delete(listener)
  }
}

/**
 * Read a key through the cache: serve fresh data without a request, dedupe an
 * in-flight request, otherwise fetch and store. Rejections are stored on the
 * record and re-thrown so the caller can react.
 */
export function revalidate<T>(
  key: string,
  fetcher: SwrFetcher<T>,
  options: SwrOptions = {}
): Promise<T> {
  const record = recordFor<T>(key)
  const staleTime = options.staleTime ?? DEFAULT_STALE_MS
  const now = Date.now()

  if (
    !options.force &&
    record.data !== undefined &&
    now - record.fetchedAt < staleTime
  ) {
    return Promise.resolve(record.data)
  }
  // Dedupe: a second read of the same key while one is in flight joins it.
  if (record.inflight && !options.force) return record.inflight

  // Supersede any older request: bumping the generation makes its result a
  // no-op even if the network race resolves later, and we abort it so the
  // transport can release the connection.
  record.controller?.abort()
  const generation = ++record.generation
  const controller = new AbortController()
  record.controller = controller
  const request = fetcher(controller.signal)
    .then((data) => {
      if (generation === record.generation) {
        record.data = data
        record.fetchedAt = Date.now()
        record.error = undefined
        emit(record)
      }
      return data
    })
    .catch((error: unknown) => {
      if (generation === record.generation) {
        record.error = error
        emit(record)
      }
      throw error
    })
    .finally(() => {
      if (generation === record.generation) {
        record.inflight = null
        record.controller = null
      }
    })

  record.inflight = request
  return request
}

/** Drop the cached value (and any error) for one or more exact keys. */
export function invalidate(keys: string | readonly string[]) {
  const list = typeof keys === "string" ? [keys] : keys
  for (const key of list) {
    const record = records.get(key)
    if (!record) continue
    record.controller?.abort()
    record.data = undefined
    record.fetchedAt = 0
    record.error = undefined
    record.generation += 1
    record.inflight = null
    record.controller = null
    emit(record)
  }
}

/** Drop every cached key that starts with `prefix`. */
export function invalidatePrefix(prefix: string) {
  for (const key of records.keys()) {
    if (key.startsWith(prefix)) invalidate(key)
  }
}

/** Remove every cached entry. Used by tests and by logout/tenant switch. */
export function resetSwrCache() {
  for (const record of records.values()) {
    record.controller?.abort()
    record.data = undefined
    record.fetchedAt = 0
    record.error = undefined
    record.generation += 1
    record.inflight = null
    record.controller = null
    emit(record)
  }
  records.clear()
}

export type UseSwrResult<T> = {
  data: T | undefined
  error: unknown
  /** True only before the first value arrives and no error is stored. */
  isLoading: boolean
  /** Re-read now, ignoring freshness. */
  refresh: () => Promise<T | undefined>
}

/**
 * True when an error is a real failure to surface. A cancelled/aborted request
 * (superseded by a newer read) is not an error.
 */
export function isError(error: unknown): boolean {
  if (!error) return false
  return !(error instanceof Error && error.name === "AbortError")
}

/** True for an ApiError with status 403, without importing `@/lib/api`. */
export function isForbidden(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { status?: unknown }).status === 403
  )
}

/**
 * Subscribe a component to a key. With cached data it renders that value
 * immediately and refreshes in the background; with nothing cached it fetches
 * once and `isLoading` is true until the value lands.
 */
export function useSwr<T>(
  key: string | null,
  fetcher: SwrFetcher<T>,
  options: SwrOptions = {}
): UseSwrResult<T> {
  const enabled = (options.enabled ?? true) && key !== null
  const staleTime = options.staleTime ?? DEFAULT_STALE_MS
  // Keep the latest fetcher without making it an effect dependency, so an
  // inline arrow cannot re-trigger the fetch on every render.
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const subscribe = useCallback(
    (listener: () => void) =>
      enabled && key ? subscribeKey(key, listener) : () => undefined,
    [enabled, key]
  )
  const getSnapshot = useCallback(
    () => (key ? getCachedSnapshot<T>(key) : (EMPTY as SwrSnapshot<T>)),
    [key]
  )
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  useEffect(() => {
    if (!enabled || !key) return
    const record = records.get(key)
    const fresh =
      record?.data !== undefined && Date.now() - record.fetchedAt < staleTime
    if (fresh && !options.force) return
    // Fire and forget: the record's listeners re-render us when it lands.
    revalidate(key, (signal) => fetcherRef.current(signal), {
      staleTime,
      force: options.force,
    }).catch(() => undefined)
  }, [enabled, key, staleTime, options.force])

  const refresh = useCallback(() => {
    if (!enabled || !key) return Promise.resolve<T | undefined>(undefined)
    return revalidate(key, (signal) => fetcherRef.current(signal), {
      force: true,
    }).catch(() => undefined)
  }, [enabled, key])

  return {
    data: key ? snapshot.data : undefined,
    error: key ? snapshot.error : undefined,
    isLoading:
      enabled && snapshot.data === undefined && snapshot.error === undefined,
    refresh,
  }
}
