import { Lock } from "lucide-react"
import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { cn } from "@/lib/utils"
import {
  computeOptimisticStaffing,
  entryKey,
  entryMap,
  formatColumnDay,
  formatLongDay,
  formatShiftTimeRange,
  isCellLocked,
  type ResolvedShiftVersion,
  resolveShiftVersionForDate,
} from "./-adapter"
import { ShiftPickerContent, type ShiftPickerSelection } from "./-shift-picker"
import type {
  CalendarDay,
  CellChoice,
  PlannerEmployee,
  PlannerEntry,
  PlannerWeek,
  ShiftTemplate,
} from "./-types"

export function JadwalMobileView({
  week,
  dates,
  entries,
  activeTemplates,
  shiftLookup,
  calendarDays,
  today,
  nowTime,
  editable,
  isOwner,
  conflictKeys,
  canCopy,
  copyDisabledReason,
  copyBusy,
  publishLabel,
  canPublish,
  showPublishButton,
  publishBusy,
  onApplyCell,
  onCopy,
  onOpenPublish,
  onCreateShift,
}: {
  week: PlannerWeek
  dates: readonly string[]
  entries: readonly PlannerEntry[]
  activeTemplates: readonly ShiftTemplate[]
  shiftLookup: Map<number, ResolvedShiftVersion>
  calendarDays: readonly CalendarDay[]
  today: string
  nowTime: string
  editable: boolean
  isOwner: boolean
  conflictKeys: ReadonlySet<string>
  canCopy: boolean
  copyDisabledReason: string
  copyBusy: boolean
  publishLabel: string
  canPublish: boolean
  showPublishButton: boolean
  publishBusy: boolean
  onApplyCell: (
    employeeId: number,
    workDate: string,
    choice: CellChoice
  ) => void
  onCopy: () => void
  onOpenPublish: () => void
  onCreateShift: () => void
}) {
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    dates.includes(today) ? today : dates[0]
  )
  const [activeEmployee, setActiveEmployee] = useState<PlannerEmployee | null>(
    null
  )

  const currentDate = dates.includes(selectedDate) ? selectedDate : dates[0]
  const currentMap = useMemo(() => entryMap(entries), [entries])
  const publishedMap = useMemo(
    () => entryMap(week.published?.entries ?? []),
    [week.published]
  )
  const calendarByDate = useMemo(
    () => new Map(calendarDays.map((day) => [day.date, day])),
    [calendarDays]
  )
  const staffing = useMemo(
    () => computeOptimisticStaffing(week, entries, dates),
    [week, entries, dates]
  )
  const activeCalendar = calendarByDate.get(currentDate)
  const activeStaffDay = staffing.days.find(
    (day) => day.work_date === currentDate
  )

  function handleSelectChoice(selection: ShiftPickerSelection) {
    if (!activeEmployee) return
    if (selection.kind === "rest") {
      onApplyCell(activeEmployee.id, currentDate, { kind: "rest" })
    } else if (selection.kind === "clear") {
      onApplyCell(activeEmployee.id, currentDate, { kind: "clear" })
    } else {
      const version = resolveShiftVersionForDate(
        selection.template,
        currentDate
      )
      if (version) {
        onApplyCell(activeEmployee.id, currentDate, {
          kind: "work",
          shiftTemplateVersionId: version.id,
        })
      }
    }
    setActiveEmployee(null)
  }

  return (
    <div
      className="flex flex-col gap-4 pb-6"
      data-mobile-day-view="true"
    >
      <div
        aria-label="Pilih hari"
        className="flex max-w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
      >
        {dates.map((date) => {
          const col = formatColumnDay(date)
          const cal = calendarByDate.get(date)
          const staffDay = staffing.days.find((day) => day.work_date === date)
          const selected = date === currentDate
          const closed = cal?.status === "closed"
          const hasHoliday = (cal?.holiday_references.length ?? 0) > 0
          return (
            <button
              aria-selected={selected}
              className={cn(
                "flex min-h-11 min-w-[4.75rem] shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[10px] border px-3 py-1.5 text-center transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : closed
                    ? "border-border bg-muted text-muted-foreground hover:bg-surface-wash"
                    : "border-border bg-card text-foreground hover:bg-surface-wash"
              )}
              key={date}
              onClick={() => setSelectedDate(date)}
              role="tab"
              type="button"
            >
              <span className="text-label">
                {col.weekday} {col.dayNum}
              </span>
              {staffing.enabled && staffDay?.target !== null ? (
                <span
                  className={cn(
                    "text-[11px] tabular-nums",
                    selected
                      ? "text-primary-foreground/90"
                      : (staffDay?.count ?? 0) < (staffDay?.target ?? 0)
                        ? "text-warning-strong"
                        : "text-success-strong"
                  )}
                >
                  {staffDay?.count ?? 0}/{staffDay?.target}
                </span>
              ) : closed ? (
                <span
                  className={cn(
                    "text-[11px]",
                    selected ? "text-primary-foreground/90" : "text-muted-foreground"
                  )}
                >
                  Tutup
                </span>
              ) : hasHoliday ? (
                <span
                  className={cn(
                    "text-[11px]",
                    selected ? "text-primary-foreground/90" : "text-warning-strong"
                  )}
                >
                  Libur
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label">{formatLongDay(currentDate)}</span>
          {activeCalendar?.status === "closed" ? (
            <Badge variant="outline">Tutup</Badge>
          ) : null}
          {activeCalendar?.holiday_references.map((holiday) => (
            <Badge key={holiday.id} variant="warning">
              {holiday.name}
            </Badge>
          ))}
        </div>
        {staffing.enabled && activeStaffDay ? (
          <span className="text-caption text-muted-foreground tabular-nums">
            {activeStaffDay.target !== null
              ? `${activeStaffDay.count}/${activeStaffDay.target} staf`
              : `${activeStaffDay.count} staf`}
          </span>
        ) : null}
      </div>

      <Card className="overflow-hidden p-0">
        <ul className="divide-y divide-border">
          {week.employees.map((employee) => {
            const key = entryKey(employee.id, currentDate)
            const assigned = employee.assigned_dates.includes(currentDate)
            const entry = currentMap.get(key)
            const publishedEntry = publishedMap.get(key)
            const locked =
              assigned &&
              isCellLocked({
                workDate: currentDate,
                today,
                nowTime,
                publishedEntry,
                shiftLookup,
              })
            const resolved =
              entry?.status === "work" && entry.shift_template_version_id
                ? shiftLookup.get(entry.shift_template_version_id)
                : undefined
            const unsaved = conflictKeys.has(key)
            const interactive = editable && assigned && !locked

            const valueText = !assigned
              ? "Tidak ditugaskan"
              : entry?.status === "work"
                ? `${resolved?.template.name ?? resolved?.version.template_name ?? "Shift"} · ${resolved ? formatShiftTimeRange(resolved.version.start_time, resolved.version.end_time, resolved.version.crosses_midnight) : ""}`
                : entry?.status === "rest"
                  ? "Libur"
                  : "Kosong"

            return (
              <li key={employee.id}>
                <button
                  aria-disabled={!interactive ? true : undefined}
                  className={cn(
                    "flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    interactive
                      ? "cursor-pointer hover:bg-surface-wash active:bg-surface-wash"
                      : "cursor-not-allowed bg-muted/30",
                    unsaved && "bg-warning-soft/50"
                  )}
                  disabled={!assigned}
                  onClick={() => {
                    if (interactive) setActiveEmployee(employee)
                  }}
                  type="button"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-label text-foreground">
                      {employee.name}
                    </p>
                    {locked ? (
                      <p className="mt-0.5 flex items-center gap-1 text-caption text-muted-foreground">
                        <Lock aria-hidden="true" className="size-3 shrink-0" />
                        Sudah berjalan
                      </p>
                    ) : unsaved ? (
                      <p className="mt-0.5 text-caption text-warning-strong">
                        Belum tersimpan
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-right text-caption tabular-nums",
                      entry?.status === "work"
                        ? "font-medium text-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    {valueText}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </Card>

      <div className="flex flex-col gap-2">
        {editable ? (
          <Button
            className="min-h-11 w-full"
            disabled={!canCopy || copyBusy}
            isLoading={copyBusy}
            onClick={onCopy}
            title={!canCopy ? copyDisabledReason : undefined}
            type="button"
            variant="outline"
          >
            Salin minggu lalu
          </Button>
        ) : null}
        {!canCopy && copyDisabledReason && editable ? (
          <p className="text-center text-caption text-muted-foreground">
            {copyDisabledReason}
          </p>
        ) : null}
        {showPublishButton ? (
          <Button
            className="min-h-11 w-full"
            disabled={!canPublish || publishBusy}
            isLoading={publishBusy}
            onClick={onOpenPublish}
            type="button"
          >
            {publishLabel}
          </Button>
        ) : null}
      </div>

      <Drawer
        onOpenChange={(open) => {
          if (!open) setActiveEmployee(null)
        }}
        open={activeEmployee !== null}
      >
        <DrawerContent className="max-h-[85dvh] pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <DrawerHeader className="border-b border-border px-4 pb-3 text-left">
            <DrawerTitle>{activeEmployee?.name ?? "Atur shift"}</DrawerTitle>
            <DrawerDescription>{formatLongDay(currentDate)}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pt-3">
            {activeEmployee ? (
              <ShiftPickerContent
                closedDay={activeCalendar?.status === "closed"}
                isOwner={isOwner}
                nowTime={nowTime}
                onCreateShift={() => {
                  setActiveEmployee(null)
                  onCreateShift()
                }}
                onSelect={handleSelectChoice}
                referenceDate={currentDate}
                selectedCount={1}
                templates={activeTemplates}
                today={today}
                touchComfortable
              />
            ) : null}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  )
}
