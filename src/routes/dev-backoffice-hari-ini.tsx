import { createFileRoute, notFound } from "@tanstack/react-router"
import {
  AlertCircle,
  BarChart2,
  Check,
  Clock3,
  Menu,
  PieChart,
  ShieldAlert,
  X,
} from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/backoffice/empty-state"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

type PreviewMode =
  | "complete"
  | "empty"
  | "partial"
  | "loading"
  | "failed"
  | "unauthorized"

type StatusFilter = "all" | "working" | "finished"

type SessionFixture = {
  employee: string
  checkIn: string
  checkOut: string | null
}

type OutletFixture = {
  id: string
  name: string
  workDate: string
  timezone: string
  sessions: SessionFixture[]
}

const OUTLETS: OutletFixture[] = [
  {
    id: "jakarta",
    name: "Outlet Contoh Jakarta",
    workDate: "2026-11-24",
    timezone: "Asia/Jakarta",
    sessions: [
      { employee: "Karyawan Contoh 01", checkIn: "08:14", checkOut: null },
      { employee: "Karyawan Contoh 02", checkIn: "08:02", checkOut: "17:06" },
    ],
  },
  {
    id: "makassar",
    name: "Outlet Contoh Makassar",
    workDate: "2026-11-24",
    timezone: "Asia/Makassar",
    sessions: [
      { employee: "Karyawan Contoh 03", checkIn: "09:03", checkOut: null },
    ],
  },
  {
    id: "jayapura",
    name: "Outlet Contoh Jayapura",
    workDate: "2026-11-24",
    timezone: "Asia/Jayapura",
    sessions: [
      { employee: "Karyawan Contoh 04", checkIn: "08:35", checkOut: "16:58" },
    ],
  },
]

const PREVIEW_MODES: Array<{ value: PreviewMode; label: string }> = [
  { value: "complete", label: "Data lengkap" },
  { value: "empty", label: "Data lengkap, kosong" },
  { value: "partial", label: "Sebagian dimuat" },
  { value: "loading", label: "Memuat" },
  { value: "failed", label: "Gagal" },
  { value: "unauthorized", label: "Tidak berizin" },
]

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "working", label: "Sedang bekerja" },
  { value: "finished", label: "Sudah pulang" },
]

function dateLabel(workDate: string, timezone: string) {
  const date = new Date(`${workDate}T12:00:00Z`)
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: timezone,
  }).format(date)
}

function displayedOutlets(outletId: string): OutletFixture[] {
  return outletId === "all"
    ? OUTLETS
    : OUTLETS.filter((outlet) => outlet.id === outletId)
}

function sessionsForStatus(
  sessions: SessionFixture[],
  statusFilter: StatusFilter
) {
  if (statusFilter === "working") {
    return sessions.filter((session) => session.checkOut === null)
  }
  if (statusFilter === "finished") {
    return sessions.filter((session) => session.checkOut !== null)
  }
  return sessions
}

function sessionTime(workDate: string, time: string) {
  return `${workDate}T${time}:00`
}

function SessionRow({
  session,
  workDate,
}: {
  session: SessionFixture
  workDate: string
}) {
  const active = session.checkOut === null
  return (
    <li className="flex min-w-0 flex-col gap-2 border-t border-border py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
      <span className="min-w-0 text-body font-medium text-foreground">
        {session.employee}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={active ? "success" : "neutral"}>
          {active ? "Sedang bekerja" : "Sudah pulang"}
        </Badge>
        <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
          <Clock3 aria-hidden="true" className="size-3.5" />
          <time dateTime={sessionTime(workDate, session.checkIn)}>
            Masuk {session.checkIn.replace(":", ".")}
          </time>
          {session.checkOut ? (
            <>
              <span aria-hidden="true">·</span>
              <time dateTime={sessionTime(workDate, session.checkOut)}>
                Keluar {session.checkOut.replace(":", ".")}
              </time>
            </>
          ) : null}
        </span>
      </div>
    </li>
  )
}

function SessionRows({
  outlet,
  sessions,
}: {
  outlet: OutletFixture
  sessions: SessionFixture[]
}) {
  return sessions.map((session) => (
    <SessionRow
      key={`${outlet.id}-${session.employee}`}
      session={session}
      workDate={outlet.workDate}
    />
  ))
}

