import { useRouter } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import { isManagerMembership } from "@/components/backoffice/backoffice-session-state"
import { getSessionSnapshot } from "@/components/backoffice/backoffice-session-store"
import {
  type HariIniLinks,
  HariIniPanel,
  type HariIniStatus,
} from "@/components/backoffice/hari-ini/panel"
import { BackofficeReducedMotion } from "@/components/backoffice/reduced-motion"
import { Logo } from "@/components/logo"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import {
  type BoardFilter,
  formatDay,
  todayInWib,
} from "@/lib/backoffice/hari-ini"
import {
  evidencePhotoUrl,
  fetchAttendanceBoard,
  type HariIniBoard,
} from "@/lib/backoffice/hari-ini-api"
import {
  isOutletActiveInHealth,
  jadwalHref,
  mondayOfDate,
} from "@/lib/backoffice/jadwal-health"
import { PERLU_DITINDAK_HREF, rekapHref } from "@/lib/backoffice/rekap-links"
import { useSwr } from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { fetchSchedulingHealth } from "@/routes/jadwal/-api"
import { OrganizationPickerDialog } from "./-organization-picker-dialog"

/** Refresh cadence while the tab is visible; matches the preview's copy. */
export const BOARD_REFRESH_MS = 60_000

const FILTER_EMPTY: Record<BoardFilter, string> = {
  bekerja: "Tidak ada yang sedang bekerja.",
  pulang: "Belum ada yang pulang.",
  belum: "Semua sudah absen hari ini.",
  dicek: "Tidak ada yang perlu dicek.",
}

const LINKS: HariIniLinks = {
  perluDitindak: PERLU_DITINDAK_HREF,
  rekap: ({ employee, date }) => rekapHref({ employee, date }),
}

type LoadState =
  | { status: "loading"; board: null }
  | { status: "ready"; board: HariIniBoard }
  | { status: "error"; board: HariIniBoard | null }
  | { status: "forbidden"; board: null }

function isForbidden(caught: unknown) {
  return caught instanceof ApiError && caught.status === 403
}

/**
 * Hari ini (landing): today's attendance board in WIB, read through the shared
 * SWR cache so a revisit renders instantly and refreshes in the background.
 * Refreshed every minute while the tab is visible.
 */
