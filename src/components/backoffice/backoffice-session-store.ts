import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import {
  getAuthenticatedEntryPath,
  getAuthRecoveryPath,
} from "@/lib/auth-navigation"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"
import {
  clearBackofficeSessionStore,
  getSessionSnapshot,
  isManagerMembership,
  meta,
  publish,
  resetToLoading,
  type SessionStoreSnapshot,
  toShellSession,
} from "./backoffice-session-state"

export type {
  BackofficeSession,
  BackofficeSessionStatus,
  SessionStoreSnapshot,
} from "./backoffice-session-state"
export {
  clearBackofficeSessionStore,
  getSessionSnapshot,
  isManagerMembership,
  subscribeToSession,
} from "./backoffice-session-state"

/** How long a loaded session is trusted before `/auth/me` revalidates. */
export const SESSION_REVALIDATE_MS = 60_000
/** Same window for the "Perlu ditindak" badge count. */
export const PENDING_REVALIDATE_MS = 60_000

function redirect(path: string) {
  if (typeof window !== "undefined") window.location.assign(path)
}

function messageFor(caught: unknown) {
  return caught instanceof ApiError
    ? caught.message
    : "Sesi belum dapat dimuat. Periksa koneksi, lalu coba lagi."
}

/**
 * Read `/auth/me`, apply the redirect gates, and cache the result. A cached
 * session within `SESSION_REVALIDATE_MS` is returned without a request; an
 * in-flight read is shared. A transient background failure keeps a cached
 * shell; only a cold failure surfaces the error state.
 */
export function updateActiveOrganizationName(name: string) {
  const current = getSessionSnapshot().state
  if (current.status !== "ready") return

  const tenantId = current.session.auth.active_membership?.tenant.id
  if (!tenantId) return

  const auth = {
    ...current.session.auth,
    memberships: current.session.auth.memberships.map((membership) =>
      membership.tenant.id === tenantId
        ? { ...membership, tenant: { ...membership.tenant, name } }
        : membership
    ),
    active_membership: current.session.auth.active_membership
      ? {
          ...current.session.auth.active_membership,
          tenant: { ...current.session.auth.active_membership.tenant, name },
        }
      : null,
  }
  meta.sessionLoadedAt = Date.now()
  publish({
    state: {
      ...current,
      session: { ...current.session, tenantName: name, auth },
    },
  })
}

export function revalidateBackofficeSession(
  options: { force?: boolean } = {}
): Promise<SessionStoreSnapshot> {
  const now = Date.now()
  if (
    !options.force &&
    getSessionSnapshot().state.status === "ready" &&
    now - meta.sessionLoadedAt < SESSION_REVALIDATE_MS
  ) {
    void revalidatePendingDecisionCount()
    return Promise.resolve(getSessionSnapshot())
  }
  if (meta.sessionInflight && !options.force) {
    return meta.sessionInflight as Promise<SessionStoreSnapshot>
  }

  const generation = ++meta.sessionGeneration
  const request = apiRequest<AuthSession>("/auth/me")
    .then((session) => {
      if (generation !== meta.sessionGeneration) return getSessionSnapshot()
      const membership = session.active_membership
      if (!membership) {
        resetToLoading()
        redirect("/select-tenant")
        return getSessionSnapshot()
      }
      if (!isManagerMembership(membership)) {
        resetToLoading()
        redirect(getAuthenticatedEntryPath(membership))
        return getSessionSnapshot()
      }
      // A different tenant means the previous page caches no longer apply.
      if (
        meta.activeTenantId !== null &&
        meta.activeTenantId !== membership.tenant.id
      ) {
        resetSwrCache()
        meta.pendingLoadedAt = 0
      }
      meta.activeTenantId = membership.tenant.id
      meta.sessionLoadedAt = Date.now()
      publish({
        state: {
          status: "ready",
          session: toShellSession(session),
          message: null,
        },
      })
      void revalidatePendingDecisionCount()
      return getSessionSnapshot()
    })
    .catch((caught: unknown) => {
      if (generation !== meta.sessionGeneration) return getSessionSnapshot()
      const recovery = getAuthRecoveryPath(caught)
      if (recovery) {
        clearBackofficeSessionStore()
        redirect(recovery)
        return getSessionSnapshot()
      }
      // Keep a cached shell through a transient background failure.
      if (getSessionSnapshot().state.status !== "ready") {
        publish({
          state: {
            status: "error",
            session: null,
            message: messageFor(caught),
          },
        })
      }
      return getSessionSnapshot()
    })
    .finally(() => {
      if (generation === meta.sessionGeneration) meta.sessionInflight = null
    })

  meta.sessionInflight = request
  return request
}

/**
 * Read the "Perlu ditindak" badge count. Fresh within `PENDING_REVALIDATE_MS`;
 * a decision can force it. A failed read hides the badge, never fails the
 * shell.
 */
export function revalidatePendingDecisionCount(
  options: { force?: boolean } = {}
): Promise<void> {
  const now = Date.now()
  if (
    !options.force &&
    meta.pendingLoadedAt &&
    now - meta.pendingLoadedAt < PENDING_REVALIDATE_MS
  ) {
    return Promise.resolve()
  }
  if (meta.pendingInflight && !options.force) {
    return meta.pendingInflight as Promise<void>
  }

  const generation = ++meta.pendingGeneration
  const request = apiRequest<{ pending_count: number }>("/management/approvals")
    .then((queue) => {
      if (generation !== meta.pendingGeneration) return
      meta.pendingLoadedAt = Date.now()
      publish({ pendingDecisionCount: queue.pending_count })
    })
    .catch(() => {
      if (generation !== meta.pendingGeneration) return
      meta.pendingLoadedAt = Date.now()
      publish({ pendingDecisionCount: undefined })
    })
    .finally(() => {
      if (generation === meta.pendingGeneration) meta.pendingInflight = null
    })

  meta.pendingInflight = request
  return request
}
