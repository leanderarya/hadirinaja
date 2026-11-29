import type { BackofficeShellSession } from "@/components/backoffice/backoffice-shell"
import type { AuthSession } from "@/lib/api"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"

export type BackofficeSessionStatus = "loading" | "ready" | "error"

export type BackofficeSession = BackofficeShellSession & {
  /** The raw `/auth/me` payload, for pages that need more than the shell. */
  auth: AuthSession
}

export type SessionStoreState =
  | { status: "loading"; session: null; message: null }
  | { status: "ready"; session: BackofficeSession; message: null }
  | { status: "error"; session: null; message: string }

export type SessionStoreSnapshot = {
  state: SessionStoreState
  pendingDecisionCount: number | undefined
}

const LOADING: SessionStoreState = {
  status: "loading",
  session: null,
  message: null,
}

/**
 * The mutable, framework-free part of the backoffice session cache. It has no
 * `@/lib/api` dependency, so it can be reset from a test setup file without
 * interfering with per-test module mocks. The revalidate logic lives in
 * `backoffice-session-store.ts`.
 */
let snapshot: SessionStoreSnapshot = {
  state: LOADING,
  pendingDecisionCount: undefined,
}
const listeners = new Set<() => void>()

export type SessionCacheMeta = {
  sessionGeneration: number
  sessionLoadedAt: number
  pendingGeneration: number
  pendingLoadedAt: number
  activeTenantId: number | null
  /** In-flight handles live here so a reset can drop them without the store. */
  sessionInflight: Promise<unknown> | null
  pendingInflight: Promise<unknown> | null
}

export const meta: SessionCacheMeta = {
  sessionGeneration: 0,
  sessionLoadedAt: 0,
  pendingGeneration: 0,
  pendingLoadedAt: 0,
  activeTenantId: null,
  sessionInflight: null,
  pendingInflight: null,
}

/**
 * Forget every cached session, badge and page value, and drop in-flight
 * handles. The test setup calls this before each test; logout/expiry call it
 * so a stale shell never leaks between accounts.
 */
export function resetBackofficeCache() {
  meta.sessionGeneration += 1
  meta.pendingGeneration += 1
  meta.sessionLoadedAt = 0
  meta.pendingLoadedAt = 0
  meta.activeTenantId = null
  meta.sessionInflight = null
  meta.pendingInflight = null
  snapshot = { state: LOADING, pendingDecisionCount: undefined }
  resetSwrCache()
  for (const listener of listeners) listener()
}

export function getSessionSnapshot(): SessionStoreSnapshot {
  return snapshot
}

export function subscribeToSession(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function publish(next: Partial<SessionStoreSnapshot>) {
  snapshot = { ...snapshot, ...next }
  for (const listener of listeners) listener()
}

/** Matches `getManagementNavigation`'s manager gate: owner or supervisor. */
export function isManagerMembership(
  membership: AuthSession["active_membership"]
): boolean {
  return Boolean(
    membership &&
      (membership.roles.includes("owner") ||
        membership.roles.includes("supervisor"))
  )
}

export function toShellSession(session: AuthSession): BackofficeSession {
  const membership = session.active_membership
  return {
    tenantName: membership?.tenant.name ?? "Organisasi",
    userName: session.user.name,
    roles: membership?.roles ?? [],
    kioskEnabled: session.features.kiosk_enabled,
    auth: session,
  }
}

export function resetToLoading() {
  publish({ state: LOADING })
}

/**
 * Drop the cached session, the badge and every page cache. Called on logout,
 * expiry and tenant switch so a stale shell never leaks between accounts.
 */
export function clearBackofficeSessionStore() {
  resetBackofficeCache()
}
