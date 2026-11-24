import { createFileRoute, notFound } from "@tanstack/react-router"
import { AlertCircle, Clock3, ShieldAlert } from "lucide-react"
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

type PreviewMode =
  | "complete"
  | "empty"
  | "partial"
  | "loading"
  | "failed"
  | "unauthorized"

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

function dateLabel(workDate: string, timezone: string) {
  const date = new Date(`${workDate}T12:00:00Z`)
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: timezone,
  }).format(date)
}

function displayedOutlets(outletId: string) {
  return outletId === "all"
    ? OUTLETS
    : OUTLETS.filter((outlet) => outlet.id === outletId)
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

function OutletCard({
  outlet,
  mode,
  onRetry,
}: {
  outlet: OutletFixture
  mode: PreviewMode
  onRetry: () => void
}) {
  const unavailable = mode === "partial" && outlet.id === "jayapura"
  const sessions = mode === "empty" ? [] : outlet.sessions

  return (
    <Card className="min-w-0">
      <CardHeader className="gap-1">
        <CardTitle className="text-lead">{outlet.name}</CardTitle>
        <CardDescription className="text-caption">
          Tanggal kerja {dateLabel(outlet.workDate, outlet.timezone)} ·{" "}
          {outlet.timezone}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {unavailable ? (
          <div className="flex flex-col items-start gap-3 border-t border-border pt-3">
            <p className="text-body text-muted-foreground">
              Catatan untuk Outlet ini belum dapat dimuat.
            </p>
            <Button
              className="min-h-11"
              onClick={onRetry}
              size="sm"
              type="button"
              variant="outline"
            >
              Coba lagi
            </Button>
          </div>
        ) : sessions.length ? (
          <ul aria-label={`Catatan sesi ${outlet.name}`}>
            {sessions.map((session) => (
              <SessionRow
                key={session.employee}
                session={session}
                workDate={outlet.workDate}
              />
            ))}
          </ul>
        ) : (
          <p className="border-t border-border pt-3 text-body text-muted-foreground">
            Belum ada catatan sesi presensi untuk Outlet ini pada tanggal kerja
            tersebut.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function LoadingGroups() {
  return (
    <section
      aria-busy="true"
      aria-label="Memuat catatan sesi contoh"
      className="grid min-w-0 gap-4"
    >
      {OUTLETS.slice(0, 2).map((outlet) => (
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

// Design rationale: ENERGY 1 / RHYTHM 1 / MOTION 1 follows Nexus restraint; Outlet cards group local records, and indigo stays on navigation and focus.
function HariIniPreview() {
  const [outletId, setOutletId] = useState("all")
  const [mode, setMode] = useState<PreviewMode>("complete")
  const outlets = displayedOutlets(outletId)

  return (
    <div className="min-h-screen bg-canvas">
      <main className="min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-4 sm:px-6">
          <p className="text-lead font-semibold text-foreground">HadirinAja</p>
          <p className="truncate text-label text-muted-foreground">
            Organisasi Contoh
          </p>
        </header>
        <div className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-5 p-4 md:p-6">
          <PageHeader
            description="Catatan sesi presensi per Outlet, mengikuti tanggal kerja lokal."
            title="Hari ini"
          />

          <div className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 md:flex-row md:items-end md:justify-between">
            <label className="flex min-w-0 flex-col gap-1.5 text-label">
              Outlet
              <NativeSelect
                aria-label="Filter Outlet"
                className="w-full md:w-72"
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
                className="w-full md:w-64"
                onChange={(event) => setMode(event.target.value as PreviewMode)}
                value={mode}
              >
                {PREVIEW_MODES.map((option) => (
                  <NativeSelectOption key={option.value} value={option.value}>
                    {option.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          </div>

          <Alert className="items-start" role="status" variant="neutral">
            <AlertTitle>Undangan contoh masih menunggu respons</AlertTitle>
            <AlertDescription>
              Pengingat ini tidak membatasi akses ke ringkasan contoh.
            </AlertDescription>
          </Alert>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-label font-semibold text-foreground">
              Ringkasan per Outlet
            </p>
            <Badge variant="info">Data contoh · pratinjau offline</Badge>
          </div>

          {mode === "loading" ? (
            <LoadingGroups />
          ) : mode === "failed" ? (
            <EmptyState
              action={
                <Button
                  className="min-h-11"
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
            <section
              aria-label="Catatan sesi per Outlet"
              className="grid min-w-0 gap-4"
              aria-live="polite"
            >
              {mode === "partial" ? (
                <Alert role="status" variant="warning">
                  <AlertTitle>Data belum lengkap</AlertTitle>
                  <AlertDescription>
                    Catatan yang berhasil dimuat tetap ditampilkan. Outlet yang
                    gagal dimuat tidak dianggap kosong.
                  </AlertDescription>
                </Alert>
              ) : null}
              {outlets.map((outlet) => (
                <OutletCard
                  key={outlet.id}
                  mode={mode}
                  onRetry={() => setMode("complete")}
                  outlet={outlet}
                />
              ))}
            </section>
          )}
          <p className="text-caption text-muted-foreground">
            Waktu mengikuti zona waktu Outlet. Data ini hanya contoh dan bukan
            data langsung.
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
