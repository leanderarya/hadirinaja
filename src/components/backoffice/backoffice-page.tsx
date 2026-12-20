import { useRouter } from "@tanstack/react-router"
import { createContext, type ReactNode, useContext } from "react"

import { AppUpdateBar } from "@/components/app-update-bar"
import { PageHeader } from "@/components/backoffice/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { deriveJadwalIssues } from "@/lib/backoffice/jadwal-health"
import { prefetchRoute } from "@/lib/backoffice/prefetch"
import { useSwr } from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { fetchSchedulingHealth } from "@/routes/jadwal/-api"
import {
  type BackofficeSession,
  useBackofficeSession,
} from "./backoffice-session"
import {
  BACKOFFICE_ROUTE_HREF,
  type BackofficeRoute,
  BackofficeShell,
} from "./backoffice-shell"

const BackofficeSessionContext = createContext<BackofficeSession | null>(null)

/**
 * The session `BackofficePage` already loaded. Page bodies call this instead of
 * fetching `/auth/me` again.
 */
export function useBackofficePageSession(): BackofficeSession {
  const session = useContext(BackofficeSessionContext)
  if (!session)
    throw new Error(
      "useBackofficePageSession must be used inside BackofficePage"
    )
  return session
}

/**
 * The shared frame every production backoffice page renders. It loads the real
 * session, gates non-managers out (handled by `useBackofficeSession`), renders
 * the shell and the page header, and leaves the body to the page task.
 */
export function BackofficePage({
  activeRoute,
  title,
  description,
  actions,
  children,
}: {
  activeRoute: BackofficeRoute
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  const {
    status,
    session,
    shellSession,
    error,
    retry,
    logout,
    logoutBusy,
    logoutError,
    pendingDecisionCount,
  } = useBackofficeSession()

  const canCheckJadwalHealth =
    status === "ready" &&
    Boolean(
      session &&
        (session.roles.includes("owner") ||
          session.roles.includes("supervisor"))
    )
  const { data: jadwalHealth, error: jadwalHealthError } = useSwr(
    canCheckJadwalHealth ? swrKeys.jadwalHealth() : null,
    (signal) => fetchSchedulingHealth(signal)
  )
  const jadwalIssueCount =
    jadwalHealthError || !jadwalHealth
      ? 0
      : deriveJadwalIssues(jadwalHealth, new Date()).length

  // Client-side navigation + prefetch. `useRouter` returns undefined outside a
  // RouterProvider (unit tests render pages bare), so the links stay plain there.
  const router = useRouter({ warn: false })
  const navigate = router
    ? (route: BackofficeRoute) => {
        void router.navigate({
          to: BACKOFFICE_ROUTE_HREF[route] as "/hari-ini",
        })
        return true
      }
    : undefined
  const prefetch = router
    ? (route: BackofficeRoute) => {
        if (session) prefetchRoute(route, { session: session.auth })
      }
    : undefined

  if (status === "loading") return <BackofficeStatusFrame title={title} />

  if (status === "error" || !shellSession || !session)
    return (
      <BackofficeErrorFrame
        message={error ?? "Data sesi belum dapat dimuat."}
        onRetry={retry}
        title={title}
      />
    )

  return (
    <BackofficeSessionContext.Provider value={session}>
      <BackofficeShell
        activeRoute={activeRoute}
        counts={{
          "perlu-ditindak": pendingDecisionCount,
          jadwal: jadwalIssueCount > 0 ? jadwalIssueCount : undefined,
        }}
        logoutBusy={logoutBusy}
        logoutError={logoutError}
        onLogout={() => void logout()}
        onNavigate={navigate}
        onOrganizationSwitch={
          router
            ? () => {
                void router.navigate({
                  to: "/hari-ini",
                  search: { organisasi: "pilih" },
                })
              }
            : undefined
        }
        onPrefetch={prefetch}
        session={shellSession}
      >
        <main className="flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-5">
          <AppUpdateBar />
          <PageHeader
            actions={actions}
            className="shrink-0 md:min-h-8 md:items-center"
            description={description}
            title={title}
          />
          {children}
        </main>
      </BackofficeShell>
    </BackofficeSessionContext.Provider>
  )
}

/**
 * The neutral empty frame the page tasks replace. It is deliberately blank:
 * it only proves the shell and header are in place.
 */
export function BackofficePageBody({ label }: { label: string }) {
  return (
    <section
      aria-busy="true"
      aria-label={label}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-(--shadow-surface)"
    >
      <div className="flex flex-col gap-3 p-5" role="status">
        <span className="sr-only">{label} sedang disiapkan.</span>
        <p className="text-label">Memuat…</p>
        <Skeleton className="h-11 rounded-[8px] motion-reduce:animate-none" />
        <Skeleton className="h-11 rounded-[8px] motion-reduce:animate-none" />
        <Skeleton className="h-11 rounded-[8px] motion-reduce:animate-none" />
      </div>
    </section>
  )
}

function BackofficeStatusFrame({ title }: { title: string }) {
  return (
    <main
      aria-label={title}
      aria-busy="true"
      className="flex min-h-svh items-center justify-center bg-canvas px-4 py-10"
    >
      <p className="text-body text-muted-foreground" role="status">
        Memuat {title.toLocaleLowerCase("id-ID")}…
      </p>
    </main>
  )
}

function BackofficeErrorFrame({
  message,
  onRetry,
  title,
}: {
  message: string
  onRetry: () => void
  title: string
}) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-canvas px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-card p-6 shadow-(--shadow-surface)">
        <h1 className="text-title">{title}</h1>
        <p className="text-body text-muted-foreground" role="alert">
          {message}
        </p>
        <Button className="w-fit" onClick={onRetry} type="button">
          Coba lagi
        </Button>
      </div>
    </main>
  )
}
