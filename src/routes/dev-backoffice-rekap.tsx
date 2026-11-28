import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router"
import { Lock, RefreshCw } from "lucide-react"
import { useMemo, useState } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import {
  type PreviewActivityEvent,
  previewCorrectionId,
  removePreviewActivityEvent,
  removePreviewCorrection,
  upsertPreviewActivityEvent,
  upsertPreviewCorrection,
} from "@/components/backoffice/preview-store"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { CorrectionInput } from "./dev-backoffice-rekap/-correction-form"
import {
  type CorrectionActor,
  type CorrectionKind,
  type CorrectionResponse,
  CSV_DOWNLOADED,
  correctionClassification,
  correctionPayload,
  DATA_START,
  daysBetween,
  type Employee,
  employeeTotals,
  formatDay,
  formatRange,
  INITIAL_EMPLOYEES,
  isValidCalendarDate,
  needsCheck,
  OUTLETS,
  outletOf,
  PERLU_DITINDAK_SEARCH,
  type Period,
  PRESET_PERIODS,
  reconstructionPayload,
  rekapCsv,
  type Session,
  TODAY,
  teamTotals,
} from "./dev-backoffice-rekap/-data"
import { type Editing, RekapDetail } from "./dev-backoffice-rekap/-detail"
import {
  EvidenceDialog,
  type EvidenceTarget,
} from "./dev-backoffice-rekap/-evidence-dialog"
import { RekapKpis } from "./dev-backoffice-rekap/-kpi"
import { evidenceAvailable } from "./dev-backoffice-rekap/-photo"
import {
  nextSort,
  RekapTable,
  type SortState,
  StripLegend,
  sortEmployees,
} from "./dev-backoffice-rekap/-table"
import { RekapFilters, RekapHeader } from "./dev-backoffice-rekap/-toolbar"

export type Simulation =
  | "berisi"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"

export const OWNER_UPDATED = "Catatan presensi diperbarui oleh Owner"
export const SUPERVISOR_UPDATED = "Catatan presensi diperbarui oleh Supervisor"
export const SUPERVISOR_PENDING =
  "Koreksi sensitif tersimpan · menunggu keputusan"

function updateEmployee(
  employees: Employee[],
  employeeId: string,
  change: (employee: Employee) => Employee
) {
  return employees.map((employee) =>
    employee.id === employeeId ? change(employee) : employee
  )
}

function updateSession(
  employee: Employee,
  date: string,
  change: (session: Session) => Session
): Employee {
  return {
    ...employee,
    sessions: employee.sessions.map((session) =>
      session.date === date ? change(session) : session
    ),
  }
}

/** Applied correction: update the session and mark who made the change. */
function applyCorrection(
  employee: Employee,
  date: string,
  kind: CorrectionKind,
  input: CorrectionInput,
  actor: CorrectionActor
): Employee {
  const existing = employee.sessions.find((item) => item.date === date)
  const administrativeCorrection = { actor, kind, reason: input.reason }
  const pendingRecords = employee.pendingRecords?.filter(
    (item) => item.date !== date
  )
  if (existing)
    return {
      ...updateSession(employee, date, (session) => ({
        ...session,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        checkOutNextDay: input.checkOutNextDay,
        administrativeCorrection,
        pendingCorrection: undefined,
      })),
      pendingRecords,
    }
  const created: Session = {
    id: `${employee.id}-${date}`,
    apiId: 0,
    date,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    checkOutNextDay: input.checkOutNextDay,
    administrativeCorrection,
    // An Owner-recorded day has no attendance photos.
    evidence: [],
  }
  return {
    ...employee,
    pendingRecords,
    sessions: [...employee.sessions, created].sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
  }
}

/** Pending correction (202, applied=false): the record keeps its recorded times. */
function proposeCorrection(
  employee: Employee,
  date: string,
  kind: CorrectionKind,
  input: CorrectionInput
): Employee {
  const proposal = { kind, ...input }
  if (employee.sessions.some((item) => item.date === date))
    return updateSession(employee, date, (session) => ({
      ...session,
      pendingCorrection: proposal,
    }))
  return {
    ...employee,
    pendingRecords: [
      ...(employee.pendingRecords ?? []).filter((item) => item.date !== date),
      { ...proposal, date },
    ],
  }
}

function withdrawProposal(employee: Employee, date: string): Employee {
  return {
    ...updateSession(employee, date, (session) => ({
      ...session,
      pendingCorrection: undefined,
    })),
    pendingRecords: employee.pendingRecords?.filter(
      (item) => item.date !== date
    ),
  }
}

