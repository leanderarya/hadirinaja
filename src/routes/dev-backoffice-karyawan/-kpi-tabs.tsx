import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { KPI_TABS } from "./-fixture"
import type { KpiTab } from "./-types"

export type KpiSummary = Record<KpiTab, { count: number | null; hint: string }>

/** KPI cards double as the list filter tabs (roving tabindex, arrow keys). */
export function KpiTabs({
  loading,
  summary,
  tab,
  onChange,
}: {
  loading: boolean
  summary: KpiSummary
  tab: KpiTab
  onChange: (tab: KpiTab) => void
}) {
  if (loading) {
    return (
      <div className="grid shrink-0 grid-cols-4 gap-5">
        {KPI_TABS.map(({ id }) => (
          <Skeleton
            className="h-[90px] rounded-[10px] motion-reduce:animate-none"
            key={id}
          />
        ))}
      </div>
    )
  }
  return (
    <div
      aria-label="Status akun karyawan"
      className="grid shrink-0 grid-cols-4 gap-5"
      onKeyDown={(event) => {
        const index = KPI_TABS.findIndex(({ id }) => id === tab)
        const last = KPI_TABS.length - 1
        const next =
          event.key === "ArrowRight"
            ? index === last
              ? 0
              : index + 1
            : event.key === "ArrowLeft"
              ? index === 0
                ? last
                : index - 1
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? last
                  : -1
        if (next < 0) return
        event.preventDefault()
        const target = KPI_TABS[next].id
        onChange(target)
        document.getElementById(`karyawan-tab-${target}`)?.focus()
      }}
      role="tablist"
    >
      {KPI_TABS.map(({ id, label }) => {
        const selected = tab === id
        const muted = id === "deactivated"
        return (
          <button
            aria-controls="karyawan-list"
            aria-label={`${label} ${summary[id].count ?? ""}`.trim()}
            aria-selected={selected}
            className={`rounded-[10px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${selected ? "ring-2 ring-primary" : ""}`}
            id={`karyawan-tab-${id}`}
            key={id}
            onClick={() => onChange(id)}
            role="tab"
            tabIndex={selected ? 0 : -1}
            type="button"
          >
            <Card
              className={`h-full py-0 transition-colors duration-150 ease-out hover:border-border-hover motion-reduce:transition-none nexus:motion-reduce:transition-none ${muted && !selected ? "bg-card/60" : ""}`}
            >
              <CardContent className="flex min-h-[90px] flex-col justify-between px-5 py-3.5">
                <span className="text-[13px] font-medium text-muted-foreground">
                  {label}
                </span>
                <span className="flex items-end justify-between gap-3">
                  <strong
                    className={`text-[27px] leading-none font-bold tabular-nums ${muted ? "text-muted-foreground" : ""}`}
                  >
                    {summary[id].count ?? "—"}
                  </strong>
                  {summary[id].hint && (
                    <span className="truncate text-caption">
                      {summary[id].hint}
                    </span>
                  )}
                </span>
              </CardContent>
            </Card>
          </button>
        )
      })}
    </div>
  )
}
