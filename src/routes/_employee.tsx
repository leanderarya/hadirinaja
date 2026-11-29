import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import {
  revalidateEmployeeSession,
  useEmployeeSession,
} from "@/components/employee/employee-session-store"
import {
  EmployeeChromeProvider,
  type EmployeeShellChrome,
} from "@/components/employee/employee-shell-bridge"
import { EmployeeShell } from "@/components/employee-shell"
import { Button } from "@/components/ui/button"

export const Route = createFileRoute("/_employee")({
  component: EmployeeLayoutRoute,
})

function activeForPath(pathname: string) {
  if (pathname.startsWith("/scheduling")) return "schedule" as const
  if (pathname.startsWith("/requests")) return "requests" as const
  if (pathname.startsWith("/profile")) return "profile" as const
  return "today" as const
}

/**
 * Owns the employee shell (topbar + bottom nav) so it stays mounted while
 * the four employee tabs navigate client-side, and owns the one shared
 * `/auth/me` session read behind the employee session cache.
 */
function EmployeeLayoutRoute() {
  const snapshot = useEmployeeSession()
  const [chrome, setChrome] = useState<EmployeeShellChrome | null>(null)
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })

  useEffect(() => {
    void revalidateEmployeeSession()
    const revalidate = () => {
      void revalidateEmployeeSession()
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") revalidate()
    }
    window.addEventListener("focus", revalidate)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("focus", revalidate)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])

  if (snapshot.state.status === "error") {
    return (
      <main
        aria-live="polite"
        className="flex min-h-svh flex-col items-center justify-center gap-4 px-4 text-body text-muted-foreground"
        role="alert"
      >
        <p>{snapshot.state.message}</p>
        <Button
          onClick={() => void revalidateEmployeeSession({ force: true })}
          variant="outline"
        >
          Coba lagi
        </Button>
      </main>
    )
  }

  if (snapshot.state.status !== "ready") {
    return (
      <main
        aria-live="polite"
        className="flex min-h-svh items-center justify-center px-4 text-body text-muted-foreground"
        role="status"
      >
        Memuat…
      </main>
    )
  }

  const session = snapshot.state.session
  // /scheduling is shared: owners and supervisors manage schedules there in
  // their own full-screen layout, employees get the shell chrome.
  const isManager = Boolean(
    session.active_membership?.roles.some(
      (role) => role === "owner" || role === "supervisor"
    )
  )
  const hideChrome =
    (isManager && pathname.startsWith("/scheduling")) ||
    Boolean(chrome?.chromeless)

  return (
    <EmployeeShell
      active={activeForPath(pathname)}
      accountName={session.user.name}
      hideChrome={hideChrome}
      outletContext={chrome?.outletContext}
    >
      <EmployeeChromeProvider publish={setChrome}>
        <Outlet />
      </EmployeeChromeProvider>
    </EmployeeShell>
  )
}
