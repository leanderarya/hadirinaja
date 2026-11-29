import { useCallback, useEffect, useRef, useState } from "react"

import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import {
  type HariIniLinks,
  HariIniPanel,
  type HariIniStatus,
} from "@/components/backoffice/hari-ini/panel"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ApiError } from "@/lib/api"
import {
  type BoardFilter,
  formatDay,
  formatTime,
  todayInWib,
} from "@/lib/backoffice/hari-ini"
import {
  evidencePhotoUrl,
  fetchAttendanceBoard,
  type HariIniBoard,
} from "@/lib/backoffice/hari-ini-api"
import { PERLU_DITINDAK_HREF, rekapHref } from "@/lib/backoffice/rekap-links"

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
  | { status: "loading"; board: HariIniBoard | null }
  | { status: "ready"; board: HariIniBoard }
  | { status: "error"; board: HariIniBoard | null }
  | { status: "forbidden"; board: null }

function isForbidden(caught: unknown) {
  return caught instanceof ApiError && caught.status === 403
}

/**
 * Hari ini (landing): today's attendance board in WIB. One board read per
 * load, refreshed every minute while the tab is visible.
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
  const [state, setState] = useState<LoadState>({
    status: "loading",
    board: null,
  })
  const [now, setNow] = useState(() => new Date())
  // Only the newest request may write state; a refresh supersedes it.
  const ticket = useRef(0)

  // Today is recomputed on every load, so a tab open past WIB midnight moves on.
  const load = useCallback(async (signal?: AbortSignal) => {
    const current = ++ticket.current
    const stale = () => ticket.current !== current
    try {
      const board = await fetchAttendanceBoard(todayInWib(), signal)
      if (!stale()) setState({ status: "ready", board })
    } catch (caught) {
      if (stale() || (caught instanceof Error && caught.name === "AbortError"))
        return
      setState((previous) =>
        isForbidden(caught)
          ? { status: "forbidden", board: null }
          : { status: "error", board: previous.board }
      )
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => {
      ticket.current += 1
      controller.abort()
    }
  }, [load])

  // Keep durations and "x mnt lalu" live, and refetch once a minute while visible.
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNow(new Date())
      if (document.hidden) return
      void load()
    }, BOARD_REFRESH_MS)
    return () => window.clearInterval(tick)
  }, [load])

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
      {/* The shell already renders the page header, so this is its toolbar row. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {state.status === "ready" && <LiveIndicator now={now} />}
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
        links={LINKS}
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

function LiveIndicator({ now }: { now: Date }) {
  return (
    <span
      aria-live="polite"
      className="flex items-center gap-2 text-caption text-muted-foreground tabular-nums"
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
      Diperbarui {formatTime(now)} · otomatis tiap 1 menit
    </span>
  )
}

/**
 * Hari ini (landing). The production route shell; the body above does the work.
 */
export function HariIniPage() {
  return (
    <BackofficePage activeRoute="hari-ini" title="Hari ini">
      <HariIniPageBody />
    </BackofficePage>
  )
}
