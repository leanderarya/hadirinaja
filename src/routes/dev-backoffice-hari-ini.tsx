import { createFileRoute, notFound } from "@tanstack/react-router"
import { AlertCircle, ArrowUpRight, ShieldCheck } from "lucide-react"
import { useMemo, useState, useSyncExternalStore } from "react"

import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  type DevState,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import { EmptyState } from "@/components/backoffice/empty-state"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import { PageHeader } from "@/components/backoffice/page-header"
import { getSnapshot, subscribe } from "@/components/backoffice/preview-store"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { AttendanceBoard } from "./dev-backoffice-hari-ini/-board"
import { AttendanceDetailSheet } from "./dev-backoffice-hari-ini/-detail-sheet"
import {
  ORGANIZATION,
  OUTLETS,
  type OutletId,
  SUPERVISOR_OUTLET_IDS,
} from "./dev-backoffice-hari-ini/-fixture"
import {
  type BoardFilter,
  boardRows,
  filterCounts,
  formatDay,
  formatTime,
  groupByOutlet,
  latestEvents,
  useFixtureClock,
} from "./dev-backoffice-hari-ini/-model"
import { ActivityFeed, ArrivalsChart } from "./dev-backoffice-hari-ini/-side"
import { previewDecisionCount } from "./dev-backoffice-perlu-ditindak"

/** Default set + `sebagian`; `tidak-berwenang` = Supervisor (own outlets, read-only). */
export const PREVIEW_MODES = [
  ...DEV_STATES.slice(0, 1),
  "sebagian",
  ...DEV_STATES.slice(1),
] as const satisfies readonly DevState[]

const FILTER_EMPTY: Record<BoardFilter, string> = {
  bekerja: "Tidak ada yang sedang bekerja.",
  pulang: "Belum ada yang pulang.",
  belum: "Semua sudah absen hari ini.",
  dicek: "Tidak ada yang perlu dicek.",
}

export const PERLU_DITINDAK_HREF = "/dev-backoffice-perlu-ditindak"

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

