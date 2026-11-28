import { useCallback, useEffect, useRef, useState } from "react"

import type { BackofficeShellSession } from "@/components/backoffice/backoffice-shell"
import { useLogout } from "@/components/management-sidebar"
import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import {
  getAuthenticatedEntryPath,
  getAuthRecoveryPath,
} from "@/lib/auth-navigation"

export type BackofficeSessionStatus = "loading" | "ready" | "error"

export type BackofficeSession = BackofficeShellSession & {
  /** The raw `/auth/me` payload, for pages that need more than the shell. */
  auth: AuthSession
}

export type BackofficeSessionHook = {
  status: BackofficeSessionStatus
  session: BackofficeSession | null
  error: string | null
  /** Shell-ready projection of the session. */
  shellSession: BackofficeShellSession | null
  retry: () => void
  logout: () => Promise<void>
  logoutBusy: boolean
  logoutError: string
  /** Badge count for "Perlu ditindak"; undefined until a page wires it. */
  pendingDecisionCount: number | undefined
}

type State =
  | { status: "loading"; session: null; message: null }
  | { status: "ready"; session: BackofficeSession; message: null }
  | { status: "error"; session: null; message: string }

const LOADING: State = { status: "loading", session: null, message: null }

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

function toShellSession(session: AuthSession): BackofficeSession {
  const membership = session.active_membership
  return {
    tenantName: membership?.tenant.name ?? "Organisasi",
    userName: session.user.name,
    roles: membership?.roles ?? [],
    kioskEnabled: session.features.kiosk_enabled,
    auth: session,
  }
}

/**
 * Loads `/auth/me` and gates the backoffice shell:
 * - no active membership → `/select-tenant` (via recovery path);
 * - non-manager role → the employee entry (`/attendance`);
 * - 401/419 → `/login?expired=1`, both from the initial load and from the
 *   `hadirinaja:session-expired` event.
 *
 * Redirects use `window.location` so an unauthorized role never sees the
 * shell. Logout reuses the existing `useLogout`.
 *
 * The "Perlu ditindak" badge is one lightweight `GET /management/approvals`
 * count per session load (T0 left it undefined; T2 wires it). It is read
 * through `apiRequest`, so a 401/419 dispatches the shared session-expired
 * event, and any other failure leaves the badge hidden rather than failing the
 * shell.
 */
export function useBackofficeSession(options?: {
  onSessionLoaded?: (session: AuthSession) => void
}): BackofficeSessionHook {
  const [state, setState] = useState<State>(LOADING)
  const [pendingDecisionCount, setPendingDecisionCount] = useState<
    number | undefined
  >(undefined)
  const onSessionLoaded = useRef(options?.onSessionLoaded)
  onSessionLoaded.current = options?.onSessionLoaded
  const { busy: logoutBusy, error: logoutError, logout } = useLogout()
  // Only the newest load may write state; a retry or unmount supersedes it.
  const ticket = useRef(0)

  const load = useCallback(() => {
    const current = ++ticket.current
    const stale = () => ticket.current !== current

    apiRequest<AuthSession>("/auth/me")
      .then((session) => {
        if (stale()) return
        const membership = session.active_membership
        if (!membership) {
          window.location.assign("/select-tenant")
          return
        }
        if (!isManagerMembership(membership)) {
          window.location.assign(getAuthenticatedEntryPath(membership))
          return
        }
        onSessionLoaded.current?.(session)
        setState({
          status: "ready",
          session: toShellSession(session),
          message: null,
        })
        apiRequest<{ pending_count: number }>("/management/approvals")
          .then((queue) => {
            if (stale()) return
            setPendingDecisionCount(queue.pending_count)
          })
          .catch(() => {
            // The badge is optional; the page itself reports load failures.
            if (!stale()) setPendingDecisionCount(undefined)
          })
      })
      .catch((caught: unknown) => {
        if (stale()) return
        const recovery = getAuthRecoveryPath(caught)
        if (recovery) {
          window.location.assign(recovery)
          return
        }
        setState({
          status: "error",
          session: null,
          message:
            caught instanceof ApiError
              ? caught.message
              : "Sesi belum dapat dimuat. Periksa koneksi, lalu coba lagi.",
        })
      })
  }, [])

  useEffect(() => {
    load()
    return () => {
      // Invalidate in-flight work when the shell unmounts.
      ticket.current += 1
    }
  }, [load])

  useEffect(() => {
    const expire = () => window.location.assign("/login?expired=1")
    window.addEventListener("hadirinaja:session-expired", expire)
    return () =>
      window.removeEventListener("hadirinaja:session-expired", expire)
  }, [])

  const retry = useCallback(() => {
    setState(LOADING)
    setPendingDecisionCount(undefined)
    load()
  }, [load])

  return {
    status: state.status,
    session: state.session,
    error: state.status === "error" ? state.message : null,
    shellSession: state.status === "ready" ? state.session : null,
    retry,
    logout,
    logoutBusy,
    logoutError,
    pendingDecisionCount,
  }
}
