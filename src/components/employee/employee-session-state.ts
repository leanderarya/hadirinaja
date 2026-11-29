import type { AuthSession } from "@/lib/api"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"

export type EmployeeSessionStatus = "loading" | "ready" | "error"

export type EmployeeSessionState =
  | { status: "loading"; session: null; message: null }
  | { status: "ready"; session: AuthSession; message: null }
  | { status: "error"; session: null; message: string }

export type EmployeeSessionSnapshot = {
  state: EmployeeSessionState
}

const LOADING: EmployeeSessionState = {
  status: "loading",
  session: null,
  message: null,
}

/**
 * The mutable, framework-free part of the employee session cache. Like the
 * backoffice store it has no `@/lib/api` dependency so the test setup can
 * reset it without touching per-test module mocks; the revalidate logic
 * (and its redirects) lives in `employee-session-store.ts`.
 */
let snapshot: EmployeeSessionSnapshot = { state: LOADING }
const listeners = new Set<() => void>()

export type EmployeeSessionMeta = {
  sessionGeneration: number
  sessionLoadedAt: number
  activeTenantId: number | null
  sessionInflight: Promise<unknown> | null
}

export const meta: EmployeeSessionMeta = {
  sessionGeneration: 0,
  sessionLoadedAt: 0,
  activeTenantId: null,
  sessionInflight: null,
}

/**
 * Forget the cached session and every page value, and drop in-flight
 * handles. The test setup calls this before each test; logout, expiry and
 * tenant switch call it so a stale shell never leaks between accounts.
 */
export function resetEmployeeCache() {
  meta.sessionGeneration += 1
  meta.sessionLoadedAt = 0
  meta.activeTenantId = null
  meta.sessionInflight = null
  snapshot = { state: LOADING }
  resetSwrCache()
  for (const listener of listeners) listener()
}

export function getEmployeeSessionSnapshot(): EmployeeSessionSnapshot {
  return snapshot
}

export function subscribeToEmployeeSession(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function publishEmployeeSession(state: EmployeeSessionState) {
  snapshot = { state }
  for (const listener of listeners) listener()
}

export function resetEmployeeSessionToLoading() {
  publishEmployeeSession(LOADING)
}
