import { createFileRoute, notFound } from "@tanstack/react-router"
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  ListFilter,
  ShieldAlert,
} from "lucide-react"
import { useState } from "react"
import { EmptyState } from "@/components/backoffice/empty-state"
import { PageHeader } from "@/components/backoffice/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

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

function sessionsForOutlet(
  outlet: OutletFixture,
  mode: PreviewMode
): SessionFixture[] {
  return mode === "empty" ? [] : outlet.sessions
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

function MetricCard({
  caption,
  icon: Icon,
  label,
  value,
}: {
  caption: string
  icon: typeof Clock3
  label: string
  value: number
}) {
  return (
    <Card className="gap-2">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
          <CardTitle aria-level={2} className="text-label" role="heading">
            {label}
          </CardTitle>
        </div>
        <span className="text-caption text-muted-foreground">sesi</span>
      </CardHeader>
      <CardContent>
        <p className="text-display tabular-nums">{value}</p>
        <CardDescription className="mt-1">{caption}</CardDescription>
      </CardContent>
    </Card>
  )
}

function OutletMetricRow({
  outlet,
  selected,
  statusFilter,
  onSelect,
}: {
  outlet: OutletFixture
  selected: boolean
  statusFilter: StatusFilter
  onSelect: (outletId: string) => void
}) {
  const sessions = outlet.sessions
  const working = sessions.filter((session) => session.checkOut === null).length
  const finished = sessions.length - working
  const scale = Math.max(
    1,
    ...displayedOutlets("all").map((item) => item.sessions.length)
  )

  return (
    <button
      aria-label={`Filter ${outlet.name}: ${working} sesi sedang bekerja, ${finished} sesi sudah pulang`}
      aria-pressed={selected}
      className="group/outlet-metric flex w-full min-w-0 flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-left outline-none transition-[border-color,background-color] duration-150 ease-out hover:border-border-hover focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary/40 aria-pressed:bg-secondary/60 aria-pressed:font-semibold motion-reduce:transition-none nexus:motion-reduce:transition-none"
      onClick={() => onSelect(selected ? "all" : outlet.id)}
      type="button"
    >
      <span className="flex min-w-0 items-baseline justify-between gap-2">
        <span className="truncate text-body font-medium text-foreground">
          {outlet.name}
        </span>
        <span className="shrink-0 text-caption tabular-nums text-muted-foreground">
          {sessions.length} sesi
        </span>
      </span>
      <span
        aria-hidden="true"
        className="flex h-2.5 w-full overflow-hidden rounded-[3px] bg-chart-track"
      >
        <span
          className={`h-full bg-chart-1 transition-[width,opacity] duration-150 ease-out motion-reduce:transition-none ${statusFilter === "finished" ? "opacity-40" : "opacity-100"}`}
          style={{ width: `${(working / scale) * 100}%` }}
        />
        <span
          className={`h-full bg-chart-4 transition-[width,opacity] duration-150 ease-out motion-reduce:transition-none ${statusFilter === "working" ? "opacity-40" : "opacity-100"}`}
          style={{ width: `${(finished / scale) * 100}%` }}
        />
      </span>
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2 rounded-[2px] bg-chart-1"
          />
          {working} sedang bekerja
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2 rounded-[2px] bg-chart-4"
          />
          {finished} sudah pulang
        </span>
      </span>
    </button>
  )
}

function OutletCard({
  outlet,
  mode,
  sessions,
  statusFilter,
  onRetry,
}: {
  outlet: OutletFixture
  mode: PreviewMode
  sessions: SessionFixture[]
  statusFilter: StatusFilter
  onRetry: () => void
}) {
  const unavailable = mode === "partial" && outlet.id === "jayapura"
  const hasStatusFilter = statusFilter !== "all"

  return (
    <section
      aria-label={outlet.name}
      className="min-w-0 border-t border-border pt-4 first:border-t-0 first:pt-0"
      data-outlet-id={outlet.id}
    >
      <header className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-lead font-medium text-foreground">{outlet.name}</h3>
        <p className="text-caption text-muted-foreground">
          {dateLabel(outlet.workDate, outlet.timezone)} · {outlet.timezone}
        </p>
      </header>
      {unavailable ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warning-soft px-3 py-2.5">
          <p className="text-body text-warning-strong">
            Catatan sesi Outlet ini belum dapat dimuat.
          </p>
          <Button
            className="min-h-11 motion-reduce:transition-none nexus:motion-reduce:transition-none md:min-h-0"
            onClick={onRetry}
            size="sm"
            type="button"
            variant="outline"
          >
            Coba lagi
          </Button>
        </div>
      ) : sessions.length ? (
        <ul
          aria-label={`Catatan sesi ${outlet.name}`}
          className="mt-2"
          data-status-filter={statusFilter}
        >
          {sessions.map((session) => (
            <SessionRow
              key={session.employee}
              session={session}
              workDate={outlet.workDate}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-lg bg-surface-wash px-3 py-2.5 text-body text-muted-foreground">
          {hasStatusFilter && mode !== "empty"
            ? "Tidak ada sesi untuk status yang dipilih di Outlet ini."
            : "Belum ada catatan sesi presensi untuk Outlet ini pada tanggal kerja tersebut."}
        </p>
      )}
    </section>
  )
}

function LoadingGroups({ outlets }: { outlets: OutletFixture[] }) {
  return (
    <section
      aria-busy="true"
      aria-label="Memuat catatan sesi contoh"
      className="grid min-w-0 gap-4"
    >
      {outlets.map((outlet) => (
        <Card key={outlet.id}>
          <CardHeader>
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </CardContent>
        </Card>
      ))}
      <span className="sr-only">Memuat catatan sesi contoh.</span>
    </section>
  )
}

// Design rationale: ENERGY 2 / RHYTHM 2 / MOTION 1 uses the reference's KPI and chart-plus-records hierarchy; indigo and teal distinguish session states, relevant clock/check/filter icons clarify meaning, and restrained transitions track filter changes.
function HariIniPreview() {
  const [outletId, setOutletId] = useState("all")
  const [mode, setMode] = useState<PreviewMode>("complete")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const outlets = displayedOutlets(outletId)
  const allScopedSessions = outlets.flatMap((outlet) =>
    sessionsForOutlet(outlet, mode)
  )
  const visibleSessions = sessionsForStatus(allScopedSessions, statusFilter)
  const metricsAvailable = mode === "complete" && allScopedSessions.length > 0
  const workingCount = allScopedSessions.filter(
    (session) => session.checkOut === null
  ).length
  const finishedCount = allScopedSessions.length - workingCount
  const clearFilters = () => {
    setOutletId("all")
    setStatusFilter("all")
  }

  return (
    <div className="min-h-screen bg-canvas" data-hari-ini-preview>
      <main className="min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-4 sm:px-6">
          <p className="text-lead font-semibold text-foreground">HadirinAja</p>
          <p className="truncate text-label text-muted-foreground">
            Organisasi Contoh
          </p>
        </header>
        <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 p-4 md:p-6">
          <PageHeader
            actions={<Badge variant="info">Pratinjau offline</Badge>}
            className="[&>div>p]:text-foreground"
            description="Sesi presensi menurut tanggal kerja lokal tiap Outlet."
            title="Hari ini"
          />

          <Card className="gap-3" size="sm">
            <CardContent className="flex min-w-0 flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 md:flex md:items-end">
                <label className="flex min-w-0 flex-col gap-1.5 text-label">
                  Outlet
                  <NativeSelect
                    aria-label="Filter Outlet"
                    className="w-full md:w-72 [&>select]:min-h-11 md:[&>select]:min-h-0"
                    onChange={(event) => setOutletId(event.target.value)}
                    value={outletId}
                  >
                    <NativeSelectOption value="all">
                      Semua Outlet
                    </NativeSelectOption>
                    {OUTLETS.map((outlet) => (
                      <NativeSelectOption key={outlet.id} value={outlet.id}>
                        {outlet.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </label>
                <label className="flex min-w-0 flex-col gap-1.5 text-label">
                  Keadaan pratinjau
                  <NativeSelect
                    aria-label="Keadaan pratinjau"
                    className="w-full md:w-52 [&>select]:min-h-11 md:[&>select]:min-h-0"
                    onChange={(event) => {
                      setMode(event.target.value as PreviewMode)
                      setStatusFilter("all")
                    }}
                    value={mode}
                  >
                    {PREVIEW_MODES.map((option) => (
                      <NativeSelectOption
                        key={option.value}
                        value={option.value}
                      >
                        {option.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </label>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-label">Status sesi</span>
                <ToggleGroup
                  aria-label="Filter status sesi"
                  className="w-full md:w-auto"
                  onValueChange={(value) => {
                    if (value[0]) setStatusFilter(value[0] as StatusFilter)
                  }}
                  size="sm"
                  spacing={0}
                  value={[statusFilter]}
                  variant="outline"
                >
                  {STATUS_FILTERS.map((filter) => (
                    <ToggleGroupItem
                      className="min-w-0 min-h-11 flex-1 px-2 text-[11px] aria-pressed:font-semibold motion-reduce:transition-none nexus:motion-reduce:transition-none md:min-h-0 md:flex-none"
                      key={filter.value}
                      value={filter.value}
                    >
                      {filter.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              {outletId !== "all" || statusFilter !== "all" ? (
                <Button
                  className="min-h-11 shrink-0 motion-reduce:transition-none nexus:motion-reduce:transition-none md:min-h-0"
                  onClick={clearFilters}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Atur ulang
                </Button>
              ) : null}
            </CardContent>
          </Card>

          <Alert
            className="items-center py-2.5"
            role="status"
            variant="neutral"
          >
            <Clock3 aria-hidden="true" />
            <AlertDescription className="text-body text-foreground">
              Undangan contoh masih menunggu respons. Ringkasan ini tetap dapat
              dilihat.
            </AlertDescription>
          </Alert>

          {mode === "loading" ? (
            <LoadingGroups outlets={outlets} />
          ) : mode === "failed" ? (
            <EmptyState
              action={
                <Button
                  className="min-h-11 motion-reduce:transition-none nexus:motion-reduce:transition-none"
                  onClick={() => setMode("complete")}
                  size="sm"
                  type="button"
                >
                  Coba lagi
                </Button>
              }
              description="Data contoh belum dapat dimuat. Coba lagi untuk menampilkan pratinjau."
              icon={AlertCircle}
              title="Catatan sesi belum dapat dimuat"
              tone="error"
            />
          ) : mode === "unauthorized" ? (
            <EmptyState
              description="Mode ini hanya mensimulasikan keadaan akses terbatas. Tidak ada pemeriksaan akun."
              icon={ShieldAlert}
              title="Akses ke catatan Outlet tidak tersedia"
            />
          ) : (
            <>
              {mode === "partial" ? (
                <Alert role="status" variant="warning">
                  <AlertTitle>Data belum lengkap</AlertTitle>
                  <AlertDescription>
                    Catatan yang berhasil dimuat tetap ditampilkan. Ringkasan
                    metrik disembunyikan sampai semua Outlet selesai dimuat.
                  </AlertDescription>
                </Alert>
              ) : null}

              {metricsAvailable ? (
                <>
                  <section
                    aria-label="Metrik sesi presensi"
                    className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4"
                  >
                    <MetricCard
                      caption="Pada Outlet terpilih"
                      icon={Clock3}
                      label="Sedang bekerja"
                      value={workingCount}
                    />
                    <MetricCard
                      caption="Pada Outlet terpilih"
                      icon={CheckCircle2}
                      label="Sudah pulang"
                      value={finishedCount}
                    />
                    <div className="col-span-2 min-w-0 sm:col-span-1">
                      <MetricCard
                        caption={
                          statusFilter === "all"
                            ? "Semua status pada Outlet terpilih"
                            : `Status ${STATUS_FILTERS.find((item) => item.value === statusFilter)?.label.toLowerCase()}`
                        }
                        icon={ListFilter}
                        label="Sesi ditampilkan"
                        value={visibleSessions.length}
                      />
                    </div>
                  </section>
                  <p className="-mt-2 text-caption text-foreground">
                    Sesi dihitung per Outlet, bukan sebagai jumlah Karyawan
                    unik.
                  </p>
                  <section className="grid min-w-0 gap-4 xl:grid-cols-12">
                    <Card
                      aria-labelledby="outlet-metrics-title"
                      className="min-w-0 xl:col-span-5"
                    >
                      <CardHeader>
                        <CardTitle
                          aria-level={2}
                          id="outlet-metrics-title"
                          role="heading"
                        >
                          Ringkasan per Outlet
                        </CardTitle>
                        <CardDescription>
                          Setiap segmen menunjukkan jumlah sesi tercatat.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-2.5 pb-4">
                        {outlets.map((outlet) => (
                          <OutletMetricRow
                            key={outlet.id}
                            onSelect={setOutletId}
                            outlet={outlet}
                            selected={outletId === outlet.id}
                            statusFilter={statusFilter}
                          />
                        ))}
                        <div
                          aria-hidden="true"
                          className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-caption text-muted-foreground"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-[2px] bg-chart-1" />
                            Sedang bekerja
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-[2px] bg-chart-4" />
                            Sudah pulang
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                    <Card
                      aria-labelledby="sessions-title"
                      className="min-w-0 xl:col-span-7"
                    >
                      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-1">
                          <CardTitle
                            aria-level={2}
                            id="sessions-title"
                            role="heading"
                          >
                            Catatan sesi
                          </CardTitle>
                          <CardDescription>
                            {outletId === "all"
                              ? `${outlets.length} Outlet · waktu lokal`
                              : `${outlets[0]?.name ?? "Outlet"} · waktu lokal`}
                          </CardDescription>
                        </div>
                        {outletId !== "all" ? (
                          <Button
                            className="min-h-11 motion-reduce:transition-none nexus:motion-reduce:transition-none md:min-h-0"
                            onClick={() => setOutletId("all")}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Semua Outlet
                          </Button>
                        ) : null}
                      </CardHeader>
                      <CardContent aria-live="polite" className="pb-4">
                        {visibleSessions.length === 0 ? (
                          <EmptyState
                            action={
                              <Button
                                className="motion-reduce:transition-none nexus:motion-reduce:transition-none"
                                onClick={clearFilters}
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                Atur ulang
                              </Button>
                            }
                            description="Ubah status sesi atau atur ulang filter untuk melihat catatan lainnya."
                            icon={ListFilter}
                            title="Tidak ada sesi pada filter ini"
                          />
                        ) : (
                          <div className="flex flex-col gap-4">
                            {outlets.map((outlet) => (
                              <OutletCard
                                key={outlet.id}
                                mode={mode}
                                onRetry={() => setMode("complete")}
                                outlet={outlet}
                                sessions={sessionsForStatus(
                                  sessionsForOutlet(outlet, mode),
                                  statusFilter
                                )}
                                statusFilter={statusFilter}
                              />
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </section>
                </>
              ) : (
                <Card aria-labelledby="sessions-title" className="min-w-0">
                  <CardHeader>
                    <CardTitle
                      aria-level={2}
                      id="sessions-title"
                      role="heading"
                    >
                      Catatan sesi
                    </CardTitle>
                    <CardDescription>
                      Outlet dan waktu lokal tetap ditampilkan.
                    </CardDescription>
                  </CardHeader>
                  <CardContent aria-live="polite" className="pb-4">
                    <div className="flex flex-col gap-4">
                      {outlets.map((outlet) => (
                        <OutletCard
                          key={outlet.id}
                          mode={mode}
                          onRetry={() => setMode("complete")}
                          outlet={outlet}
                          sessions={sessionsForStatus(
                            sessionsForOutlet(outlet, mode),
                            statusFilter
                          )}
                          statusFilter={statusFilter}
                        />
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
          <p className="text-caption text-foreground">
            Data hanya contoh, bukan data langsung. Tanggal dan waktu mengikuti
            zona waktu Outlet.
          </p>
        </div>
      </main>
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