export function HariIniPageBody() {
  const session = useBackofficePageSession()
  // Owner and Supervisor may correct (Owner-approved matrix); the board is
  // already scoped to the Supervisor's outlets and the server re-checks.
  const isOwner = session.roles.includes("owner")
  const canCorrect = isOwner || session.roles.includes("supervisor")
  const [outletId, setOutletId] = useState("all")
  const [filter, setFilter] = useState<BoardFilter | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  const date = todayInWib(now)
  const { data, error, isLoading, refresh } = useSwr(
    swrKeys.hariIniBoard(date),
    (signal) => fetchAttendanceBoard(date, signal)
  )
  const { data: health } = useSwr(
    canCorrect ? swrKeys.jadwalHealth() : null,
    (signal) => fetchSchedulingHealth(signal)
  )

  useEffect(() => {
    const tick = window.setInterval(() => {
      setNow(new Date())
      if (document.hidden) return
      void refresh()
    }, BOARD_REFRESH_MS)
    return () => window.clearInterval(tick)
  }, [refresh])

  const load = () => void refresh()

  const state: LoadState = isForbidden(error)
    ? { status: "forbidden", board: null }
    : data
      ? { status: "ready", board: data }
      : error && !isLoading
        ? { status: "error", board: null }
        : { status: "loading", board: null }

  const board = state.board
  const outlets = board?.outlets ?? []
  const scopedRows = board?.rows ?? []
  const rows =
    outletId === "all"
      ? scopedRows
      : scopedRows.filter((row) => row.outlet.id === outletId)
  const visibleOutlets =
    outletId === "all"
      ? outlets
      : outlets.filter((outlet) => outlet.id === outletId)
  const supervisor = !isOwner

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-body text-muted-foreground">
            {formatDay(now)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <NativeSelect
            aria-label="Outlet"
            id="outlet-filter"
            onChange={(event) => {
              setOutletId(event.target.value)
              setSelectedId(null)
            }}
            size="sm"
            value={outletId}
          >
            <NativeSelectOption value="all">
              {supervisor ? "Outlet saya" : "Semua outlet"}
            </NativeSelectOption>
            {outlets.map((outlet) => (
              <NativeSelectOption key={outlet.id} value={outlet.id}>
                {outlet.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button
            disabled={state.status === "loading"}
            onClick={() => void load()}
            size="sm"
            type="button"
            variant="outline"
          >
            Muat ulang
          </Button>
        </div>
      </div>
      <HariIniPanel
        banner={
          supervisor && state.status !== "forbidden" ? (
            <Alert className="shrink-0" role="status">
              <AlertTitle>Anda melihat outlet yang Anda pegang</AlertTitle>
              <AlertDescription>
                Mode lihat saja. Perubahan jam dilakukan oleh Owner.
              </AlertDescription>
            </Alert>
          ) : undefined
        }
        canCorrect={canCorrect}
        date={board?.date ?? todayInWib()}
        emptyFor={FILTER_EMPTY}
        filter={filter}
        links={{
          ...LINKS,
          jadwal: ({ outletId: targetOutletId, date: workDate }) => {
            const id = Number(targetOutletId)
            return isOutletActiveInHealth(health, id)
              ? jadwalHref(id, mondayOfDate(workDate))
              : null
          },
        }}
        now={now}
        onClearFilter={() => setFilter(null)}
        onRetry={() => void load()}
        onSelect={setSelectedId}
        onSelectFilter={setFilter}
        outlets={visibleOutlets}
        photo={{ photoUrl: evidencePhotoUrl }}
        rows={rows}
        selectedId={selectedId}
        status={state.status satisfies HariIniStatus}
      />
    </>
  )
}

export function HariIniPage() {
  const router = useRouter({ warn: false })
  const cachedState = getSessionSnapshot().state
  const cachedAuth =
    cachedState.status === "ready" ? cachedState.session.auth : null
  const pickerRequested =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("organisasi") === "pilih"
  const [auth, setAuth] = useState<AuthSession | null>(cachedAuth)
  const [checking, setChecking] = useState(cachedAuth === null)
  const [error, setError] = useState("")
  const [pickerOpen, setPickerOpen] = useState(
    pickerRequested && cachedAuth !== null
  )
  const [required, setRequired] = useState(
    Boolean(cachedAuth && !cachedAuth.active_membership)
  )

  useEffect(() => {
    if (!router) return
    return router.subscribe("onResolved", () => {
      const isOpen =
        new URLSearchParams(window.location.search).get("organisasi") ===
        "pilih"
      setPickerOpen(isOpen)
    })
  }, [router])

  useEffect(() => {
    let alive = true
    const pickerRequested =
      new URLSearchParams(window.location.search).get("organisasi") === "pilih"
    apiRequest<AuthSession>("/auth/me")
      .then((session) => {
        if (!alive) return
        const hasManagementMembership = session.memberships.some((membership) =>
          membership.roles.some(
            (role) => role === "owner" || role === "supervisor"
          )
        )
        if (session.active_membership) {
          if (!isManagerMembership(session.active_membership)) {
            if (pickerRequested && hasManagementMembership) {
              setAuth(session)
              setPickerOpen(true)
              return
            }
            window.location.assign("/attendance")
            return
          }
          setAuth(session)
          setPickerOpen(pickerRequested)
          return
        }
        if (!hasManagementMembership) {
          window.location.assign("/select-tenant")
          return
        }
        setAuth(session)
        setRequired(true)
        setPickerOpen(true)
      })
      .catch((caught: unknown) => {
        if (!alive) return
        if (caught instanceof ApiError && [401, 419].includes(caught.status)) {
          window.location.assign("/login?expired=1")
          return
        }
        setError("Sesi belum dapat dimuat. Periksa koneksi, lalu coba lagi.")
      })
      .finally(() => {
        if (alive) setChecking(false)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (required || !pickerOpen) return
    const currentUrl = new URL(window.location.href)
    if (currentUrl.searchParams.get("organisasi") !== "pilih") return

    const baseUrl = new URL(currentUrl)
    baseUrl.searchParams.delete("organisasi")
    window.history.replaceState(window.history.state, "", baseUrl)
    window.history.pushState(window.history.state, "", currentUrl)

    const handlePopState = () => {
      const isOpen =
        new URLSearchParams(window.location.search).get("organisasi") ===
        "pilih"
      setPickerOpen(isOpen)
      if (!isOpen && !isManagerMembership(auth?.active_membership ?? null)) {
        window.location.assign("/attendance")
      }
    }
    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [auth, pickerOpen, required])

  if (checking) {
    return (
      <main className="flex min-h-svh items-center justify-center gap-3 bg-canvas text-body text-muted-foreground">
        <Spinner />
        Memuat Hari ini…
      </main>
    )
  }
  if (!auth) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-canvas px-4 py-10">
        <div className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-6">
          <p className="text-body text-muted-foreground" role="alert">
            {error}
          </p>
          <Button onClick={() => window.location.reload()} type="button">
            Coba lagi
          </Button>
        </div>
      </main>
    )
  }

  if (required || !isManagerMembership(auth.active_membership)) {
    return (
      <RequiredOrganizationShell
        auth={auth}
        onOpenChange={(open) => {
          setPickerOpen(open)
          if (!open && !required) window.location.assign("/attendance")
        }}
        open={pickerOpen}
        required={required}
      />
    )
  }

  return (
    <>
      <BackofficePage activeRoute="hari-ini" title="Hari ini">
        <HariIniPageBody />
      </BackofficePage>
      <OrganizationPickerDialog
        authSession={auth}
        open={pickerOpen}
        onOpenChange={(open) => {
          setPickerOpen(open)
          if (!open) {
            const url = new URL(window.location.href)
            url.searchParams.delete("organisasi")
            window.history.replaceState(window.history.state, "", url)
          }
        }}
        required={false}
      />
    </>
  )
}

function RequiredOrganizationShell({
  auth,
  open,
  onOpenChange,
  required,
}: {
  auth: AuthSession
  open: boolean
  onOpenChange: (open: boolean) => void
  required: boolean
}) {
  return (
    <>
      <BackofficeReducedMotion />
      <div className="flex min-h-svh overflow-hidden bg-canvas text-foreground">
        <aside
          aria-label="Navigasi utama"
          className="hidden w-[240px] shrink-0 flex-col border-r border-border bg-card p-4 lg:flex"
        >
          <p className="flex items-center gap-2 px-2 pt-1 pb-6 text-[19px] font-bold tracking-tight">
            <Logo className="h-6 w-auto shrink-0" />
            HadirinAja
          </p>
          <nav aria-label="Navigasi Backoffice" className="flex flex-col gap-2">
            {[
              "Hari ini",
              "Jadwal",
              "Perlu ditindak",
              "Rekap",
              "Karyawan",
              "Outlet",
              "Lainnya",
            ].map((label) => (
              <span
                aria-disabled="true"
                className="rounded-lg px-2.5 py-2 text-body text-muted-foreground/60"
                key={label}
              >
                {label}
              </span>
            ))}
          </nav>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center border-b border-border bg-card px-5 text-body text-muted-foreground">
            HadirinAja
          </header>
          <main className="flex flex-1 items-center justify-center p-5">
            <section
              aria-label="Pilih organisasi untuk memuat data"
              aria-busy="true"
              className="h-40 w-full max-w-4xl rounded-xl border border-border bg-card"
            />
          </main>
        </div>
      </div>
      <OrganizationPickerDialog
        authSession={auth}
        open={open}
        onOpenChange={onOpenChange}
        required={required}
      />
    </>
  )
}
