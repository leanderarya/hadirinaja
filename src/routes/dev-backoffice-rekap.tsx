import { createFileRoute, notFound } from "@tanstack/react-router"
import { Lock, RefreshCw } from "lucide-react"
import { useMemo, useState } from "react"
import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import type {
  CorrectionInput,
  CorrectionKind,
} from "./dev-backoffice-rekap/-correction-form"
import {
  correctionPayload,
  dayStatus,
  daysBetween,
  type Employee,
  employeeTotals,
  formatRange,
  INITIAL_EMPLOYEES,
  type Period,
  PRESET_PERIODS,
  reconstructionPayload,
  rekapCsv,
  type Session,
  teamTotals,
} from "./dev-backoffice-rekap/-data"
import { type Editing, RekapDetail } from "./dev-backoffice-rekap/-detail"
import { RekapKpis } from "./dev-backoffice-rekap/-kpi"
import {
  nextSort,
  RekapTable,
  type SortState,
  StripLegend,
  sortEmployees,
} from "./dev-backoffice-rekap/-table"
import { Toast, useToast } from "./dev-backoffice-rekap/-toast"
import { RekapFilters, RekapHeader } from "./dev-backoffice-rekap/-toolbar"

export type Simulation =
  | "berisi"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"

const SIMULATIONS: { id: Simulation; label: string }[] = [
  { id: "berisi", label: "Berisi" },
  { id: "memuat", label: "Memuat" },
  { id: "kosong", label: "Kosong" },
  { id: "gagal", label: "Gagal" },
  { id: "tidak-berwenang", label: "Tidak berwenang (Supervisor)" },
]

export const OWNER_UPDATED = "Catatan presensi diperbarui oleh Owner"

/**
 * Route-local reduced-motion guard (runtime): every animated element in this
 * preview carries `data-rekap-motion`, including tooltip-free containers.
 */
const REDUCED_MOTION_CSS =
  "@media (prefers-reduced-motion: reduce){[data-rekap-motion]{animation:none!important;transition:none!important}}"

function readSimulation(): Simulation {
  if (typeof window === "undefined") return "berisi"
  const value = new URLSearchParams(window.location.search).get("state")
  return SIMULATIONS.some(({ id }) => id === value)
    ? (value as Simulation)
    : "berisi"
}

function applyCorrection(
  employees: Employee[],
  employeeId: string,
  date: string,
  kind: CorrectionKind,
  input: CorrectionInput
) {
  return employees.map((employee) => {
    if (employee.id !== employeeId) return employee
    const existing = employee.sessions.find((item) => item.date === date)
    const ownerCorrection = { kind, reason: input.reason }
    const updated: Session =
      kind === "close" && existing
        ? { ...existing, checkOut: input.checkOut, ownerCorrection }
        : {
            id: `${employee.id}-${date}`,
            date,
            checkIn: input.checkIn,
            checkOut: input.checkOut,
            ownerCorrection,
          }
    return {
      ...employee,
      sessions: [
        ...employee.sessions.filter((item) => item.date !== date),
        updated,
      ].sort((a, b) => a.date.localeCompare(b.date)),
    }
  })
}

function RekapPreview() {
  const [simulation, setSimulationState] = useState<Simulation>(readSimulation)
  const [supervisorCanView, setSupervisorCanView] = useState(true)
  const [employees, setEmployees] = useState(INITIAL_EMPLOYEES)
  const [period, setPeriod] = useState<Period>("month")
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
  const [selectedId, setSelectedId] = useState("")
  const [editing, setEditing] = useState<Editing>(null)
  const [scrollToDate, setScrollToDate] = useState("")
  const [lastPayload, setLastPayload] = useState("")
  const { toast, show, dismiss } = useToast()

  function setSimulation(next: Simulation) {
    setSimulationState(next)
    setEditing(null)
    const url = new URL(window.location.href)
    if (next === "berisi") url.searchParams.delete("state")
    else url.searchParams.set("state", next)
    window.history.replaceState({}, "", url)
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
        dayStatus(session, session.date) === "missing-checkout"
    )
    setScrollToDate(firstIssue?.date ?? "")
  }

  function saveCorrection(
    employee: Employee,
    date: string,
    kind: CorrectionKind,
    input: CorrectionInput
  ) {
    const snapshot = employees
    const session = employee.sessions.find((item) => item.date === date)
    const payload =
      kind === "close" && session
        ? {
            endpoint: `POST /management/attendance/sessions/${session.id}/corrections`,
            body: correctionPayload(session, input.checkOut, input.reason),
          }
        : {
            endpoint: "POST /management/attendance/reconstructions",
            body: reconstructionPayload(
              employee,
              date,
              input.checkIn,
              input.checkOut,
              input.reason
            ),
          }
    setLastPayload(JSON.stringify(payload, null, 2))
    setEmployees((current) =>
      applyCorrection(current, employee.id, date, kind, input)
    )
    setEditing(null)
    setScrollToDate(`${date}#${Date.now()}`)
    show(OWNER_UPDATED, () => {
      setEmployees(snapshot)
      show("Koreksi dibatalkan")
    })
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
  }

  const filtersActive = query.trim() !== "" || outlet !== "all"

  return (
    <BackofficePreviewShell
      activeRoute="rekap"
      popover={
        <div className="flex w-60 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p className="text-label">Pratinjau DEV</p>
            <p className="text-caption">
              Data contoh offline. Tidak ada data produksi.
            </p>
          </div>
          <label className="flex flex-col gap-1" htmlFor="rekap-simulation">
            <span className="text-caption">Keadaan halaman</span>
            <NativeSelect
              className="w-full"
              id="rekap-simulation"
              onChange={(event) =>
                setSimulation(event.target.value as Simulation)
              }
              value={simulation}
            >
              {SIMULATIONS.map(({ id, label }) => (
                <NativeSelectOption key={id} value={id}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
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
        </div>
      }
    >
      <style>{REDUCED_MOTION_CSS}</style>
      <main className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-5 lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:overflow-hidden">
        <RekapHeader
          canDownload={ready && hasAttendance}
          onDownload={downloadCsv}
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
          period={period}
          query={query}
          range={range}
        />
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
            className={`flex min-h-0 min-w-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 ${selected ? "col-span-7" : "col-span-12"}`}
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
            <div className="col-span-5 min-h-0 min-w-0">
              <RekapDetail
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
                onSave={(date, kind, input) =>
                  saveCorrection(selected, date, kind, input)
                }
                readOnly={readOnly}
                scrollToDate={scrollToDate}
              />
            </div>
          )}
        </div>
      </main>
      <Toast onDismiss={dismiss} toast={toast} />
    </BackofficePreviewShell>
  )
}

// Offline DEV preview: Absensi → Rekap + Owner administrative corrections. Fixture data only.
export const Route = createFileRoute("/dev-backoffice-rekap")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({ meta: [{ title: "Pratinjau Rekap | HadirinAja" }] }),
  component: RekapPreview,
})
