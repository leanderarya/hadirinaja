import { useCallback, useEffect, useRef, useSyncExternalStore } from "react"
import type { BackofficeShellSession } from "@/components/backoffice/backoffice-shell"
import { useLogout } from "@/components/management-sidebar"
import type { AuthSession } from "@/lib/api"
import type { BackofficeSession } from "./backoffice-session-state"
import {
  clearBackofficeSessionStore,
  getSessionSnapshot,
  revalidateBackofficeSession,
  revalidatePendingDecisionCount,
  subscribeToSession,
} from "./backoffice-session-store"

export type {
  BackofficeSession,
  BackofficeSessionStatus,
} from "./backoffice-session-state"
export {
  clearBackofficeSessionStore,
  isManagerMembership,
  revalidateBackofficeSession,
  revalidatePendingDecisionCount,
} from "./backoffice-session-store"

export type BackofficeSessionHook = {
  status: "loading" | "ready" | "error"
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

/**
 * Loads `/auth/me` through the shared session store and gates the backoffice
 * shell:
 * - no active membership → `/select-tenant` (via recovery path);
 * - non-manager role → the employee entry (`/attendance`);
 * - 401/419 → `/login?expired=1`, both from the initial load and from the
 *   `hadirinaja:session-expired` event.
 *
 * A cached session starts in `ready` immediately and revalidates in the
 * background, so a second page mount never flashes the loading frame.
 */
export function useBackofficeSession(options?: {
  onSessionLoaded?: (session: AuthSession) => void
}): BackofficeSessionHook {
  const snapshot = useSyncExternalStore(
    subscribeToSession,
    getSessionSnapshot,
    getSessionSnapshot
  )
  const state = snapshot.state
  const session = state.status === "ready" ? state.session : null
  const status = state.status
  const message = state.status === "error" ? state.message : null

  const onSessionLoaded = useRef(options?.onSessionLoaded)
  onSessionLoaded.current = options?.onSessionLoaded
  const { busy: logoutBusy, error: logoutError, logout } = useLogout()

  useEffect(() => {
    void revalidateBackofficeSession()
  }, [])

  useEffect(() => {
    if (session) onSessionLoaded.current?.(session.auth)
  }, [session])

  useEffect(() => {
    const expire = () => {
      clearBackofficeSessionStore()
      window.location.assign("/login?expired=1")
    }
    window.addEventListener("hadirinaja:session-expired", expire)
    return () =>
      window.removeEventListener("hadirinaja:session-expired", expire)
  }, [])

  useEffect(() => {
    if (status === "ready") void revalidatePendingDecisionCount()
  }, [status])

  const retry = useCallback(() => {
    void revalidateBackofficeSession({ force: true })
  }, [])

  const runLogout = useCallback(async () => {
    await logout()
    clearBackofficeSessionStore()
  }, [logout])

  return {
    status,
    session,
    error: message,
    shellSession: status === "ready" ? session : null,
    retry,
    logout: runLogout,
    logoutBusy,
    logoutError,
    pendingDecisionCount: snapshot.pendingDecisionCount,
  }
}
