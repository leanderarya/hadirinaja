import { AlertCircle, ArrowUpRight, Building2 } from "lucide-react"
import type { ReactNode } from "react"

import { EmptyState } from "@/components/backoffice/empty-state"
import {
  AttendanceBoard,
  type PhotoContext,
} from "@/components/backoffice/hari-ini/board"
import { AttendanceDetailSheet } from "@/components/backoffice/hari-ini/detail-sheet"
import {
  ActivityFeed,
  ArrivalsChart,
} from "@/components/backoffice/hari-ini/side"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  arrivalsByHour,
  type BoardFilter,
  type BoardRow,
  filterCounts,
  groupByOutlet,
  type HariIniOutlet,
  latestEvents,
} from "@/lib/backoffice/hari-ini"

export type HariIniStatus = "loading" | "ready" | "error" | "forbidden"

/** Where the page's cross-links point; DEV previews override with `/dev-*`. */
export type HariIniLinks = {
  /** Link to "Perlu ditindak" from the "Perlu dicek" tab. */
  perluDitindak: string
  /** Deep link into Rekap for one employee (and optionally a work date). */
  rekap: (params: { employee: string; date?: string }) => string
  /** Deep link into Jadwal for an unscheduled session's outlet & date. */
  jadwal?: (params: { outletId: string; date: string }) => string | null
}

const NO_ACCESS = "Anda tidak punya akses ke bagian ini."

/**
 * The Hari ini board, shared by the DEV preview and the production page. Pure
 * presentation: `rows` are already scoped to the visible outlets.
 */
export function HariIniPanel({
  banner,
  canCorrect,
  date,
  emptyFor,
  filter,
  links,
  now,
  onClearFilter,
  onRetry,
  onSelect,
  onSelectFilter,
  outlets,
  photo,
  rows,
  selectedId,
  status,
}: {
  /** Optional notice above the KPI tabs (e.g. Supervisor scope). */
  banner?: ReactNode
  /** Owner-only: show the "Ubah jam" entry point in the detail sheet. */
  canCorrect: boolean
  /** The board's work date (`YYYY-MM-DD`, WIB). */
  date: string
  /** Per-filter copy for an outlet group with no matching row. */
  emptyFor: Record<BoardFilter, string>
  filter: BoardFilter | null
  links: HariIniLinks
  now: Date
  onClearFilter: () => void
  onRetry: () => void
  onSelect: (id: string | null) => void
  onSelectFilter: (value: BoardFilter) => void
  outlets: readonly HariIniOutlet[]
  photo: PhotoContext
  rows: BoardRow[]
  selectedId: string | null
  status: HariIniStatus
}) {
  if (status === "forbidden")
    return (
      <EmptyState
        description="Hubungi Owner organisasi bila Anda perlu mengakses papan kehadiran."
        icon={AlertCircle}
        title={NO_ACCESS}
        tone="error"
      />
    )

  if (status === "error")
    return (
      <EmptyState
        action={
          <Button onClick={onRetry} size="sm" type="button">
            Coba lagi
          </Button>
        }
        description="Data kehadiran hari ini tidak dapat dimuat. Periksa koneksi, lalu coba lagi."
        icon={AlertCircle}
        title="Kehadiran gagal dimuat"
        tone="error"
      />
    )

  const loading = status === "loading"
  const counts = filterCounts(rows)
  const groups = groupByOutlet(rows, outlets, filter)
  const selectedRow = rows.find((row) => row.employee.id === selectedId) ?? null
  const events = latestEvents(rows, 8, date)

  return (
    <>
      {banner ? <div className="shrink-0">{banner}</div> : null}

      <KpiTabs
        className="grid-cols-2 gap-3 md:grid-cols-4 md:gap-5"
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
          },
          {
            id: "dicek",
            label: "Perlu dicek",
            value: loading ? null : counts.dicek,
            hint: !loading && counts.dicek ? "lihat detail" : undefined,
          },
        ]}
        label="Saring papan kehadiran"
        onClear={onClearFilter}
        onSelect={onSelectFilter}
        selected={filter}
      />

      <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
        <section
          aria-busy={loading || undefined}
          aria-labelledby={filter ? `kpi-${filter}` : "papan-title"}
          className="col-span-12 flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-(--shadow-surface) md:col-span-8"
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
                  href={links.perluDitindak}
                >
                  Tindak lanjuti di Perlu ditindak
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </a>
              )}
              {filter && (
                <Button
                  onClick={onClearFilter}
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
          ) : outlets.length === 0 ? (
            <EmptyState
              description="Belum ada outlet dalam cakupan Anda hari ini."
              icon={Building2}
              title="Belum ada outlet"
            />
          ) : (
            <AttendanceBoard
              emptyLabel={filter ? emptyFor[filter] : ""}
              groups={groups}
              now={now}
              onSelect={(id) => onSelect(id)}
              photo={photo}
              selectedId={selectedId}
            />
          )}
        </section>

        <aside
          aria-label="Ringkasan hari ini"
          className="col-span-12 flex min-h-0 flex-col gap-5 md:col-span-4"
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
              <ArrivalsChart bars={arrivalsByHour(rows)} />
              <ActivityFeed
                events={events}
                now={now}
                onSelect={(id) => onSelect(id)}
                selectedId={selectedId}
              />
            </>
          )}
        </aside>
      </div>

      <AttendanceDetailSheet
        canCorrect={canCorrect}
        date={date}
        links={links}
        now={now}
        onClose={() => onSelect(null)}
        photo={photo}
        row={selectedRow}
      />
    </>
  )
}