export function restoreAppliedCorrection(
  employee: Employee,
  date: string,
  previous: Session | undefined,
  previousPendingRecord?: NonNullable<Employee["pendingRecords"]>[number]
): Employee {
  const current = employee.sessions.find((session) => session.date === date)
  const pendingRecords = [
    ...(employee.pendingRecords ?? []).filter((item) => item.date !== date),
    ...(previousPendingRecord ? [previousPendingRecord] : []),
  ]
  if (!previous)
    return {
      ...employee,
      sessions: employee.sessions.filter((session) => session.date !== date),
      pendingRecords,
    }
  if (!current)
    return {
      ...employee,
      sessions: [...employee.sessions, previous].sort((a, b) =>
        a.date.localeCompare(b.date)
      ),
      pendingRecords,
    }
  return {
    ...updateSession(employee, date, (session) => ({
      ...session,
      checkIn: previous.checkIn,
      checkOut: previous.checkOut,
      checkOutNextDay: previous.checkOutNextDay,
      administrativeCorrection: previous.administrativeCorrection,
      pendingCorrection: previous.pendingCorrection,
    })),
    pendingRecords,
  }
}

/** Deep link: ?employee=e04&date=2026-11-20 */
function readSearch() {
  if (typeof window === "undefined") return new URLSearchParams()
  return new URLSearchParams(window.location.search)
}

/** Deep link → the preset period that holds the day (fixture covers Okt–Nov 2026). */
function periodFor(date: string): Period | null {
  if (date >= PRESET_PERIODS.month.from && date <= PRESET_PERIODS.month.to)
    return "month"
  if (
    date >= PRESET_PERIODS["last-month"].from &&
    date <= PRESET_PERIODS["last-month"].to
  )
    return "last-month"
  return null
}

function initialDeepLink() {
  const search = readSearch()
  const employeeId = search.get("employee") ?? ""
  const date = search.get("date") ?? ""
  const known = INITIAL_EMPLOYEES.some(({ id }) => id === employeeId)
  const supportedDate =
    isValidCalendarDate(date) && date >= DATA_START && date <= TODAY
  if (!known)
    return {
      employeeId: "",
      date: "",
      period: null,
      dateUnsupported: false,
    }
  return {
    employeeId,
    date: supportedDate ? date : "",
    period: supportedDate ? periodFor(date) : null,
    dateUnsupported: Boolean(date) && !supportedDate,
  }
}

