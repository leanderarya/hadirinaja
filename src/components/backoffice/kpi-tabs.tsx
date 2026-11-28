import type { KeyboardEvent, ReactNode } from "react"

import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type KpiTabItem<T extends string = string> = {
  id: T
  label: string
  /** `null` renders "—" (count unknown). */
  value: number | string | null
  /** Right-aligned caption, e.g. "tertua 3 hari". */
  hint?: ReactNode
  /** Quiet card for a secondary bucket, e.g. Nonaktif. */
  muted?: boolean
}

/**
 * KPI cards that double as the list filter: one tablist, roving tabindex,
 * Arrow/Home/End move focus and selection. Tabs are `<idPrefix>-<id>` so the
 * panel can point back with `aria-labelledby`. Static KPIs use `StatCard`.
 */
export function KpiTabs<T extends string>({
  className,
  controls,
  idPrefix,
  items,
  label,
  loading = false,
  onClear,
  onSelect,
  selected,
}: {
  /** Grid template, e.g. `grid-cols-4`. */
  className?: string
  /** id of the list/tabpanel the tabs filter. */
  controls: string
  idPrefix: string
  items: readonly KpiTabItem<T>[]
  /** Tablist name. */
  label: string
  loading?: boolean
  /**
   * Optional "no filter" state: clicking the selected tab again calls this,
   * and `selected` may be `null` (the first tab then takes the tab stop).
   */
  onClear?: () => void
  onSelect: (id: T) => void
  selected: T | null
}) {
  const grid = cn("grid shrink-0 gap-5", className)

  if (loading) {
    return (
      <div aria-hidden="true" className={grid}>
        {items.map(({ id }) => (
          <Skeleton
            className="h-[92px] rounded-[10px] motion-reduce:animate-none"
            key={id}
          />
        ))}
      </div>
    )
  }

  function onKeyDown(event: KeyboardEvent) {
    const index = items.findIndex(({ id }) => id === selected)
    const last = items.length - 1
    const next =
      event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft"
          ? index <= 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : -1
    if (next < 0) return
    event.preventDefault()
    const target = items[next].id
    onSelect(target)
    document.getElementById(`${idPrefix}-${target}`)?.focus()
  }

  return (
    <div
      aria-label={label}
      className={grid}
      onKeyDown={onKeyDown}
      role="tablist"
    >
      {items.map(({ hint, id, label: itemLabel, muted, value }) => {
        const isSelected = id === selected
        return (
          <button
            aria-controls={controls}
            aria-label={`${itemLabel} ${value ?? ""}`.trim()}
            aria-selected={isSelected}
            className={cn(
              "rounded-[10px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              isSelected && "ring-2 ring-primary"
            )}
            id={`${idPrefix}-${id}`}
            key={id}
            onClick={() => (isSelected && onClear ? onClear() : onSelect(id))}
            role="tab"
            tabIndex={
              isSelected || (selected === null && id === items[0]?.id) ? 0 : -1
            }
            type="button"
          >
            <Card
              className={cn(
                "h-full py-0 transition-colors duration-150 ease-out hover:border-border-hover motion-reduce:transition-none nexus:motion-reduce:transition-none",
                muted && !isSelected && "bg-card/60"
              )}
            >
              <CardContent className="flex min-h-[92px] flex-col justify-between gap-2 px-5 py-4">
                <span className="text-label break-words text-muted-foreground">
                  {itemLabel}
                </span>
                <span className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                  <strong
                    className={cn(
                      "text-[27px] leading-none font-semibold tabular-nums",
                      muted && "text-muted-foreground"
                    )}
                  >
                    {value ?? "—"}
                  </strong>
                  {hint ? (
                    <span className="min-w-0 text-caption md:truncate">{hint}</span>
                  ) : null}
                </span>
              </CardContent>
            </Card>
          </button>
        )
      })}
    </div>
  )
}