export function HariIniPreview() {
  const [mode, setMode] = useDevState(PREVIEW_MODES, "berisi")
  const previewCorrections = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot
  )
  const pendingDecisionCount = previewDecisionCount(previewCorrections)
  const supervisor = mode === "tidak-berwenang"
  const scope: OutletId[] = supervisor
    ? SUPERVISOR_OUTLET_IDS
    : OUTLETS.map((outlet) => outlet.id)
  const [outletId, setOutletId] = useState<"all" | OutletId>("all")
  const [filter, setFilter] = useState<BoardFilter | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const now = useFixtureClock()

  const visibleOutlets =
    outletId !== "all" && scope.includes(outletId) ? [outletId] : scope
  const rows = useMemo(() => {
    const all = boardRows(visibleOutlets, { noSessions: mode === "kosong" })
    // "Sebagian": Outlet Timur failed to load; its rows are unknown.
    return mode === "sebagian"
      ? all.filter((row) => row.employee.outlet_id !== "timur")
      : all
  }, [visibleOutlets, mode])
  const counts = filterCounts(rows)
  const groups = groupByOutlet(
    rows,
    mode === "sebagian"
      ? visibleOutlets.filter((id) => id !== "timur")
      : visibleOutlets,
    filter
  )
  const selectedRow = rows.find((row) => row.employee.id === selectedId) ?? null
  const loading = mode === "memuat"

  return (
    <BackofficePreviewShell
      activeRoute="hari-ini"
      counts={{ "perlu-ditindak": pendingDecisionCount }}
      devControls={
        <DevStatePopover
          id="preview-state"
          onChange={(next) => {
            setMode(next)
            setSelectedId(null)
            setFilter(null)
            setOutletId("all")
          }}
          options={devStateOptions(PREVIEW_MODES)}
          value={mode}
        />
      }
      organization={ORGANIZATION}
    >
      <main
        className="flex h-full min-h-0 w-full max-w-[1440px] min-w-0 flex-1 flex-col gap-5 p-5"
        id="hari-ini"
      >
        <PageHeader
          actions={
            <div className="flex items-center gap-4">
              {mode !== "gagal" && !loading && <LiveIndicator now={now} />}
              <NativeSelect
                aria-label="Outlet"
                id="outlet-filter"
                onChange={(event) =>
                  setOutletId(event.target.value as "all" | OutletId)
                }
                size="sm"
                value={outletId}
              >
                <NativeSelectOption value="all">
                  {supervisor ? "Outlet saya" : "Semua outlet"}
                </NativeSelectOption>
                {OUTLETS.filter((outlet) => scope.includes(outlet.id)).map(
                  (outlet) => (
                    <NativeSelectOption key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </NativeSelectOption>
                  )
                )}
              </NativeSelect>
            </div>
          }
          className="shrink-0 md:min-h-8 md:items-center"
          description={formatDay(now)}
          title="Hari ini"
        />

        {mode === "gagal" ? (
          <EmptyState
            action={
              <Button onClick={() => setMode("berisi")} size="sm" type="button">
                Coba lagi
              </Button>
            }
            description="Data kehadiran hari ini tidak dapat dimuat. Periksa koneksi, lalu coba lagi."
            icon={AlertCircle}
            title="Kehadiran gagal dimuat"
            tone="error"
          />
        ) : (
          <>
            {mode === "sebagian" && (
              <Alert className="shrink-0" role="status" variant="warning">
                <AlertTitle>Outlet Timur belum dimuat</AlertTitle>
                <AlertDescription>
                  Angka di bawah belum termasuk Outlet Timur.
                </AlertDescription>
              </Alert>
            )}
            {supervisor && (
              <Alert className="shrink-0" role="status">
                <ShieldCheck aria-hidden="true" />
                <AlertTitle>Anda melihat outlet yang Anda pegang</AlertTitle>
                <AlertDescription>
                  Mode lihat saja. Perubahan jam dilakukan oleh Owner.
                </AlertDescription>
              </Alert>
            )}

            <KpiTabs
              className="grid-cols-4"
              controls="papan-panel"
              idPrefix="kpi"
              items={[
                {
                  id: "bekerja",
                  label: "Sedang bekerja",
                  value: loading ? null : `${counts.bekerja}/${counts.total}`,
                },
                {
                  id: "pulang",
                  label: "Sudah pulang",
                  value: loading ? null : counts.pulang,
                },
                {
                  id: "belum",
                  label: "Belum absen",
                  value: loading ? null : counts.belum,
                  hint: loading ? undefined : "hari ini",
                },
                {
                  id: "dicek",
                  label: "Perlu dicek",
                  value: loading ? null : counts.dicek,
                  hint: !loading && counts.dicek ? "lihat detail" : undefined,
                },
              ]}
              label="Saring papan kehadiran"
              onClear={() => setFilter(null)}
              onSelect={setFilter}
              selected={filter}
            />

            <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
              <section
                aria-busy={loading || undefined}
                aria-labelledby={filter ? `kpi-${filter}` : "papan-title"}
                className="col-span-8 flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-(--shadow-surface)"
                id="papan-panel"
                role={filter ? "tabpanel" : "region"}
              >
                <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-4">
                  <h2 className="text-subtitle" id="papan-title">
                    Papan kehadiran
                  </h2>
                  <span className="flex items-center gap-3">
                    {filter === "dicek" && counts.dicek > 0 && (
                      <a
                        className="flex items-center gap-1 text-caption text-primary hover:text-primary-hover"
                        href={PERLU_DITINDAK_HREF}
                      >
                        Tindak lanjuti di Perlu ditindak
                        <ArrowUpRight aria-hidden="true" className="size-3.5" />
                      </a>
                    )}
                    {filter && (
                      <Button
                        onClick={() => setFilter(null)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        Tampilkan semua
                      </Button>
                    )}
                  </span>
                </div>
                {loading ? (
                  <div className="flex flex-col gap-2 px-5 pb-5">
                    {Array.from({ length: 6 }, (_, index) => (
                      <Skeleton
                        className="h-12 rounded-[8px] motion-reduce:animate-none"
                        key={index}
                      />
                    ))}
                    <span className="sr-only">Memuat papan kehadiran.</span>
                  </div>
                ) : (
                  <AttendanceBoard
                    emptyLabel={filter ? FILTER_EMPTY[filter] : ""}
                    groups={groups}
                    now={now}
                    onSelect={setSelectedId}
                    selectedId={selectedId}
                  />
                )}
              </section>

              <aside
                aria-label="Ringkasan hari ini"
                className="col-span-4 flex min-h-0 flex-col gap-5"
              >
                {loading ? (
                  <>
                    <div className="flex h-44 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-card p-5 shadow-(--shadow-surface)">
                      <Skeleton className="h-5 w-40 motion-reduce:animate-none" />
                      <Skeleton className="flex-1 motion-reduce:animate-none" />
                    </div>
                    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-card p-5 shadow-(--shadow-surface)">
                      <Skeleton className="h-5 w-36 motion-reduce:animate-none" />
                      {Array.from({ length: 4 }, (_, index) => (
                        <Skeleton
                          className="h-10 motion-reduce:animate-none"
                          key={index}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <ArrivalsChart rows={rows} />
                    <ActivityFeed
                      events={latestEvents(rows)}
                      now={now}
                      onSelect={setSelectedId}
                      selectedId={selectedId}
                    />
                  </>
                )}
              </aside>
            </div>
          </>
        )}
        <AttendanceDetailSheet
          now={now}
          onClose={() => setSelectedId(null)}
          readOnly={supervisor}
          row={selectedRow}
        />
      </main>
    </BackofficePreviewShell>
  )
}

export const Route = createFileRoute("/dev-backoffice-hari-ini")({
  // URL-driven fixture state is read on the client; skip SSR to avoid hydration mismatches.
  ssr: false,
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  head: () => ({
    meta: [{ title: "Pratinjau Absensi Hari ini | HadirinAja" }],
  }),
  component: HariIniPreview,
})