function RekapPreview() {
  const [simulation, setSimulationState] = useDevState<Simulation>(
    DEV_STATES,
    "berisi"
  )
  const [deepLink] = useState(initialDeepLink)
  const [supervisorCanView, setSupervisorCanView] = useState(true)
  const [correctionActor, setCorrectionActor] =
    useState<CorrectionActor>("owner")
  const [employees, setEmployees] = useState(INITIAL_EMPLOYEES)
  const [period, setPeriod] = useState<Period>(deepLink.period ?? "month")
  const [customRange, setCustomRange] = useState({
    from: "2026-11-01",
    to: "2026-11-25",
  })
  const [outlet, setOutlet] = useState("all")
  const [query, setQuery] = useState("")
  const [issuesOnly, setIssuesOnly] = useState(false)
  const [sort, setSort] = useState<SortState>({
    key: "name",
    direction: "ascending",
  })
  const [selectedId, setSelectedId] = useState(deepLink.employeeId)
  const [editing, setEditing] = useState<Editing>(null)
  const [scrollToDate, setScrollToDate] = useState(deepLink.date)
  const [evidenceTarget, setEvidenceTarget] = useState<EvidenceTarget>(null)
  const navigate = useNavigate()
  const [lastPayload, setLastPayload] = useState("")
  const { toast, show, dismiss, hold } = useBackofficeToast()

  function setSimulation(next: Simulation) {
    setSimulationState(next)
    setEditing(null)
  }

  const range =
    period === "custom"
      ? customRange
      : { from: PRESET_PERIODS[period].from, to: PRESET_PERIODS[period].to }
  const days = useMemo(
    () => daysBetween(range.from, range.to),
    [range.from, range.to]
  )

  const readOnly = simulation === "tidak-berwenang"
  const blocked = simulation === "gagal" || (readOnly && !supervisorCanView)
  const loading = simulation === "memuat"
  const ready = !loading && !blocked

  // Outlet scope drives the KPIs; search and the issue filter only narrow the table.
  const scoped = useMemo(() => {
    const source =
      simulation === "kosong"
        ? employees.map((employee) => ({ ...employee, sessions: [] }))
        : employees
    return source.filter(
      (employee) => outlet === "all" || employee.outletId === outlet
    )
  }, [employees, outlet, simulation])

  const totals = useMemo(
    () => teamTotals(scoped, range.from, range.to),
    [scoped, range.from, range.to]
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
        employeeTotals(employee, range.from, range.to).issues > 0
      )
    })
    return sortEmployees(filtered, sort, range.from, range.to)
  }, [scoped, query, issuesOnly, selectedId, sort, range.from, range.to])

  const hasAttendance = totals.days > 0
  const selected = ready
    ? rows.find((employee) => employee.id === selectedId)
    : undefined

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
        (employee) => employeeTotals(employee, range.from, range.to).issues > 0
      ),
      sort,
      range.from,
      range.to
    )
    const first = withIssues[0]
    if (!first) return
    setSelectedId(first.id)
    const firstIssue = first.sessions.find(
      (session) =>
        session.date >= range.from &&
        session.date <= range.to &&
        needsCheck(session)
    )
    setScrollToDate(firstIssue?.date ?? "")
  }

  function saveCorrection(
    employee: Employee,
    date: string,
    kind: CorrectionKind,
    input: CorrectionInput
  ) {
    const session = employee.sessions.find((item) => item.date === date)
    const previousSession = session ? { ...session } : undefined
    const previousPendingRecord = employee.pendingRecords?.find(
      (item) => item.date === date
    )
    const classification =
      correctionActor === "owner"
        ? "routine"
        : correctionClassification(employee.id, date, session, kind, input)
    const applies = correctionActor === "owner" || classification === "routine"
    const response: CorrectionResponse = {
      applied: applies,
      classification,
      request: {
        id: 9000 + (Date.now() % 1000),
        status: applies ? "approved" : "pending",
      },
    }
    const request =
      kind !== "record" && session
        ? {
            endpoint: `POST /management/attendance/sessions/${session.apiId}/corrections`,
            body: correctionPayload(
              session,
              input.checkIn,
              input.checkOut,
              input.reason,
              outletOf(employee.outletId).timezone,
              input.checkOutNextDay
            ),
            response: {
              status: applies ? 200 : 202,
              ...response,
              fixtureOnly: true,
              note: "Pratinjau fixture saja; tidak ada permintaan yang dikirim ke API.",
            },
          }
        : {
            endpoint: "POST /management/attendance/reconstructions",
            body: reconstructionPayload(
              employee,
              date,
              input.checkIn,
              input.checkOut,
              input.reason,
              input.checkOutNextDay
            ),
            response: {
              status: 201,
              ...response,
              fixtureOnly: true,
              note: "Pratinjau fixture saja; tidak ada permintaan yang dikirim ke API.",
            },
          }
    setLastPayload(JSON.stringify(request, null, 2))
    setEmployees((current) =>
      updateEmployee(current, employee.id, (item) =>
        applies
          ? applyCorrection(item, date, kind, input, correctionActor)
          : proposeCorrection(item, date, kind, input)
      )
    )
    const correctionId = previewCorrectionId(employee.id, date)
    const activityId = `owner-correction:${correctionId}`
    if (applies) {
      removePreviewCorrection(correctionId)
      if (correctionActor === "owner") {
        const changes = [
          {
            field: "Absen masuk",
            before: previousSession?.checkIn ?? "Belum ada",
            after: input.checkIn,
          },
          {
            field: "Absen keluar",
            before: previousSession?.checkOut ?? "Belum ada",
            after: input.checkOut,
          },
        ].filter(({ before, after }) => before !== after)
        const activity: PreviewActivityEvent = {
          id: activityId,
          type: "owner-correction",
          occurredAt: new Date().toISOString(),
          actorName: "Pemilik Contoh",
          employeeId: employee.id,
          employeeName: employee.name,
          outletId: employee.outletId,
          outletName: outletOf(employee.outletId).name,
          reason: input.reason,
          date: formatDay(date),
          changes,
        }
        upsertPreviewActivityEvent(activity)
      } else {
        removePreviewActivityEvent(activityId)
      }
    } else {
      removePreviewActivityEvent(activityId)
      const outlet = outletOf(employee.outletId)
      upsertPreviewCorrection({
        id: correctionId,
        employee: employee.name,
        employeeId: employee.id,
        outletId: employee.outletId,
        outlet: outlet.name,
        date: formatDay(date),
        sessionDate: date,
        correctionKind: kind,
        recordedIn: session?.checkIn ?? "—",
        recordedOut: session?.checkOut ?? "—",
        recordedEvidence:
          session?.evidence
            .filter((evidence) => evidenceAvailable(evidence))
            .map(({ type }) => type) ?? [],
        proposedIn: input.checkIn,
        proposedOut: input.checkOut,
        proposedOutNextDay: input.checkOutNextDay,
        reason: input.reason,
        requestedBy: "supervisor",
        status: "pending",
        finalized: false,
      })
    }
    setEditing(null)
    setScrollToDate(`${date}#${Date.now()}`)
    if (applies) {
      show(correctionActor === "owner" ? OWNER_UPDATED : SUPERVISOR_UPDATED, {
        onClick: () => {
          setEmployees((current) =>
            updateEmployee(current, employee.id, (item) =>
              restoreAppliedCorrection(
                item,
                date,
                previousSession,
                previousPendingRecord
              )
            )
          )
          if (correctionActor === "owner")
            removePreviewActivityEvent(activityId)
          show("Koreksi dibatalkan")
        },
      })
      return
    }
    // The row carries "Tetapkan di Perlu ditindak"; the toast offers the undo.
    show(SUPERVISOR_PENDING, {
      label: "Batalkan usulan",
      onClick: () => undoPending(employee, date),
    })
  }

  function openQueue() {
    navigate({
      to: "/dev-backoffice-perlu-ditindak",
      search: PERLU_DITINDAK_SEARCH,
    })
  }

  function undoPending(employee: Employee, date: string) {
    setEmployees((current) =>
      updateEmployee(current, employee.id, (item) =>
        withdrawProposal(item, date)
      )
    )
    removePreviewCorrection(previewCorrectionId(employee.id, date))
    show("Usulan koreksi dibatalkan")
  }

  // Fixture-only flag; the backend endpoint for "Tandai perlu dicek" is [BELUM PASTI].
  function toggleFlag(employee: Employee, date: string) {
    const flagged = employee.sessions.find(
      (item) => item.date === date
    )?.flagged
    setEmployees((current) =>
      updateEmployee(current, employee.id, (item) =>
        updateSession(item, date, (session) => ({
          ...session,
          flagged: !session.flagged,
        }))
      )
    )
    show(flagged ? "Tanda perlu dicek dihapus" : "Hari ditandai perlu dicek")
  }

  function adjustFromEvidence(employee: Employee, date: string) {
    const session = employee.sessions.find((item) => item.date === date)
    setEvidenceTarget(null)
    setEditing({
      date,
      kind: session && !session.checkOut ? "close" : "adjust",
    })
    setScrollToDate(`${date}#${Date.now()}`)
  }

  function downloadCsv() {
    const csv = rekapCsv(rows, range.from, range.to)
    const link = document.createElement("a")
    link.href = URL.createObjectURL(
      new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" })
    )
    link.download = `rekap-presensi-${range.from}-${range.to}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
    show(CSV_DOWNLOADED)
  }

  const filtersActive = query.trim() !== "" || outlet !== "all"

  return (
    <BackofficePreviewShell
      activeRoute="rekap"
      devControls={
        <DevStatePopover
          id="rekap-simulation"
          onChange={setSimulation}
          options={devStateOptions(DEV_STATES)}
          value={simulation}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="text-[12px] font-medium">Peran pratinjau</legend>
            <ToggleGroup
              aria-label="Peran pratinjau"
              onValueChange={(values) => {
                const next = values[0] as CorrectionActor | undefined
                if (next) setCorrectionActor(next)
              }}
              size="sm"
              spacing={0}
              value={[correctionActor]}
              variant="outline"
            >
              <ToggleGroupItem value="owner">Owner</ToggleGroupItem>
              <ToggleGroupItem value="supervisor">Supervisor</ToggleGroupItem>
            </ToggleGroup>
          </fieldset>
          <label className="flex items-center gap-2 text-[12px]">
            <Checkbox
              checked={supervisorCanView}
              onCheckedChange={(checked) => setSupervisorCanView(checked)}
            />
            Supervisor boleh melihat rekap
          </label>
          {lastPayload && (
            <details className="text-caption">
              <summary className="cursor-pointer">Payload terakhir</summary>
              <pre className="mt-1 max-h-40 overflow-auto rounded-[6px] bg-muted p-2 text-[10px] leading-snug">
                {lastPayload}
              </pre>
            </details>
          )}
        </DevStatePopover>
      }
    >
      <main className="flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-5 lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:overflow-hidden">
        <RekapHeader
          canDownload={ready && hasAttendance}
          onDownload={downloadCsv}
          showDownload={!readOnly && correctionActor === "owner"}
        />
        <RekapFilters
          disabled={!ready}
          onCustomRange={(from, to) => changePeriod("custom", { from, to })}
          onOutletChange={(value) => {
            setOutlet(value)
            setEditing(null)
          }}
          onPeriodChange={(value) => changePeriod(value)}
          onQueryChange={setQuery}
          outlet={outlet}
          outlets={OUTLETS.map(({ id, name }) => ({ id, name }))}
          period={period}
          query={query}
          range={range}
        />
        {deepLink.dateUnsupported && (
          <p className="-mt-3 text-caption text-warning-strong" role="status">
            Tanggal tautan tidak valid atau di luar data pratinjau. Menampilkan
            bulan ini.
          </p>
        )}
        <RekapKpis
          employeeCount={scoped.length}
          issuesOnly={issuesOnly && ready}
          loading={loading}
          onToggleIssues={toggleIssues}
          totals={totals}
          unavailable={blocked}
        />
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-12 gap-5">
          <Card
            aria-label="Kehadiran karyawan"
            className={`flex min-h-0 min-w-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 ${selected ? "col-span-6" : "col-span-12"}`}
            role="region"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3">
              <div className="flex min-w-0 items-baseline gap-2">
                <h2 className="text-label">Kehadiran karyawan</h2>
                <span className="truncate text-caption">
                  {formatRange(range.from, range.to)}
                  {issuesOnly && ready ? " · perlu dicek" : ""}
                </span>
                {readOnly && ready && (
                  <span className="flex items-center gap-1 text-caption">
                    <Lock aria-hidden="true" className="size-3" />
                    Hanya melihat
                  </span>
                )}
              </div>
              {ready && hasAttendance && !selected && <StripLegend />}
            </div>
            {loading ? (
              <div className="flex flex-col gap-3 p-5" role="status">
                <span className="sr-only">Memuat rekap…</span>
                {[0, 1, 2, 3, 4, 5].map((key) => (
                  <Skeleton
                    className="h-11 motion-reduce:animate-none"
                    key={key}
                  />
                ))}
              </div>
            ) : blocked ? (
              <div className="grid flex-1 place-items-center p-6 text-center">
                {simulation === "gagal" ? (
                  <div className="flex flex-col items-center gap-3">
                    <p className="text-label">
                      Rekap belum dapat dimuat. Coba lagi.
                    </p>
                    <Button
                      onClick={() => setSimulation("berisi")}
                      type="button"
                      variant="outline"
                    >
                      <RefreshCw aria-hidden="true" data-icon="inline-start" />
                      Coba lagi
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Lock
                      aria-hidden="true"
                      className="size-5 text-muted-foreground"
                    />
                    <p className="text-label">Rekap hanya dapat dibuka Owner</p>
                    <p className="max-w-sm text-caption">
                      Minta Owner memberi akses bila Supervisor perlu melihat
                      rekap.
                    </p>
                  </div>
                )}
              </div>
            ) : !hasAttendance ? (
              <div className="grid flex-1 place-items-center p-6 text-center">
                <div className="flex flex-col items-center gap-2">
                  <p className="text-subtitle">
                    Belum ada presensi di periode ini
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
                />
              </div>
            )}
          </Card>
          {selected && (
            <div className="col-span-6 min-h-0 min-w-0">
              <RekapDetail
                correctionActor={correctionActor}
                days={days}
                editing={editing}
                employee={selected}
                onCancelEdit={() => setEditing(null)}
                onClose={() => {
                  setSelectedId("")
                  setEditing(null)
                  document.getElementById(`rekap-row-${selected.id}`)?.focus()
                }}
                onEdit={(date, kind) => setEditing({ date, kind })}
                onOpenQueue={openQueue}
                onOpenEvidence={(date, type) =>
                  setEvidenceTarget({ date, type })
                }
                onSave={(date, kind, input) =>
                  saveCorrection(selected, date, kind, input)
                }
                onUndoPending={(date) => undoPending(selected, date)}
                readOnly={readOnly}
                scrollToDate={scrollToDate}
              />
              <EvidenceDialog
                employee={selected}
                onAdjust={(date) => adjustFromEvidence(selected, date)}
                onClose={() => setEvidenceTarget(null)}
                onToggleFlag={(date) => toggleFlag(selected, date)}
                readOnly={readOnly}
                target={evidenceTarget}
              />
            </div>
          )}
        </div>
      </main>
      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </BackofficePreviewShell>
  )
}

// Offline DEV preview: Absensi → Rekap + manager corrections. Fixture data only.
export const Route = createFileRoute("/dev-backoffice-rekap")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Rekap | HadirinAja" }] }),
  component: RekapPreview,
})
