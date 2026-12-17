import { Plus } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import {
  formatShiftTimeRange,
  resolveShiftVersionForDate,
} from "./-adapter"
import type { ShiftTemplate } from "./-types"

export type ShiftPickerSelection =
  | { kind: "template"; template: ShiftTemplate }
  | { kind: "rest" }
  | { kind: "clear" }

/**
 * Shared shift choice list rendered inside the desktop cell popover and
 * mobile bottom drawer.
 */
export function ShiftPickerContent({
  templates,
  referenceDate,
  today,
  nowTime,
  closedDay,
  selectedCount,
  isOwner,
  touchComfortable = false,
  onSelect,
  onCreateShift,
}: {
  templates: readonly ShiftTemplate[]
  referenceDate: string
  today: string
  nowTime: string
  closedDay?: boolean
  selectedCount: number
  isOwner: boolean
  touchComfortable?: boolean
  onSelect: (choice: ShiftPickerSelection) => void
  onCreateShift?: () => void
}) {
  const rowHeight = touchComfortable ? "min-h-11 py-2.5" : "min-h-9 py-1.5"

  return (
    <div className="flex flex-col gap-2">
      {selectedCount > 1 ? (
        <p className="text-label text-primary tabular-nums">
          Terapkan ke {selectedCount} kotak
        </p>
      ) : null}
      {closedDay ? (
        <Alert className="border-warning-strong/30 bg-warning-soft px-3 py-2 text-warning-strong">
          <AlertDescription className="text-caption text-warning-strong">
            Outlet tutup pada tanggal ini.
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
        {templates.map((template) => {
          const version = resolveShiftVersionForDate(template, referenceDate)
          const startedToday =
            Boolean(version) &&
            referenceDate === today &&
            (version?.start_time.slice(0, 5) ?? "") <= nowTime
          const unavailable = !version || startedToday
          return (
            <button
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-3 rounded-[7px] px-2.5 text-left transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                rowHeight,
                unavailable
                  ? "cursor-not-allowed opacity-50"
                  : "hover:bg-brand-50 hover:text-brand-700"
              )}
              disabled={unavailable}
              key={template.id}
              onClick={() => onSelect({ kind: "template", template })}
              type="button"
            >
              <span className="truncate text-label">{template.name}</span>
              <span className="shrink-0 text-caption text-muted-foreground tabular-nums">
                {version
                  ? startedToday
                    ? "Sudah lewat"
                    : formatShiftTimeRange(
                        version.start_time,
                        version.end_time,
                        version.crosses_midnight
                      )
                  : "Belum berlaku"}
              </span>
            </button>
          )
        })}
      </div>
      <Separator />
      <div className="flex flex-col gap-1">
        <button
          className={cn(
            "flex w-full cursor-pointer items-center justify-between rounded-[7px] px-2.5 text-left text-label text-foreground transition-colors duration-150 outline-none hover:bg-surface-wash focus-visible:ring-2 focus-visible:ring-ring",
            rowHeight
          )}
          onClick={() => onSelect({ kind: "rest" })}
          type="button"
        >
          Libur
        </button>
        <button
          className={cn(
            "flex w-full cursor-pointer items-center justify-between rounded-[7px] px-2.5 text-left text-label text-muted-foreground transition-colors duration-150 outline-none hover:bg-surface-wash hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            rowHeight
          )}
          onClick={() => onSelect({ kind: "clear" })}
          type="button"
        >
          Kosongkan
        </button>
      </div>
      {isOwner && onCreateShift ? (
        <>
          <Separator />
          <Button
            className={cn("w-full justify-start", touchComfortable && "min-h-11")}
            onClick={onCreateShift}
            size={touchComfortable ? "default" : "sm"}
            type="button"
            variant="ghost"
          >
            <Plus aria-hidden="true" data-icon="inline-start" />
            Shift baru
          </Button>
        </>
      ) : null}
    </div>
  )
}
