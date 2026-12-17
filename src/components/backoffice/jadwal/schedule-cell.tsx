import { Lock, Plus } from "lucide-react"
import type * as React from "react"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

export type ScheduleCellKind = "work" | "rest" | "empty" | "unassigned"

export type ScheduleCellProps = {
  employeeName: string
  dateLabel: string
  kind: ScheduleCellKind
  shiftName?: string | null
  shiftTime?: string | null
  locked?: boolean
  readOnly?: boolean
  selected?: boolean
  unsaved?: boolean
  closedDay?: boolean
  className?: string
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void
  onPointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void
  onPointerEnter?: (event: React.PointerEvent<HTMLButtonElement>) => void
}

/**
 * Interactive schedule cell for the weekly planner matrix.
 * Locked cells keep focusability with `aria-disabled` so the "Sudah berjalan"
 * tooltip remains reachable via hover and keyboard focus.
 */
export function ScheduleCell({
  employeeName,
  dateLabel,
  kind,
  shiftName,
  shiftTime,
  locked = false,
  readOnly = false,
  selected = false,
  unsaved = false,
  closedDay = false,
  className,
  onClick,
  onPointerDown,
  onPointerEnter,
}: ScheduleCellProps) {
  const unassigned = kind === "unassigned"
  const interactive = !unassigned && !locked && !readOnly

  const valueDescription =
    unassigned
      ? "Tidak ditugaskan"
      : kind === "work"
        ? `${shiftName ?? "Shift"}${shiftTime ? ` ${shiftTime}` : ""}`
        : kind === "rest"
          ? "Libur"
          : "Kosong"

  const ariaLabel = [
    `${employeeName}, ${dateLabel}: ${valueDescription}`,
    locked ? "Sudah berjalan" : null,
    unsaved ? "Belum tersimpan" : null,
    closedDay ? "Outlet tutup" : null,
  ]
    .filter(Boolean)
    .join(". ")

  const cellClasses = cn(
    "group relative flex min-h-[54px] w-full min-w-0 flex-col justify-center gap-0.5 rounded-[7px] border px-2 py-1.5 text-left transition-[border-color,background-color,box-shadow] duration-150 ease-out outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
    unassigned
      ? "cursor-not-allowed border-transparent bg-muted/50 text-muted-foreground"
      : locked
        ? "cursor-not-allowed border-border bg-muted/60 text-muted-foreground"
        : readOnly
          ? "cursor-default border-border bg-surface text-foreground"
          : kind === "work"
            ? "cursor-pointer border-brand-200 bg-brand-50/75 text-foreground hover:border-primary/50 hover:bg-brand-50"
            : kind === "rest"
              ? "cursor-pointer border-border bg-surface-wash text-muted-foreground hover:border-border-hover hover:bg-muted/70"
              : "cursor-pointer border-dashed border-border bg-surface text-muted-foreground hover:border-border-hover hover:bg-surface-wash",
    closedDay && kind === "empty" && !unassigned && !locked && "bg-surface-wash/50",
    selected && "border-primary bg-brand-50 ring-2 ring-primary/70",
    unsaved && "border-warning-strong/70 bg-warning-soft/50 ring-2 ring-warning-strong/50",
    className
  )

  const button = (
    <button
      aria-disabled={locked || unassigned || readOnly ? true : undefined}
      aria-label={ariaLabel}
      className={cellClasses}
      data-cell-kind={kind}
      data-locked={locked || undefined}
      data-selected={selected || undefined}
      data-unsaved={unsaved || undefined}
      disabled={unassigned}
      onClick={(event) => {
        if (!interactive) {
          event.preventDefault()
          return
        }
        onClick?.(event)
      }}
      onPointerDown={(event) => {
        if (!interactive) return
        onPointerDown?.(event)
      }}
      onPointerEnter={(event) => {
        if (!interactive) return
        onPointerEnter?.(event)
      }}
      type="button"
    >
      {unassigned ? (
        <span className="text-center text-caption">-</span>
      ) : kind === "work" ? (
        <>
          <span className="flex items-center justify-between gap-1">
            <span className="truncate text-label text-foreground">
              {shiftName || "Shift"}
            </span>
            {locked ? (
              <Lock
                aria-hidden="true"
                className="size-3 shrink-0 text-muted-foreground"
              />
            ) : null}
          </span>
          {shiftTime ? (
            <span className="truncate text-caption text-muted-foreground tabular-nums">
              {shiftTime}
            </span>
          ) : null}
        </>
      ) : kind === "rest" ? (
        <span className="flex items-center justify-between gap-1">
          <span className="text-label text-muted-foreground">Libur</span>
          {locked ? (
            <Lock
              aria-hidden="true"
              className="size-3 shrink-0 text-muted-foreground"
            />
          ) : null}
        </span>
      ) : (
        <span className="flex items-center justify-between gap-1">
          <span className="text-caption text-muted-foreground">
            {locked ? (
              "Kosong"
            ) : readOnly ? (
              "-"
            ) : (
              <span className="inline-flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                <Plus aria-hidden="true" className="size-3" />
                Atur
              </span>
            )}
          </span>
          {locked ? (
            <Lock
              aria-hidden="true"
              className="size-3 shrink-0 text-muted-foreground"
            />
          ) : null}
        </span>
      )}
      {unsaved ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-warning-strong"
        />
      ) : null}
    </button>
  )

  if (locked) {
    return (
      <Tooltip>
        <TooltipTrigger render={button} />
        <TooltipContent data-backoffice-motion="">Sudah berjalan</TooltipContent>
      </Tooltip>
    )
  }

  return button
}
