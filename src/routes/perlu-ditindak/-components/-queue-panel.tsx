import { RefreshCw, Search, X } from "lucide-react"
import { SelectableRow } from "@/components/backoffice/selectable-row"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { QUEUE_GROUPS, queueSource } from "./-queue-groups"
import type { CaseType, QueueItem, Stage } from "./-types"

const TYPE_LABELS: Record<CaseType, string> = {
  correction: "Koreksi",
  leave: "Izin",
  missing: "Lupa keluar",
  conflict: "Konflik",
  overtime: "Lembur",
}
const TYPE_ORDER: CaseType[] = [
  "correction",
  "leave",
  "missing",
  "conflict",
  "overtime",
]
/** Queue row height; the leaving row's wrapper collapses from this to 0. */
const ROW_HEIGHT = 48
const SUPERVISOR_CORRECTION_ROW_HEIGHT = 64

type Simulation = "berisi" | "memuat" | "kosong" | "gagal" | "tidak-berwenang"

/** An outlet the queue can filter on. `value` is what the API receives. */
export type OutletOption = { value: string; label: string }

const DEV_OUTLETS: OutletOption[] = [
  { value: "Outlet Utara", label: "Outlet Utara" },
  { value: "Outlet Selatan", label: "Outlet Selatan" },
]

type QueuePanelProps = {
  activeFilters: boolean
  baseCount: number
  lastSearch: string
  leavingId: string
  /** Called once the leaving row has finished collapsing. */
  onLeaveEnd: () => void
  outletFilter: string
  /** Outlets the actor may see. Defaults to the DEV fixture outlets. */
  outletOptions?: readonly OutletOption[]
  query: string
  selectedId: string
  simulation: Simulation
  stage: Stage
  stageCount: number
  type: CaseType | "all"
  unscheduledCount: number
  visibleItems: QueueItem[]
  visibleTypeCounts: Record<CaseType, number>
  onChooseCase: (id: string) => void
  onOutletChange: (value: string) => void
  onQueryChange: (value: string) => void
  onRemoveOutlet: () => void
  onRemoveQuery: () => void
  onResetFilters: () => void
  onRetry: () => void
  onTypeChange: (type: CaseType | "all") => void
}

