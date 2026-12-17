import { useEffect, useMemo, useRef, useState } from "react"
import {
  ScheduleCell,
  type ScheduleCellKind,
} from "@/components/backoffice/jadwal/schedule-cell"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import {
  computeOptimisticStaffing,
  entryKey,
  entryMap,
  formatColumnDay,
  formatShiftTimeRange,
  formatShortDay,
  isCellLocked,
  type ResolvedShiftVersion,
  resolveShiftVersionForDate,
} from "./-adapter"
import { ShiftPickerContent, type ShiftPickerSelection } from "./-shift-picker"
import type {
  CalendarDay,
  CellChoice,
  PlannerEntry,
  PlannerWeek,
  ShiftTemplate,
} from "./-types"

export type GridTargetCell = {
  employeeId: number
  workDate: string
}

export function JadwalGrid({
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
  onApplyCells,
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
  onApplyCells: (
    targets: GridTargetCell[],
    choice: CellChoice | ((workDate: string) => CellChoice | null)
  ) => void
  onCreateShift: () => void
}) {
  const [selectedCells, setSelectedCells] = useState<GridTargetCell[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [anchorKey, setAnchorKey] = useState<string | null>(null)
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null)
  const lastClickedRef = useRef<{ row: number; col: number } | null>(null)
  const suppressClickRef = useRef(false)
  const dragRef = useRef<{
    active: boolean
    startRow: number
    startCol: number
    currentRow: number
    currentCol: number
    moved: boolean
  }>({
    active: false,
    startRow: 0,
    startCol: 0,
    currentRow: 0,
    currentCol: 0,
    moved: false,
  })
  const cellRefs = useRef(new Map<string, HTMLButtonElement>())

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

  const selectedKeySet = useMemo(
    () =>
      new Set(
        selectedCells.map((cell) => entryKey(cell.employeeId, cell.workDate))
      ),
    [selectedCells]
  )

  function isCellEditableAt(rowIdx: number, colIdx: number): boolean {
    if (!editable) return false
    const employee = week.employees[rowIdx]
    const workDate = dates[colIdx]
    if (!employee || !workDate) return false
    if (!employee.assigned_dates.includes(workDate)) return false
    const publishedEntry = publishedMap.get(entryKey(employee.id, workDate))
    return !isCellLocked({
      workDate,
      today,
      nowTime,
      publishedEntry,
      shiftLookup,
    })
  }

  function editableCellsInRectangle(
    r0: number,
    c0: number,
    r1: number,
    c1: number
  ): GridTargetCell[] {
    const minRow = Math.min(r0, r1)
    const maxRow = Math.max(r0, r1)
    const minCol = Math.min(c0, c1)
    const maxCol = Math.max(c0, c1)
    const result: GridTargetCell[] = []
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (isCellEditableAt(r, c)) {
          result.push({
            employeeId: week.employees[r].id,
            workDate: dates[c],
          })
        }
      }
    }
    return result
  }

  const closePicker = () => {
    setPickerOpen(false)
    setSelectedCells([])
    setAnchorKey(null)
  }

  useEffect(() => {
    function handleWindowPointerUp() {
      if (!dragRef.current.active) return
      const { moved, startRow, startCol, currentRow, currentCol } =
        dragRef.current
      dragRef.current.active = false
      if (!moved) return
      const targets = editableCellsInRectangle(
        startRow,
        startCol,
        currentRow,
        currentCol
      )
      if (!targets.length) {
        setSelectedCells([])
        return
      }
      const endEmployee = week.employees[currentRow]
      const endDate = dates[currentCol]
      const fallback = targets[targets.length - 1]
      const resolvedKey =
        endEmployee && endDate && isCellEditableAt(currentRow, currentCol)
          ? entryKey(endEmployee.id, endDate)
          : entryKey(fallback.employeeId, fallback.workDate)
      suppressClickRef.current = true
      setSelectedCells(targets)
      setAnchorKey(resolvedKey)
      setAnchorEl(cellRefs.current.get(resolvedKey) ?? null)
      setPickerOpen(true)
    }

    window.addEventListener("pointerup", handleWindowPointerUp)
    return () => window.removeEventListener("pointerup", handleWindowPointerUp)
  })

  useEffect(() => {
    setPickerOpen(false)
    setSelectedCells([])
    setAnchorKey(null)
    lastClickedRef.current = null
  }, [week.outlet.id, week.week_start])

  const anchorParts = useMemo(() => {
    if (!anchorKey) return null
    const [rawEmpId, workDate] = anchorKey.split("|")
    const employee = week.employees.find((item) => item.id === Number(rawEmpId))
    return employee && workDate ? { employee, workDate } : null
  }, [anchorKey, week.employees])

  const anchorCalendarDay = anchorParts
    ? calendarByDate.get(anchorParts.workDate)
    : undefined

  function handlePickerSelect(selection: ShiftPickerSelection) {
    if (!selectedCells.length) return
    if (selection.kind === "rest") {
      onApplyCells(selectedCells, { kind: "rest" })
    } else if (selection.kind === "clear") {
      onApplyCells(selectedCells, { kind: "clear" })
    } else {
      const template = selection.template
      onApplyCells(selectedCells, (workDate) => {
        const version = resolveShiftVersionForDate(template, workDate)
        return version
          ? { kind: "work", shiftTemplateVersionId: version.id }
          : null
      })
    }
    const lastEl = anchorEl
    closePicker()
    lastEl?.focus()
  }

  return (
    <TooltipProvider delay={80}>
      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          {/* Fixed layout keeps the seven day columns equal even when a holiday label is long. */}
          <Table
            aria-label={`Jadwal mingguan ${week.outlet.name}`}
            className="min-w-[1020px] table-fixed"
          >
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[180px] min-w-[160px] bg-canvas">
                  Karyawan
                </TableHead>
                {dates.map((date) => {
                  const col = formatColumnDay(date)
                  const cal = calendarByDate.get(date)
                  const closed = cal?.status === "closed"
                  const holidays = cal?.holiday_references ?? []
                  return (
                    <TableHead
                      className={cn(
                        "bg-canvas text-left align-top",
                        closed && "bg-muted"
                      )}
                      key={date}
                    >
                      <div className="flex flex-col gap-1 py-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-semibold tracking-[0.04em] text-foreground normal-case">
                            {col.weekday} {col.dayNum}
                          </span>
                          {closed ? (
                            <Badge
                              className="px-1.5 py-0 text-[10px]"
                              variant="outline"
                            >
                              Tutup
                            </Badge>
                          ) : null}
                        </div>
                        {holidays.length > 0 ? (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <span
                                  className="inline-flex w-fit max-w-full cursor-default truncate rounded-[4px] bg-warning-soft px-1.5 py-0 text-[10px] font-medium text-warning-strong normal-case"
                                  tabIndex={0}
                                >
                                  Libur: {holidays[0].name}
                                  {holidays.length > 1
                                    ? ` +${holidays.length - 1}`
                                    : ""}
                                </span>
                              }
                            />
                            <TooltipContent data-backoffice-motion="">
                              {holidays.map((item) => item.name).join(", ")}
                            </TooltipContent>
                          </Tooltip>
                        ) : null}
                      </div>
                    </TableHead>
                  )
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {week.employees.map((employee, rowIdx) => (
                <TableRow
                  className="hover:bg-transparent"
                  key={employee.id}
                >
                  <TableCell className="align-middle font-medium text-foreground">
                    <span className="block truncate text-label">
                      {employee.name}
                    </span>
                  </TableCell>
                  {dates.map((date, colIdx) => {
                    const key = entryKey(employee.id, date)
                    const assigned = employee.assigned_dates.includes(date)
                    const entry = currentMap.get(key)
                    const publishedEntry = publishedMap.get(key)
                    const locked =
                      assigned &&
                      isCellLocked({
                        workDate: date,
                        today,
                        nowTime,
                        publishedEntry,
                        shiftLookup,
                      })
                    const cal = calendarByDate.get(date)
                    const closedDay = cal?.status === "closed"
                    const resolved =
                      entry?.status === "work" && entry.shift_template_version_id
                        ? shiftLookup.get(entry.shift_template_version_id)
                        : undefined

                    const kind: ScheduleCellKind = !assigned
                      ? "unassigned"
                      : entry?.status === "work"
                        ? "work"
                        : entry?.status === "rest"
                          ? "rest"
                          : "empty"

                    return (
                      <TableCell className="p-1.5 align-top" key={date}>
                        <div
                          ref={(node) => {
                            const btn = node?.querySelector("button") ?? null
                            if (btn) cellRefs.current.set(key, btn)
                            else cellRefs.current.delete(key)
                          }}
                        >
                          <ScheduleCell
                            closedDay={closedDay}
                            dateLabel={formatShortDay(date)}
                            employeeName={employee.name}
                            kind={kind}
                            locked={locked}
                            onClick={(event) => {
                              if (suppressClickRef.current) {
                                suppressClickRef.current = false
                                return
                              }
                              if (
                                event.shiftKey &&
                                lastClickedRef.current !== null
                              ) {
                                const range = editableCellsInRectangle(
                                  lastClickedRef.current.row,
                                  lastClickedRef.current.col,
                                  rowIdx,
                                  colIdx
                                )
                                setSelectedCells(
                                  range.length
                                    ? range
                                    : [{ employeeId: employee.id, workDate: date }]
                                )
                              } else {
                                lastClickedRef.current = {
                                  row: rowIdx,
                                  col: colIdx,
                                }
                                setSelectedCells([
                                  { employeeId: employee.id, workDate: date },
                                ])
                              }
                              setAnchorKey(key)
                              setAnchorEl(event.currentTarget)
                              setPickerOpen(true)
                            }}
                            onPointerDown={(event) => {
                              if (event.button !== 0 || event.shiftKey) return
                              dragRef.current = {
                                active: true,
                                startRow: rowIdx,
                                startCol: colIdx,
                                currentRow: rowIdx,
                                currentCol: colIdx,
                                moved: false,
                              }
                            }}
                            onPointerEnter={() => {
                              if (!dragRef.current.active) return
                              if (
                                rowIdx !== dragRef.current.startRow ||
                                colIdx !== dragRef.current.startCol
                              ) {
                                dragRef.current.moved = true
                              }
                              dragRef.current.currentRow = rowIdx
                              dragRef.current.currentCol = colIdx
                              setSelectedCells(
                                editableCellsInRectangle(
                                  dragRef.current.startRow,
                                  dragRef.current.startCol,
                                  rowIdx,
                                  colIdx
                                )
                              )
                            }}
                            readOnly={!editable}
                            selected={selectedKeySet.has(key)}
                            shiftName={
                              resolved?.template.name ??
                              resolved?.version.template_name ??
                              undefined
                            }
                            shiftTime={
                              resolved
                                ? formatShiftTimeRange(
                                    resolved.version.start_time,
                                    resolved.version.end_time,
                                    resolved.version.crosses_midnight
                                  )
                                : undefined
                            }
                            unsaved={conflictKeys.has(key)}
                          />
                        </div>
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))}
            </TableBody>
            {staffing.enabled ? (
              <TableFooter>
                <TableRow className="bg-surface-wash hover:bg-surface-wash">
                  <TableCell className="text-label text-muted-foreground">
                    Staf terjadwal
                  </TableCell>
                  {staffing.days.map((day) => {
                    const deficit =
                      day.target !== null && day.count < day.target
                    return (
                      <TableCell
                        className="px-2 py-2.5 text-label tabular-nums"
                        key={day.work_date}
                      >
                        {day.target !== null ? (
                          <span
                            className={cn(
                              "inline-flex items-center rounded-[6px] px-2 py-0.5 text-caption font-semibold tabular-nums",
                              deficit
                                ? "bg-warning-soft text-warning-strong"
                                : "bg-success-soft text-success-strong"
                            )}
                          >
                            {day.count}/{day.target}
                          </span>
                        ) : (
                          <span className="text-caption text-muted-foreground tabular-nums">
                            {day.count}
                          </span>
                        )}
                      </TableCell>
                    )
                  })}
                </TableRow>
              </TableFooter>
            ) : null}
          </Table>
        </div>

        <Popover
          onOpenChange={(open) => {
            if (!open) {
              const target = anchorEl
              closePicker()
              target?.focus()
            }
          }}
          open={pickerOpen && Boolean(anchorEl) && Boolean(anchorParts)}
        >
          <PopoverContent
            align="start"
            anchor={anchorEl}
            className="w-64 gap-2 rounded-[14px] border border-border p-3 shadow-(--shadow-overlay) ring-0"
            data-backoffice-motion=""
            sideOffset={6}
          >
            {anchorParts ? (
              <>
                <PopoverHeader className="gap-0.5">
                  <PopoverTitle className="text-label text-foreground">
                    {anchorParts.employee.name}
                  </PopoverTitle>
                  <PopoverDescription className="text-caption">
                    {formatShortDay(anchorParts.workDate)}
                  </PopoverDescription>
                </PopoverHeader>
                <ShiftPickerContent
                  closedDay={anchorCalendarDay?.status === "closed"}
                  isOwner={isOwner}
                  nowTime={nowTime}
                  onCreateShift={() => {
                    closePicker()
                    onCreateShift()
                  }}
                  onSelect={handlePickerSelect}
                  referenceDate={anchorParts.workDate}
                  selectedCount={selectedCells.length}
                  templates={activeTemplates}
                  today={today}
                />
              </>
            ) : null}
          </PopoverContent>
        </Popover>
      </Card>
    </TooltipProvider>
  )
}
