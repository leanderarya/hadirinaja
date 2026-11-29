import { useSyncExternalStore } from "react"
import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"
import {
  type EmployeeSessionMeta,
  type EmployeeSessionSnapshot,
  getEmployeeSessionSnapshot,
  meta,
  publishEmployeeSession,
  resetEmployeeSessionToLoading,
  subscribeToEmployeeSession,
} from "./employee-session-state"

export type {
  EmployeeSessionSnapshot,
  EmployeeSessionState,
} from "./employee-session-state"
export {
  getEmployeeSessionSnapshot,
  resetEmployeeCache,
  subscribeToEmployeeSession,
} from "./employee-session-state"

/** How long a loaded session is trusted before `/auth/me` revalidates. */
export const EMPLOYEE_SESSION_REVALIDATE_MS = 60_000

function redirect(path: string) {
  if (typeof window !== "undefined") window.location.assign(path)
}

function messageFor(caught: unknown) {
  return caught instanceof ApiError
    ? caught.message
    : "Sesi belum dapat dimuat. Periksa koneksi, lalu coba lagi."
}

function clearEmployeeSessionCache(metaState: EmployeeSessionMeta) {
  metaState.sessionGeneration += 1
  metaState.sessionLoadedAt = 0
  metaState.activeTenantId = null
  metaState.sessionInflight = null
  resetSwrCache()
}

/**
 * Read `/auth/me` once for the whole employee shell and cache the result.
 * A cached session within `EMPLOYEE_SESSION_REVALIDATE_MS` is returned
 * without a request; an in-flight read is shared. Redirect gates:
 * no active membership → `/select-tenant`, expired → `/login?expired=1`.
 * A transient background failure keeps a cached shell; only a cold failure
 * surfaces the error state.
 */
export function revalidateEmployeeSession(
  options: { force?: boolean } = {}
): Promise<EmployeeSessionSnapshot> {
  const now = Date.now()
  const snapshot = getEmployeeSessionSnapshot()
  if (
    !options.force &&
    snapshot.state.status === "ready" &&
    now - meta.sessionLoadedAt < EMPLOYEE_SESSION_REVALIDATE_MS
  ) {
    return Promise.resolve(snapshot)
  }
  if (meta.sessionInflight && !options.force) {
    return meta.sessionInflight as Promise<EmployeeSessionSnapshot>
  }

  const generation = ++meta.sessionGeneration
  const request: Promise<EmployeeSessionSnapshot> = apiRequest<AuthSession>(
    "/auth/me"
  )
    .then((session) => {
      if (generation !== meta.sessionGeneration)
        return getEmployeeSessionSnapshot()
      if (!session.active_membership) {
        resetEmployeeSessionToLoading()
        clearEmployeeSessionCache(meta)
        redirect("/select-tenant")
        return getEmployeeSessionSnapshot()
      }
      // A different tenant means the previous page caches no longer apply.
      const tenantId = session.active_membership.tenant?.id ?? null
      if (meta.activeTenantId !== null && meta.activeTenantId !== tenantId) {
        resetSwrCache()
      }
      meta.activeTenantId = tenantId
      meta.sessionLoadedAt = Date.now()
      publishEmployeeSession({ status: "ready", session, message: null })
      return getEmployeeSessionSnapshot()
    })
    .catch((caught: unknown) => {
      if (generation !== meta.sessionGeneration)
        return getEmployeeSessionSnapshot()
      const recovery = getAuthRecoveryPath(caught)
      if (recovery) {
        clearEmployeeSessionCache(meta)
        publishEmployeeSession({
          status: "error",
          session: null,
          message: messageFor(caught),
        })
        redirect(recovery)
        return getEmployeeSessionSnapshot()
      }
      // Keep a cached shell through a transient background failure.
      if (getEmployeeSessionSnapshot().state.status !== "ready") {
        publishEmployeeSession({
          status: "error",
          session: null,
          message: messageFor(caught),
        })
      }
      return getEmployeeSessionSnapshot()
    })
    .finally(() => {
      if (generation === meta.sessionGeneration) meta.sessionInflight = null
    })

  meta.sessionInflight = request
  return request
}

/** Subscribe a component to the shared employee session snapshot. */
export function useEmployeeSession(): EmployeeSessionSnapshot {
  return useSyncExternalStore(
    subscribeToEmployeeSession,
    getEmployeeSessionSnapshot,
    getEmployeeSessionSnapshot
  )
}