export function QueuePanel({
  activeFilters,
  baseCount,
  lastSearch,
  leavingId,
  onLeaveEnd,
  outletFilter,
  outletOptions = DEV_OUTLETS,
  query,
  selectedId,
  simulation,
  stage,
  stageCount,
  type,
  unscheduledCount,
  visibleItems,
  visibleTypeCounts,
  onChooseCase,
  onOutletChange,
  onQueryChange,
  onRemoveOutlet,
  onRemoveQuery,
  onResetFilters,
  onRetry,
  onTypeChange,
}: QueuePanelProps) {
  // Rows with an unknown source fall back to the system group.
  const knownSources = new Set<string>(QUEUE_GROUPS.map(({ id }) => id))
  const groups = QUEUE_GROUPS.map((group) => ({
    ...group,
    items: visibleItems.filter((item) => {
      const source = queueSource(item)
      return group.id === "system"
        ? source === "system" || !knownSources.has(source)
        : source === group.id
    }),
  }))
  const outletLabel =
    outletOptions.find(({ value }) => value === outletFilter)?.label ??
    outletFilter

  return (
    <section
      aria-label="Antrean Perlu ditindak"
      className="min-h-0 min-w-0 lg:col-span-5"
    >
      <Card className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 dev-review-motion-card">
        <CardHeader className="shrink-0 gap-2 border-b border-border px-5 py-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              aria-pressed={type === "all"}
              className={`min-h-8 rounded-[8px] px-1.5 text-[11px] ${type === "all" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}
              onClick={() => onTypeChange("all")}
              type="button"
            >
              Semua <span className="tabular-nums">{baseCount}</span>
            </button>
            {TYPE_ORDER.map((caseType) =>
              visibleTypeCounts[caseType] > 0 ? (
                <button
                  aria-pressed={type === caseType}
                  className={`min-h-8 rounded-[8px] px-1.5 text-[11px] ${type === caseType ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}
                  key={caseType}
                  onClick={() =>
                    onTypeChange(type === caseType ? "all" : caseType)
                  }
                  type="button"
                >
                  {TYPE_LABELS[caseType]}{" "}
                  <span className="tabular-nums">
                    {visibleTypeCounts[caseType]}
                  </span>
                </button>
              ) : null
            )}
          </div>
          <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-2">
            <label className="sr-only" htmlFor="queue-outlet">
              Outlet
            </label>
            <select
              className="h-8 min-w-0 rounded-[8px] border border-border bg-card px-2 text-caption"
              id="queue-outlet"
              onChange={(event) => onOutletChange(event.target.value)}
              value={outletFilter}
            >
              <option value="all">Semua outlet</option>
              {outletOptions.map((outlet) => (
                <option key={outlet.value} value={outlet.value}>
                  {outlet.label}
                </option>
              ))}
            </select>
            <label className="relative block">
              <span className="sr-only">Cari tinjauan</span>
              <Search
                aria-hidden="true"
                className="absolute top-2 left-2 size-4 text-muted-foreground"
              />
              <input
                className="h-8 w-full rounded-[8px] border border-border bg-card pr-2 pl-8 text-caption focus-visible:outline-2 focus-visible:outline-primary"
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="Cari nama atau kasus"
                value={query}
              />
            </label>
          </div>
          {activeFilters && (
            <div className="flex flex-wrap items-center gap-1.5 text-caption">
              {type !== "all" && (
                <button
                  className="rounded-[6px] bg-muted px-2 py-1 hover:bg-muted/70"
                  onClick={() => onTypeChange("all")}
                  type="button"
                >
                  {TYPE_LABELS[type]}{" "}
                  <X aria-hidden="true" className="inline size-3" />
                </button>
              )}
              {outletFilter !== "all" && (
                <button
                  className="rounded-[6px] bg-muted px-2 py-1 hover:bg-muted/70"
                  onClick={onRemoveOutlet}
                  type="button"
                >
                  {outletLabel}{" "}
                  <X aria-hidden="true" className="inline size-3" />
                </button>
              )}
              {query && (
                <button
                  className="rounded-[6px] bg-muted px-2 py-1 hover:bg-muted/70"
                  onClick={onRemoveQuery}
                  type="button"
                >
                  “{query}” <X aria-hidden="true" className="inline size-3" />
                </button>
              )}
              <button
                className="min-h-8 px-2 text-primary hover:underline"
                onClick={onResetFilters}
                type="button"
              >
                Reset
              </button>
            </div>
          )}
        </CardHeader>
        {simulation === "memuat" ? (
          <div
            aria-label="Antrean sedang dimuat"
            className="space-y-3 p-4"
            role="region"
          >
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : simulation === "kosong" ? (
          <div className="p-8 text-center">
            <p className="text-label">Semua beres</p>
            <p className="mt-1 text-caption text-muted-foreground">
              Terakhir dicari {lastSearch}
            </p>
          </div>
        ) : simulation === "gagal" ? (
          <div className="p-6 text-center">
            <p className="text-label">Antrean gagal dimuat</p>
            <Button
              className="mt-3"
              onClick={onRetry}
              type="button"
              variant="outline"
            >
              <RefreshCw aria-hidden="true" data-icon="inline-start" />
              Coba lagi
            </Button>
          </div>
        ) : simulation === "tidak-berwenang" ? (
          <div className="p-6 text-center">
            <p className="text-label">Tidak berwenang melihat antrean ini</p>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-label">
              {stageCount === 0
                ? "Semua beres"
                : "Tidak ada hasil pada filter ini"}
            </p>
            <p className="mt-1 text-caption text-muted-foreground">
              {stageCount === 0
                ? `Terakhir dicari ${lastSearch}`
                : "Hapus filter untuk melihat antrean."}
            </p>
            {activeFilters && (
              <Button
                className="mt-3"
                onClick={onResetFilters}
                type="button"
                variant="outline"
              >
                Reset filter
              </Button>
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="sticky top-0 z-20 grid h-8 grid-cols-[minmax(0,1fr)_84px_70px] items-center bg-muted px-5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              <span>Kasus</span>
              <span>Outlet · tgl</span>
              <span>{stage === "decision" ? "Usia" : "Status"}</span>
            </div>
            {groups.map((group) => {
              if (!group.items.length) return null
              return (
                <div key={group.id}>
                  <h3 className="sticky top-8 z-10 bg-card px-5 py-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    {group.title}
                  </h3>
                  {group.items.map((item) => {
                    const rowHeight = item.supervisorCorrection
                      ? SUPERVISOR_CORRECTION_ROW_HEIGHT
                      : ROW_HEIGHT
                    const caption = item.supervisorCorrection
                      ? item.supervisorCorrectionKind === "record"
                        ? "Catat presensi"
                        : "Ubah jam"
                      : `${TYPE_LABELS[item.type]}${item.mixedUnscheduled ? " + tanpa jadwal" : ""}`
                    const badge = item.supervisorCorrection
                      ? "Koreksi oleh Supervisor"
                      : ""
                    return (
                      <div
                        className="review-row-collapse overflow-hidden transition-[height,opacity] duration-180 ease-in motion-reduce:transition-none"
                        key={item.id}
                        onTransitionEnd={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            event.propertyName === "height" &&
                            leavingId === item.id
                          )
                            onLeaveEnd()
                        }}
                        style={{
                          height: leavingId === item.id ? 0 : rowHeight,
                          opacity: leavingId === item.id ? 0 : 1,
                        }}
                      >
                        <SelectableRow
                          aria-label={
                            item.supervisorCorrection
                              ? `${item.employee}, ${caption}, ${badge}, ${item.age}`
                              : `${item.employee}, ${item.title}, ${item.age}`
                          }
                          className={cn(
                            "grid h-full min-h-0 grid-cols-[minmax(0,1fr)_84px_70px] items-center gap-2 border-t border-t-border py-1 pr-5 pl-[17px] focus-visible:z-10",
                            selectedId !== item.id && "bg-card"
                          )}
                          onSelect={() => onChooseCase(item.id)}
                          selected={selectedId === item.id}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-label">
                              {item.employee}
                            </span>
                            <span
                              className={cn(
                                "flex min-w-0 items-center gap-1",
                                item.supervisorCorrection &&
                                  "flex-col items-start gap-0 whitespace-nowrap"
                              )}
                            >
                              <span
                                className={`${item.supervisorCorrection ? "shrink-0" : "truncate"} text-caption text-muted-foreground`}
                              >
                                {caption}
                              </span>
                              {item.supervisorCorrection && (
                                <StatusBadge
                                  className="shrink-0 whitespace-nowrap px-1 py-0 text-[9px]"
                                  tone="info"
                                >
                                  {badge}
                                </StatusBadge>
                              )}
                            </span>
                          </span>
                          <span className="truncate text-caption text-muted-foreground">
                            {item.outlet}
                            <br />
                            {item.date}
                          </span>
                          <span className="text-caption text-muted-foreground">
                            {stage === "decision"
                              ? item.age
                              : item.reversed
                                ? "Dibalik"
                                : item.status === "rejected"
                                  ? "Ditolak"
                                  : item.status === "cancelled"
                                    ? "Dibatalkan"
                                    : item.finalized
                                      ? "Diperbarui"
                                      : "Disetujui"}
                          </span>
                        </SelectableRow>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        )}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-2 text-[12px] text-muted-foreground">
          <span>{unscheduledCount} sesi tanpa jadwal dikecualikan</span>
          <span className="shrink-0">
            Pilih · <kbd>↑</kbd>/<kbd>↓</kbd> · <kbd>J</kbd>/<kbd>K</kbd>
          </span>
        </div>
      </Card>
    </section>
  )
}
