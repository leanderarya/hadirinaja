import { RefreshCw, ShieldAlert } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import { EmptyState } from "@/components/backoffice/empty-state"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError } from "@/lib/api"
import {
  isOutletActiveInHealth,
  jadwalHref,
  mondayOfDate,
} from "@/lib/backoffice/jadwal-health"
import {
  type CorrectionOutcome,
  createRekapApiSource,
  type RekapRange,
  type RekapSource,
} from "@/lib/backoffice/rekap-api"
import {
  parseRekapSearch,
  type RekapSearch,
  rangeForDate,
} from "@/lib/backoffice/rekap-search"
import { isError, isForbidden, useSwr } from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { fetchSchedulingHealth } from "@/routes/jadwal/-api"
import type { CorrectionInput } from "@/routes/rekap/-correction-form"
import {
  type CorrectionActor,
  type CorrectionKind,
  CSV_DOWNLOADED,
  daysBetween,
  type Employee,
  employeeTotals,
  formatRange,
  MAX_RANGE_DAYS,
  needsCheck,
  PERLU_DITINDAK_SEARCH,
  type Period,
  PRESET_LABELS,
  presetRange,
  rangeDays,
  teamTotals,
  wibToday,
} from "@/routes/rekap/-data"
import { type Editing, RekapDetail } from "@/routes/rekap/-detail"
import {
  EvidenceDialog,
  type EvidenceTarget,
} from "@/routes/rekap/-evidence-dialog"
import { RekapKpis } from "@/routes/rekap/-kpi"
import {
  nextSort,
  RekapTable,
  type SortState,
  StripLegend,
  sortEmployees,
} from "@/routes/rekap/-table"
import { RekapFilters, RekapHeader } from "@/routes/rekap/-toolbar"

export const OWNER_UPDATED = "Catatan absen diperbarui oleh Owner"
export const SUPERVISOR_UPDATED = "Catatan absen diperbarui oleh Supervisor"
export const CORRECTION_PENDING = "Koreksi dikirim ke Owner untuk disetujui."
export const CORRECTION_REVERSED = "Koreksi dibatalkan"

/** Search params the legacy report redirect forwards, plus the Hari ini deep link. */
export type { RekapSearch } from "@/lib/backoffice/rekap-search"

export { CSV_DOWNLOADED }
export const QUEUE_HREF = `/perlu-ditindak?stage=${PERLU_DITINDAK_SEARCH.stage}`

function actorFor(roles: readonly string[]): CorrectionActor {
  return roles.includes("owner") ? "owner" : "supervisor"
}

const STATUS_LABELS: Record<string, string> = {
  present: "Hadir",
  leave: "Cuti",
  sick: "Sakit",
  permission: "Izin",
  potential_absence: "Potensi tidak hadir",
  confirmed_absence_pending_finalization:
    "Ketidakhadiran terkonfirmasi · menunggu penetapan",
  exceptional_attendance: "Kehadiran khusus",
  no_recorded_outcome: "Belum ada hasil kehadiran",
}

function statusLabel(value: string) {
  return STATUS_LABELS[value] ?? value.replaceAll("_", " ")
}

/** The API's 422 field message when there is one, else the generic message. */
function fieldMessage(error: ApiError) {
  const first = error.errors ? Object.values(error.errors)[0]?.[0] : undefined
  return first ?? error.message
}

/**
 * Rekap. Loads every page of the attendance report for a range, groups the rows
 * per employee and lets a manager correct a day. CSV is Owner-only.
 */
export function RekapPage({
  search = {},
}: {
  search?: Record<string, unknown>
}) {
  return (
    <BackofficePage activeRoute="rekap" title="Rekap">
      <RekapPageBody search={search} />
    </BackofficePage>
  )
}

