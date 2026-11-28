import { createFileRoute, notFound } from "@tanstack/react-router"
import { ShieldCheck } from "lucide-react"
import { useMemo, useState, useSyncExternalStore } from "react"

import { BackofficePreviewShell } from "@/components/backoffice/backoffice-preview-shell"
import {
  DEV_STATES,
  type DevState,
  DevStatePopover,
  devStateOptions,
  useDevState,
} from "@/components/backoffice/dev-state-popover"
import {
  type HariIniLinks,
  HariIniPanel,
  type HariIniStatus,
} from "@/components/backoffice/hari-ini/panel"
import { PageHeader } from "@/components/backoffice/page-header"
import { rekapEmployeeHref } from "@/components/backoffice/preview-links"
import { getSnapshot, subscribe } from "@/components/backoffice/preview-store"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  ORGANIZATION,
  OUTLETS,
  type OutletId,
  SUPERVISOR_OUTLET_IDS,
  TODAY,
} from "./dev-backoffice-hari-ini/-fixture"
import {
  type BoardFilter,
  boardRows,
  formatDay,
  formatTime,
  useFixtureClock,
} from "./dev-backoffice-hari-ini/-model"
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

const PREVIEW_LINKS: HariIniLinks = {
  perluDitindak: PERLU_DITINDAK_HREF,
  rekap: ({ employee, date }) => rekapEmployeeHref(employee, date),
}

const PREVIEW_STATUS: Record<"memuat" | "gagal", HariIniStatus> = {
  memuat: "loading",
  gagal: "error",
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
  const outlets = useMemo(
    () =>
      mode === "sebagian"
        ? OUTLETS.filter(
            (outlet) =>
              visibleOutlets.includes(outlet.id) && outlet.id !== "timur"
          )
        : OUTLETS.filter((outlet) => visibleOutlets.includes(outlet.id)),
    [visibleOutlets, mode]
  )
  const status: HariIniStatus =
    mode === "memuat" || mode === "gagal" ? PREVIEW_STATUS[mode] : "ready"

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
              {mode !== "gagal" && mode !== "memuat" && (
                <LiveIndicator now={now} />
              )}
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

        <HariIniPanel
          banner={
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
            </>
          }
          canCorrect={!supervisor}
          date={TODAY}
          emptyFor={FILTER_EMPTY}
          filter={filter}
          links={PREVIEW_LINKS}
          now={now}
          onClearFilter={() => setFilter(null)}
          onRetry={() => setMode("berisi")}
          onSelect={setSelectedId}
          onSelectFilter={setFilter}
          outlets={outlets}
          photo={{
            artFor: (employee) => ({
              date: TODAY,
              employeeId: employee.id,
              outletId: employee.outlet_id,
            }),
          }}
          rows={rows}
          selectedId={selectedId}
          status={status}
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