// Design rationale: ENERGY 2 / RHYTHM 2 / MOTION 1 follows the supplied dashboard's KPI row and 7/5 chart layout; its Inter type, indigo/teal palette, 14px cards and 64px header are reused, with clock/check/chart glyphs identifying session and chart roles.
function HariIniPreview() {
  const [outletId, setOutletId] = useState("all")
  const [mode, setMode] = useState<PreviewMode>("complete")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const outlets = displayedOutlets(outletId)
  const loadedOutlets =
    mode === "partial"
      ? outlets.filter((outlet) => outlet.id !== "jayapura")
      : outlets
  const allSessions =
    mode === "empty" ? [] : loadedOutlets.flatMap((outlet) => outlet.sessions)
  const sessions = sessionsForStatus(allSessions, statusFilter)
  const sessionsByOutlet = (outlet: OutletFixture) =>
    sessionsForStatus(
      mode === "empty" || (mode === "partial" && outlet.id === "jayapura")
        ? []
        : outlet.sessions,
      statusFilter
    )
  const working = sessions.filter((session) => session.checkOut === null).length
  const finished = sessions.length - working
  const maxOutletSessions = Math.max(
    1,
    ...loadedOutlets.map((outlet) => sessionsByOutlet(outlet).length)
  )
  const metricsAvailable = mode === "complete" && sessions.length > 0
  const clearFilters = () => {
    setOutletId("all")
    setStatusFilter("all")
  }
  const isPartialOutlet = (outlet: OutletFixture) =>
    mode === "partial" && outlet.id === "jayapura"

  return (
    <div
      className="flex min-h-screen overflow-x-hidden bg-[#F4F5F8] text-[#111827]"
      data-hari-ini-preview
    >
      {sidebarOpen ? (
        <button
          aria-label="Tutup navigasi"
          className="fixed inset-0 z-30 bg-gray-900/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          type="button"
        />
      ) : null}
      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] shrink-0 flex-col border-r border-[#E6E8EE] bg-white p-4 transition-transform duration-200 ease-out motion-reduce:transition-none lg:sticky lg:top-0 lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-6">
          <a
            className="flex items-center gap-2.5 text-[19px] font-bold tracking-tight text-[#111827] focus-visible:outline-2 focus-visible:outline-[#5347CE]"
            href="#hari-ini"
          >
            HadirinAja
          </a>
          <button
            aria-label="Tutup navigasi"
            className="grid size-11 place-items-center rounded-[7px] border border-[#E6E8EE] text-[#6B7280] hover:bg-[#F9FAFB] focus-visible:outline-2 focus-visible:outline-[#5347CE] lg:hidden"
            onClick={() => setSidebarOpen(false)}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6B7280]">
          Presensi
        </div>
        <nav aria-label="Presensi" className="flex flex-col gap-1">
          <a
            aria-current="page"
            className="flex min-h-11 items-center gap-2.5 rounded-[8px] bg-[#F4F5F8] px-2.5 py-2 text-[13px] font-medium text-[#111827]"
            href="#hari-ini"
            onClick={() => setSidebarOpen(false)}
          >
            <Clock3 aria-hidden="true" className="size-4 text-[#5347CE]" />
            Hari ini
          </a>
        </nav>
        <div className="mt-auto border-t border-[#E6E8EE] pt-4 text-[11px] text-[#6B7280]">
          Organisasi Contoh
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E6E8EE] bg-white px-4 sm:px-6">
          <button
            aria-expanded={sidebarOpen}
            aria-label="Buka navigasi"
            className="grid size-11 place-items-center rounded-[8px] border border-[#E6E8EE] text-[#6B7280] hover:bg-[#F4F5F8] focus-visible:outline-2 focus-visible:outline-[#5347CE] lg:hidden"
            onClick={() => setSidebarOpen(true)}
            type="button"
          >
            <Menu aria-hidden="true" className="size-4" />
          </button>
          <p className="hidden flex-1 text-[13px] font-medium text-[#6B7280] lg:block">
            Organisasi Contoh
          </p>
          <p className="truncate text-[13px] font-semibold text-[#111827] lg:hidden">
            HadirinAja
          </p>
        </header>

        <main
          className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-4 sm:p-6"
          id="hari-ini"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] sm:text-[24px]">
              Hari ini
            </h1>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <div className="flex min-w-0 flex-col gap-1">
                <label
                  className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6B7280]"
                  htmlFor="outlet-filter"
                >
                  Outlet
                </label>
                <select
                  className="h-11 min-w-0 rounded-[8px] border border-[#E6E8EE] bg-white px-2.5 text-[12px] font-medium shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] focus-visible:outline-2 focus-visible:outline-[#5347CE] sm:h-8"
                  id="outlet-filter"
                  onChange={(event) => setOutletId(event.target.value)}
                  value={outletId}
                >
                  <option value="all">Semua Outlet</option>
                  {OUTLETS.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <label
                  className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6B7280]"
                  htmlFor="status-filter"
                >
                  Status sesi
                </label>
                <select
                  className="h-11 min-w-0 rounded-[8px] border border-[#E6E8EE] bg-white px-2.5 text-[12px] font-medium shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] focus-visible:outline-2 focus-visible:outline-[#5347CE] sm:h-8"
                  id="status-filter"
                  onChange={(event) =>
                    setStatusFilter(event.target.value as StatusFilter)
                  }
                  value={statusFilter}
                >
                  {STATUS_FILTERS.map((filter) => (
                    <option key={filter.value} value={filter.value}>
                      {filter.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1">
                <label
                  className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6B7280]"
                  htmlFor="preview-state"
                >
                  Keadaan pratinjau
                </label>
                <select
                  className="h-11 min-w-0 rounded-[8px] border border-[#E6E8EE] bg-white px-2.5 text-[12px] font-medium shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] focus-visible:outline-2 focus-visible:outline-[#5347CE] sm:h-8"
                  id="preview-state"
                  onChange={(event) => {
                    setMode(event.target.value as PreviewMode)
                    setStatusFilter("all")
                  }}
                  value={mode}
                >
                  {PREVIEW_MODES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              {outletId !== "all" || statusFilter !== "all" ? (
                <Button
                  className="col-span-2 h-11 rounded-[8px] border-[#E6E8EE] px-3 text-[12px] sm:col-span-1 sm:h-8"
                  onClick={clearFilters}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Atur ulang
                </Button>
              ) : null}
            </div>
          </div>

          {mode === "loading" ? (
            <section
              aria-busy="true"
              aria-label="Memuat catatan sesi"
              className="flex flex-col gap-3"
            >
              <Skeleton className="h-28 rounded-[14px]" />
              <Skeleton className="h-[360px] rounded-[14px]" />
              <span className="sr-only">Memuat catatan sesi.</span>
            </section>
          ) : mode === "failed" ? (
            <EmptyState
              action={
                <Button
                  className="min-h-11 rounded-[8px]"
                  onClick={() => setMode("complete")}
                  size="sm"
                  type="button"
                >
                  Coba lagi
                </Button>
              }
              description="Catatan sesi tidak dapat dimuat."
              icon={AlertCircle}
              title="Gagal memuat catatan sesi"
              tone="error"
            />
          ) : mode === "unauthorized" ? (
            <EmptyState
              description="Akses ke catatan sesi tidak tersedia."
              icon={ShieldAlert}
              title="Tidak berizin"
            />
          ) : (
            <>
              {mode === "partial" ? (
                <Alert role="status" variant="warning">
                  <AlertTitle>Data belum lengkap</AlertTitle>
                  <AlertDescription>
                    Catatan Outlet yang belum dimuat dapat dicoba kembali.
                  </AlertDescription>
                </Alert>
              ) : null}

              {metricsAvailable ? (
                <section
                  aria-label="Ringkasan sesi"
                  className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5"
                >
                  <article className="rounded-[14px] border border-[#E6E8EE] bg-white p-5 shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] transition-[border-color,box-shadow] duration-150 ease-out hover:border-[#D5D9E4] motion-reduce:transition-none">
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[13px] font-medium text-[#6B7280]">
                        <Clock3
                          aria-hidden="true"
                          className="size-4 text-[#9CA3AF]"
                        />
                        <span>Sedang bekerja</span>
                      </div>
                    </div>
                    <p className="text-[26px] leading-tight font-bold tracking-tight tabular-nums sm:text-[28px]">
                      {working}
                    </p>
                  </article>
                  <article className="rounded-[14px] border border-[#E6E8EE] bg-white p-5 shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] transition-[border-color,box-shadow] duration-150 ease-out hover:border-[#D5D9E4] motion-reduce:transition-none">
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[13px] font-medium text-[#6B7280]">
                        <Check
                          aria-hidden="true"
                          className="size-4 text-[#9CA3AF]"
                        />
                        <span>Sudah pulang</span>
                      </div>
                    </div>
                    <p className="text-[26px] leading-tight font-bold tracking-tight tabular-nums sm:text-[28px]">
                      {finished}
                    </p>
                  </article>
                  <article className="rounded-[14px] border border-[#E6E8EE] bg-white p-5 shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] transition-[border-color,box-shadow] duration-150 ease-out hover:border-[#D5D9E4] motion-reduce:transition-none">
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[13px] font-medium text-[#6B7280]">
                        <span>Total sesi</span>
                      </div>
                    </div>
                    <p className="text-[26px] leading-tight font-bold tracking-tight tabular-nums sm:text-[28px]">
                      {sessions.length}
                    </p>
                  </article>
                </section>
              ) : null}

              {mode === "complete" && sessions.length > 0 ? (
                <>
                  <section className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
                    <article className="flex min-w-0 flex-col justify-between rounded-[14px] border border-[#E6E8EE] bg-white p-5 shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] transition-[border-color,box-shadow] duration-150 ease-out hover:border-[#D5D9E4] motion-reduce:transition-none lg:col-span-7">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h2 className="flex items-center gap-2 text-[14px] font-medium text-[#111827]">
                          <BarChart2
                            aria-hidden="true"
                            className="size-4 text-[#6B7280]"
                          />
                          Sesi per Outlet
                        </h2>
                        <span className="text-[11px] text-[#6B7280]">
                          {dateLabel(
                            outlets[0]?.workDate ?? "2026-11-24",
                            outlets[0]?.timezone ?? "Asia/Jakarta"
                          )}
                        </span>
                      </div>
                      <div
                        aria-label="Jumlah sesi menurut Outlet"
                        className="grid h-[220px] grid-cols-3 items-end gap-3 pt-6 sm:gap-6"
                        role="group"
                      >
                        {outlets.map((outlet) => {
                          const outletSessions = sessionsByOutlet(outlet)
                          const outletWorking = outletSessions.filter(
                            (session) => session.checkOut === null
                          ).length
                          const outletFinished =
                            outletSessions.length - outletWorking
                          const scale = (154 / maxOutletSessions) * 1
                          return (
                            <button
                              aria-label={`${outlet.name}: ${outletSessions.length} sesi`}
                              aria-pressed={outletId === outlet.id}
                              className="group flex h-full min-w-0 flex-col items-center justify-end rounded-[8px] focus-visible:outline-2 focus-visible:outline-[#5347CE] aria-pressed:bg-[#F9FAFB] aria-pressed:ring-2 aria-pressed:ring-[#5347CE]/20"
                              key={outlet.id}
                              onClick={() =>
                                setOutletId(
                                  outletId === outlet.id ? "all" : outlet.id
                                )
                              }
                              type="button"
                            >
                              <span className="mb-1.5 text-[11px] font-semibold tabular-nums text-[#111827]">
                                {outletSessions.length}
                              </span>
                              <span className="flex w-full max-w-[54px] flex-col-reverse gap-[2px]">
                                {outletFinished > 0 ? (
                                  <span
                                    className="rounded-[3px] bg-[#5347CE]"
                                    style={{
                                      height: `${Math.max(8, outletFinished * scale)}px`,
                                    }}
                                  />
                                ) : null}
                                {outletWorking > 0 ? (
                                  <span
                                    className="rounded-[3px] bg-[#16C8C7]"
                                    style={{
                                      height: `${Math.max(8, outletWorking * scale)}px`,
                                    }}
                                  />
                                ) : null}
                              </span>
                              <span className="mt-2.5 max-w-full truncate text-[11px] font-medium text-[#6B7280] group-aria-pressed:font-semibold group-aria-pressed:text-[#111827]">
                                {outlet.name.replace("Outlet Contoh ", "")}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-4 border-t border-transparent pt-3 text-[11px] text-[#6B7280]">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2 rounded-[2px] bg-[#16C8C7]" />
                          Sedang bekerja
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2 rounded-[2px] bg-[#5347CE]" />
                          Sudah pulang
                        </span>
                      </div>
                    </article>

                    <article className="flex min-w-0 flex-col justify-between rounded-[14px] border border-[#E6E8EE] bg-white p-5 shadow-[0_1px_2px_0_rgba(17,24,39,0.03)] transition-[border-color,box-shadow] duration-150 ease-out hover:border-[#D5D9E4] motion-reduce:transition-none lg:col-span-5">
                      <div>
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h2 className="flex items-center gap-2 text-[14px] font-medium text-[#111827]">
                            <PieChart
                              aria-hidden="true"
                              className="size-4 text-[#6B7280]"
                            />
                            Status sesi
                          </h2>
                        </div>
                        <div className="mb-4 grid grid-cols-2 gap-3">
                          <button
                            aria-pressed={statusFilter === "working"}
                            className="min-h-11 rounded-[7px] text-left focus-visible:outline-2 focus-visible:outline-[#5347CE] aria-pressed:bg-[#F4F5F8] aria-pressed:text-[#5347CE]"
                            onClick={() =>
                              setStatusFilter(
                                statusFilter === "working" ? "all" : "working"
                              )
                            }
                            type="button"
                          >
                            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                              <span className="h-3 w-[3px] rounded-full bg-[#16C8C7]" />
                              Sedang bekerja
                            </span>
                            <span className="text-[16px] font-bold tabular-nums sm:text-[17px]">
                              {working}
                            </span>
                          </button>
                          <button
                            aria-pressed={statusFilter === "finished"}
                            className="min-h-11 rounded-[7px] text-left focus-visible:outline-2 focus-visible:outline-[#5347CE] aria-pressed:bg-[#F4F5F8] aria-pressed:text-[#5347CE]"
                            onClick={() =>
                              setStatusFilter(
                                statusFilter === "finished" ? "all" : "finished"
                              )
                            }
                            type="button"
                          >
                            <span className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                              <span className="h-3 w-[3px] rounded-full bg-[#5347CE]" />
                              Sudah pulang
                            </span>
                            <span className="text-[16px] font-bold tabular-nums sm:text-[17px]">
                              {finished}
                            </span>
                          </button>
                        </div>
                      </div>
                      <div className="flex items-end justify-center pt-2">
                        <svg
                          aria-label={`Status sesi, ${working} sedang bekerja dan ${finished} sudah pulang`}
                          className="h-auto w-full max-w-[270px]"
                          role="img"
                          viewBox="0 0 280 145"
                        >
                          <path
                            d="M 32 135 A 108 108 0 0 1 248 135"
                            fill="none"
                            pathLength="100"
                            stroke="#E6E8EE"
                            strokeWidth="26"
                          />
                          <path
                            d="M 32 135 A 108 108 0 0 1 248 135"
                            fill="none"
                            pathLength="100"
                            stroke="#16C8C7"
                            strokeDasharray={`${sessions.length ? (working / sessions.length) * 100 : 0} 100`}
                            strokeWidth="26"
                          />
                          <path
                            d="M 32 135 A 108 108 0 0 1 248 135"
                            fill="none"
                            pathLength="100"
                            stroke="#5347CE"
                            strokeDasharray={`${sessions.length ? (finished / sessions.length) * 100 : 0} 100`}
                            strokeDashoffset={`${sessions.length ? -(working / sessions.length) * 100 : 0}`}
                            strokeWidth="26"
                          />
                        </svg>
                      </div>
                    </article>
                  </section>

                  <article className="rounded-[14px] border border-[#E6E8EE] bg-white p-5 shadow-[0_1px_2px_0_rgba(17,24,39,0.03)]">
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-[14px] font-medium text-[#111827]">
                        <Clock3
                          aria-hidden="true"
                          className="size-4 text-[#6B7280]"
                        />
                        Catatan sesi
                      </h2>
                      {outletId !== "all" ? (
                        <button
                          className="min-h-11 px-2 text-[12px] font-semibold text-[#5347CE] hover:text-[#4338CA] focus-visible:outline-2 focus-visible:outline-[#5347CE]"
                          onClick={() => setOutletId("all")}
                          type="button"
                        >
                          Semua Outlet
                        </button>
                      ) : null}
                    </div>
                    {sessions.length === 0 ? (
                      <EmptyState
                        action={
                          <Button
                            className="min-h-11 rounded-[8px]"
                            onClick={clearFilters}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Atur ulang
                          </Button>
                        }
                        description="Tidak ada sesi yang cocok dengan filter."
                        icon={Clock3}
                        title="Tidak ada catatan sesi"
                      />
                    ) : (
                      <div className="flex flex-col">
                        {outlets.map((outlet) => {
                          const outletSessions = sessionsByOutlet(outlet)
                          if (isPartialOutlet(outlet)) {
                            return (
                              <section
                                aria-label={outlet.name}
                                className="border-t border-[#E6E8EE] py-3 first:border-t-0"
                                key={outlet.id}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h3 className="text-[13px] font-medium">
                                    {outlet.name}
                                  </h3>
                                  <Button
                                    className="min-h-11 rounded-[8px] text-[12px] sm:h-8"
                                    onClick={() => setMode("complete")}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                  >
                                    Coba lagi
                                  </Button>
                                </div>
                              </section>
                            )
                          }
                          if (outletSessions.length === 0) return null
                          return (
                            <section
                              aria-label={outlet.name}
                              className="border-t border-[#E6E8EE] py-3 first:border-t-0"
                              key={outlet.id}
                            >
                              <header className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                                <h3 className="text-[13px] font-medium">
                                  {outlet.name}
                                </h3>
                                <span className="text-[11px] text-[#6B7280]">
                                  {dateLabel(outlet.workDate, outlet.timezone)}
                                </span>
                              </header>
                              <ul aria-label={`Catatan sesi ${outlet.name}`}>
                                <SessionRows
                                  outlet={outlet}
                                  sessions={outletSessions}
                                />
                              </ul>
                            </section>
                          )
                        })}
                      </div>
                    )}
                  </article>
                </>
              ) : mode === "partial" ||
                mode === "empty" ||
                mode === "complete" ? (
                <article className="rounded-[14px] border border-[#E6E8EE] bg-white p-5 shadow-[0_1px_2px_0_rgba(17,24,39,0.03)]">
                  <h2 className="mb-4 text-[14px] font-medium">Catatan sesi</h2>
                  {mode === "empty" ? (
                    <EmptyState
                      description="Belum ada sesi pada tanggal kerja ini."
                      icon={Clock3}
                      title="Tidak ada catatan sesi"
                    />
                  ) : mode === "complete" ? (
                    <EmptyState
                      action={
                        <Button
                          className="min-h-11 rounded-[8px]"
                          onClick={clearFilters}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Atur ulang
                        </Button>
                      }
                      description="Tidak ada sesi yang cocok dengan filter."
                      icon={Clock3}
                      title="Tidak ada catatan sesi"
                    />
                  ) : (
                    <div className="flex flex-col">
                      {outlets.map((outlet) =>
                        isPartialOutlet(outlet) ? (
                          <section
                            aria-label={outlet.name}
                            className="border-t border-[#E6E8EE] py-3 first:border-t-0"
                            key={outlet.id}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-[13px] font-medium">
                                {outlet.name}
                              </h3>
                              <Button
                                className="min-h-11 rounded-[8px] text-[12px] sm:h-8"
                                onClick={() => setMode("complete")}
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                Coba lagi
                              </Button>
                            </div>
                          </section>
                        ) : (
                          <section
                            aria-label={outlet.name}
                            className="border-t border-[#E6E8EE] py-3 first:border-t-0"
                            key={outlet.id}
                          >
                            <h3 className="mb-1 text-[13px] font-medium">
                              {outlet.name}
                            </h3>
                            <ul aria-label={`Catatan sesi ${outlet.name}`}>
                              <SessionRows
                                outlet={outlet}
                                sessions={outlet.sessions}
                              />
                            </ul>
                          </section>
                        )
                      )}
                    </div>
                  )}
                </article>
              ) : null}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export const Route = createFileRoute("/dev-backoffice-hari-ini")({
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({
    meta: [{ title: "Pratinjau Absensi Hari ini | HadirinAja" }],
  }),
  component: HariIniPreview,
})