export function RekapPageBody({
  search = {},
}: {
  search?: Record<string, unknown>
}) {
  // Invalid URL values are dropped here, once, so the page only sees clean data.
  const params = useMemo(() => parseRekapSearch(search), [search])
  const session = useBackofficePageSession()
  const roles = session.roles
  const source = useMemo(
    () => createRekapApiSource(session.auth),
    [session.auth]
  )
  const today = useMemo(() => wibToday(), [])

  return (
    <RekapWorkspace
      actor={actorFor(roles)}
      canExport={roles.includes("owner")}
      search={params}
      source={source}
      today={today}
    />
  )
}

export function RekapWorkspace({
  actor,
  canExport,
  search,
  source,
  today,
  now = Date.now(),
}: {
  actor: CorrectionActor
  canExport: boolean
  search: RekapSearch
  source: RekapSource
  /** The current WIB day. */
  today: string
  /** Epoch ms used for evidence retention; injected in tests. */
  now?: number
}) {
  /**
   * The opening range, in priority order: an explicit `from`/`to` pair (legacy
   * report link), the 31-day window that ends on a deep-linked `date`, or the
   * current month preset.
   */
  const initialRange = useMemo<RekapRange>(
    () =>
      search.from && search.to
        ? { from: search.from, to: search.to }
        : search.date
          ? rangeForDate(search.date)
          : presetRange("month", today),
    [search.date, search.from, search.to, today]
  )
  const [legacyStatus, setLegacyStatus] = useState(search.status ?? "")

  const [period, setPeriod] = useState<Period>(
    (search.from && search.to) || search.date ? "custom" : "month"
  )
  const [customRange, setCustomRange] = useState(initialRange)
  const [outlet, setOutlet] = useState("all")
  const [query, setQuery] = useState("")
  const [issuesOnly, setIssuesOnly] = useState(false)
  const [sort, setSort] = useState<SortState>({
    key: "name",
    direction: "ascending",
  })
  const [selectedId, setSelectedId] = useState(search.employee ?? "")
  const [editing, setEditing] = useState<Editing>(null)
  // A deep-linked day is highlighted once the rows are in.
  const [scrollToDate, setScrollToDate] = useState(search.date ?? "")
  const [evidenceTarget, setEvidenceTarget] = useState<EvidenceTarget>(null)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const { toast, show, dismiss, hold } = useBackofficeToast()
  const { data: health } = useSwr(
    actor === "owner" || actor === "supervisor" ? swrKeys.jadwalHealth() : null,
    (signal) => fetchSchedulingHealth(signal)
  )

  const range: RekapRange =
    period === "custom" ? customRange : presetRange(period, today)
  const { from, to } = range
  const tooWide = rangeDays(from, to) > MAX_RANGE_DAYS

  // Read through the shared cache: a revisit of the same range renders its last
  // report immediately and refreshes in the background.
  const {
    data: dataset,
    error: loadError,
    isLoading,
    refresh,
  } = useSwr(swrKeys.rekap(from, to, legacyStatus), () =>
    source.load({ from, to, status: legacyStatus })
  )

  const status: "loading" | "ready" | "error" | "forbidden" = isForbidden(
    loadError
  )
    ? "forbidden"
    : dataset
      ? "ready"
      : loadError && !isLoading
        ? "error"
        : "loading"
  const error = isError(loadError)
    ? loadError instanceof ApiError
      ? loadError.message
      : "Rekap belum dapat dimuat. Periksa koneksi, lalu coba lagi."
    : ""

  // Mutations and the retry button call this; it always re-reads the range.
  const load = useCallback(() => refresh(), [refresh])

  const employees = dataset?.employees ?? []

  const scoped = useMemo(
    () =>
      employees.filter(
        (employee) => outlet === "all" || employee.outletId === outlet
      ),
    [employees, outlet]
  )

  const totals = useMemo(
    () => teamTotals(scoped, from, to, today),
    [scoped, from, to, today]
  )

  const rows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("id-ID")
    const filtered = scoped.filter((employee) => {
      if (needle && !employee.name.toLocaleLowerCase("id-ID").includes(needle))
        return false
      if (!issuesOnly) return true
      // Keep the employee being corrected visible after the issue is resolved.
      return (
        employee.id === selectedId ||
        employeeTotals(employee, from, to, today).issues > 0
      )
    })
    return sortEmployees(filtered, sort, from, to, today)
  }, [scoped, query, issuesOnly, selectedId, sort, from, to, today])

  const days = useMemo(() => daysBetween(from, to), [from, to])
  const hasAttendance = totals.days > 0

  /**
   * A deep link may carry only `date` (Hari ini's "Lihat rekap" on a day that
   * has no chosen employee): open the first employee who has a session that
   * day so the day's detail is visible. Runs once, after the first load.
   */
  const openedDeepLink = useRef(false)
  useEffect(() => {
    if (openedDeepLink.current || status !== "ready" || !search.date) return
    openedDeepLink.current = true
    if (selectedId) return
    const match = rows.find((employee) =>
      employee.sessions.some((item) => item.date === search.date)
    )
    if (match) setSelectedId(match.id)
  }, [rows, search.date, selectedId, status])
  const selected =
    status === "ready"
      ? rows.find((employee) => employee.id === selectedId)
      : undefined
  const filtersActive = query.trim() !== "" || outlet !== "all"

  function select(id: string) {
    setSelectedId(id)
    setEditing(null)
    setScrollToDate("")
  }

  function changePeriod(
    next: Period,
    nextRange?: { from: string; to: string }
  ) {
    setPeriod(next)
    if (nextRange) setCustomRange(nextRange)
    setIssuesOnly(false)
    setEditing(null)
    setScrollToDate("")
  }

  function toggleIssues() {
    if (issuesOnly) {
      setIssuesOnly(false)
      return
    }
    setIssuesOnly(true)
    setEditing(null)
    const withIssues = sortEmployees(
      scoped.filter(
        (employee) => employeeTotals(employee, from, to, today).issues > 0
      ),
      sort,
      from,
      to,
      today
    )
    const first = withIssues[0]
    if (!first) return
    setSelectedId(first.id)
    const firstIssue = first.sessions.find(
      (item) => item.date >= from && item.date <= to && needsCheck(item, today)
    )
    setScrollToDate(firstIssue?.date ?? "")
  }

  async function saveCorrection(
    employee: Employee,
    date: string,
    kind: CorrectionKind,
    input: CorrectionInput
  ) {
    const session = employee.sessions.find((item) => item.date === date)
    setSaving(true)
    try {
      let outcome: CorrectionOutcome
      if (kind === "record" || !session || !session.apiId) {
        outcome = await source.reconstruct({
          employeeApiId: employee.apiId,
          outletApiId: employee.outlet?.apiId ?? 0,
          date,
          timezone: employee.outlet?.timezone,
          input,
        })
      } else {
        outcome = await source.correct({
          sessionApiId: session.apiId,
          date,
          timezone: employee.outlet?.timezone,
          current: {
            checkIn: session.checkIn,
            checkOut: session.checkOut,
            checkOutNextDay: session.checkOutNextDay ?? false,
          },
          kind,
          input,
        })
      }
      setEditing(null)
      setScrollToDate(`${date}#${Date.now()}`)
      await load()
      if (!outcome.applied) {
        show(CORRECTION_PENDING)
        return
      }
      const message = actor === "owner" ? OWNER_UPDATED : SUPERVISOR_UPDATED
      // Undo is offered only to the Owner (the reversal endpoint authorises
      // Owner only) and only when the response named the applied decision.
      if (
        actor === "owner" &&
        outcome.requestId !== undefined &&
        outcome.decisionId !== undefined
      ) {
        const requestId = outcome.requestId
        const decisionId = outcome.decisionId
        show(message, {
          onClick: () => {
            void source
              .reverse(requestId, decisionId)
              .then(() => load())
              .then(() => show(CORRECTION_REVERSED))
              .catch((caught: unknown) =>
                show(
                  caught instanceof ApiError
                    ? caught.message
                    : "Koreksi belum dapat dibatalkan."
                )
              )
          },
        })
        return
      }
      show(message)
    } catch (caught) {
      // The form renders this inline next to its fields.
      throw caught instanceof ApiError
        ? new Error(fieldMessage(caught))
        : new Error("Koreksi belum tersimpan. Periksa koneksi, lalu coba lagi.")
    } finally {
      setSaving(false)
    }
  }

  function adjustFromEvidence(date: string) {
    const session = selected?.sessions.find((item) => item.date === date)
    setEvidenceTarget(null)
    setEditing({
      date,
      kind: session?.checkOut ? "adjust" : session ? "close" : "record",
    })
    setScrollToDate(`${date}#${Date.now()}`)
  }

  async function downloadCsv() {
    if (!canExport || exporting) return
    setExporting(true)
    try {
      await source.exportCsv({ from, to })
      show(CSV_DOWNLOADED)
    } catch {
      // The toast is the only feedback; a failed export shows no confirmation.
    } finally {
      setExporting(false)
    }
  }

  return (
    <section
      aria-label="Rekap kehadiran"
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
    >
      <main className="flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:overflow-hidden">
        <RekapHeader
          canDownload={status === "ready" && hasAttendance && canExport}
          downloadBusy={exporting}
          onDownload={() => void downloadCsv()}
          showDownload={canExport}
          showTitle={false}
        />
        {status !== "forbidden" && (
          <RekapFilters
            disabled={status !== "ready"}
            labels={PRESET_LABELS}
            maxDate={today}
            onCustomRange={(nextFrom, nextTo) =>
              changePeriod("custom", { from: nextFrom, to: nextTo })
            }
            onOutletChange={(value) => {
              setOutlet(value)
              setEditing(null)
            }}
            onPeriodChange={(value) => changePeriod(value)}
            onQueryChange={setQuery}
            outlet={outlet}
            outlets={dataset?.outlets.map(({ id, name }) => ({ id, name }))}
            period={period}
            query={query}
            range={range}
          />
        )}
        {tooWide && (
          <p className="-mt-3 text-caption text-warning-strong" role="status">
            Rentang maksimal {MAX_RANGE_DAYS} hari. Persempit tanggal.
          </p>
        )}
        {legacyStatus && (
          <p
            className="-mt-3 flex items-center gap-2 text-caption"
            role="status"
          >
            Menampilkan hanya hasil berstatus “{statusLabel(legacyStatus)}”.
            <Button
              onClick={() => setLegacyStatus("")}
              size="xs"
              type="button"
              variant="ghost"
            >
              Tampilkan semua
            </Button>
          </p>
        )}
        {status !== "forbidden" && (
          <RekapKpis
            employeeCount={scoped.length}
            issuesOnly={issuesOnly && status === "ready"}
            loading={status === "loading"}
            onToggleIssues={toggleIssues}
            totals={totals}
            unavailable={status === "error"}
          />
        )}
        <div
          className={`grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-5 ${selected ? "md:grid-cols-12" : "md:grid-cols-12"}`}
        >
          <Card
            aria-label="Kehadiran karyawan"
            className={`flex min-h-0 min-w-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 ${selected ? "hidden md:col-span-6 md:flex" : "col-span-1 md:col-span-12"}`}
            role="region"
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <h2 className="text-label">Kehadiran karyawan</h2>
                <span className="text-caption md:truncate">
                  {formatRange(from, to)}
                  {issuesOnly && status === "ready" ? " · perlu dicek" : ""}
                </span>
              </div>
              {status === "ready" && hasAttendance && !selected && (
                <StripLegend />
              )}
            </div>
            {status === "forbidden" ? (
              <div className="grid flex-1 place-items-center p-6 text-center">
                <EmptyState
                  icon={ShieldAlert}
                  title="Anda tidak punya akses ke bagian ini."
                />
              </div>
            ) : status === "loading" ? (
              <div className="flex flex-col gap-3 p-5" role="status">
                <span className="sr-only">Memuat rekap…</span>
                {[0, 1, 2, 3, 4, 5].map((key) => (
                  <Skeleton
                    className="h-11 motion-reduce:animate-none"
                    key={key}
                  />
                ))}
              </div>
            ) : status === "error" ? (
              <div className="grid flex-1 place-items-center p-6 text-center">
                <div className="flex flex-col items-center gap-3">
                  <p className="text-label">Rekap belum dapat dimuat.</p>
                  <p className="max-w-sm text-caption" role="alert">
                    {error}
                  </p>
                  <Button
                    onClick={() => void load()}
                    type="button"
                    variant="outline"
                  >
                    <RefreshCw aria-hidden="true" data-icon="inline-start" />
                    Coba lagi
                  </Button>
                </div>
              </div>
            ) : !hasAttendance ? (
              <div className="grid flex-1 place-items-center p-6 text-center">
                <div className="flex flex-col items-center gap-2">
                  <p className="text-subtitle">
                    Belum ada absen di periode ini
                  </p>
                  <p className="text-caption">
                    Hari masuk dan total jam muncul setelah karyawan absen.
                  </p>
                </div>
              </div>
            ) : rows.length === 0 ? (
              <div className="grid flex-1 place-items-center p-6 text-center">
                <div className="flex flex-col items-center gap-3">
                  <p className="text-label">
                    Tidak ada karyawan pada filter ini
                  </p>
                  {filtersActive && (
                    <Button
                      onClick={() => {
                        setQuery("")
                        setOutlet("all")
                      }}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Reset filter
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                <RekapTable
                  compact={Boolean(selected)}
                  days={days}
                  employees={rows}
                  onSelect={select}
                  onSort={(key) => setSort((current) => nextSort(current, key))}
                  selectedId={selected?.id ?? ""}
                  sort={sort}
                  today={today}
                />
              </div>
            )}
          </Card>
          {selected && (
            <div className="fixed inset-0 z-40 min-h-0 min-w-0 bg-background md:sticky md:top-4 md:z-auto md:col-span-6 md:h-[calc(100dvh-23rem)] md:max-h-[calc(100dvh-23rem)] md:bg-transparent">
              <RekapDetail
                correctionActor={actor}
                days={days}
                editing={editing}
                employee={selected}
                jadwalHrefFor={(date) => {
                  const outletApiId = selected.outlet?.apiId
                  if (
                    !outletApiId ||
                    !isOutletActiveInHealth(health, outletApiId)
                  ) {
                    return null
                  }
                  return jadwalHref(outletApiId, mondayOfDate(date))
                }}
                onCancelEdit={() => setEditing(null)}
                onClose={() => {
                  setSelectedId("")
                  setEditing(null)
                  document.getElementById(`rekap-row-${selected.id}`)?.focus()
                }}
                onEdit={(date, kind) => setEditing({ date, kind })}
                onOpenEvidence={(date, type) =>
                  setEvidenceTarget({ date, type })
                }
                onOpenQueue={() => window.location.assign(QUEUE_HREF)}
                onSave={(date, kind, input) =>
                  saveCorrection(selected, date, kind, input)
                }
                queueHref={QUEUE_HREF}
                now={now}
                readOnly={Boolean(selected.identityDeleted)}
                reviewExpected={actor === "supervisor"}
                scrollToDate={scrollToDate}
                today={today}
              />
              <EvidenceDialog
                employee={selected}
                now={now}
                rangeFrom={from}
                onAdjust={adjustFromEvidence}
                onClose={() => setEvidenceTarget(null)}
                readOnly={Boolean(selected.identityDeleted)}
                target={evidenceTarget}
                today={today}
              />
            </div>
          )}
        </div>
        {saving && (
          <span className="sr-only" role="status">
            Menyimpan koreksi…
          </span>
        )}
      </main>
      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </section>
  )
}
