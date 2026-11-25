import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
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
import {
  dayStatus,
  type Employee,
  employeeTotals,
  formatDay,
  formatDuration,
  hoursBand,
  outletOf,
  sessionMinutes,
  type Totals,
} from "./-data"

export type SortKey = "name" | "days" | "minutes" | "average"
export type SortState = { key: SortKey; direction: "ascending" | "descending" }

const SORT_LABELS: Record<SortKey, string> = {
  name: "Nama",
  days: "Hari masuk",
  minutes: "Total jam",
  average: "Rata-rata/hari",
}

export function averageMinutes(totals: Totals) {
  return totals.days ? Math.round(totals.minutes / totals.days) : 0
}

export function sortEmployees(
  employees: Employee[],
  sort: SortState,
  from: string,
  to: string
) {
  const factor = sort.direction === "ascending" ? 1 : -1
  const value = (employee: Employee) => {
    const totals = employeeTotals(employee, from, to)
    if (sort.key === "days") return totals.days
    if (sort.key === "minutes") return totals.minutes
    return averageMinutes(totals)
  }
  return [...employees].sort((a, b) => {
    if (sort.key === "name")
      return factor * a.name.localeCompare(b.name, "id-ID")
    return factor * (value(a) - value(b)) || a.name.localeCompare(b.name)
  })
}

/** Next sort state when a header is activated: text ascends first, numbers descend first. */
export function nextSort(current: SortState, key: SortKey): SortState {
  if (current.key === key)
    return {
      key,
      direction: current.direction === "ascending" ? "descending" : "ascending",
    }
  return { key, direction: key === "name" ? "ascending" : "descending" }
}

const BAND_CLASS = [
  "bg-muted",
  "bg-primary/25",
  "bg-primary/45",
  "bg-primary/70",
  "bg-primary",
]

/** Diagonal amber hatch for a session with no checkout. */
const HATCH =
  "bg-warning-soft bg-[repeating-linear-gradient(135deg,var(--color-warning)_0_2px,transparent_2px_5px)]"

export function dayLabel(employee: Employee, date: string) {
  const session = employee.sessions.find((item) => item.date === date)
  const status = dayStatus(session, date)
  const day = formatDay(date)
  if (!session) return `${day} · tidak ada sesi`
  if (status === "working")
    return `${day} · ${session.checkIn}– · sedang bekerja`
  if (status === "missing-checkout")
    return `${day} · ${session.checkIn}– · belum absen keluar`
  return `${day} · ${session.checkIn}–${session.checkOut} · ${formatDuration(sessionMinutes(session))}`
}

function DayStrip({ employee, days }: { employee: Employee; days: string[] }) {
  const totals = employeeTotals(employee, days[0], days[days.length - 1])
  return (
    <div
      aria-label={`Strip harian ${employee.name}: ${totals.days} hari masuk dari ${days.length} hari${totals.issues ? `, ${totals.issues} belum absen keluar` : ""}`}
      className="flex h-5 w-full min-w-0 items-stretch gap-px"
      role="img"
    >
      {days.map((date) => {
        const session = employee.sessions.find((item) => item.date === date)
        const status = dayStatus(session, date)
        const className =
          status === "future"
            ? "border border-dashed border-border bg-transparent"
            : status === "missing-checkout"
              ? HATCH
              : status === "working"
                ? "bg-primary/15 ring-1 ring-primary/40 ring-inset"
                : BAND_CLASS[session ? hoursBand(sessionMinutes(session)) : 0]
        if (status === "future")
          return (
            <span
              className={`min-w-0 flex-1 rounded-[2px] ${className}`}
              key={date}
            />
          )
        return (
          <Tooltip key={date}>
            <TooltipTrigger
              render={
                <span
                  className={`min-w-0 flex-1 rounded-[2px] ${className}`}
                  data-date={date}
                />
              }
            />
            <TooltipContent className="tabular-nums">
              {dayLabel(employee, date)}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

function SortHeader({
  sortKey,
  sort,
  onSort,
  className,
}: {
  sortKey: SortKey
  sort: SortState
  onSort: (key: SortKey) => void
  className?: string
}) {
  const active = sort.key === sortKey
  const Icon = !active
    ? ChevronsUpDown
    : sort.direction === "ascending"
      ? ArrowUp
      : ArrowDown
  return (
    <TableHead
      aria-sort={active ? sort.direction : "none"}
      className={className}
    >
      <button
        className={`inline-flex items-center gap-1 rounded-sm uppercase hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary ${active ? "text-foreground" : ""}`}
        onClick={() => onSort(sortKey)}
        type="button"
      >
        {SORT_LABELS[sortKey]}
        <Icon aria-hidden="true" className="size-3" />
      </button>
    </TableHead>
  )
}

export function RekapTable({
  employees,
  days,
  sort,
  selectedId,
  compact,
  onSort,
  onSelect,
}: {
  employees: Employee[]
  days: string[]
  sort: SortState
  selectedId: string
  /** Detail panel open: fold Rata-rata and Catatan into other cells. */
  compact: boolean
  onSort: (key: SortKey) => void
  onSelect: (id: string) => void
}) {
  const from = days[0]
  const to = days[days.length - 1]
  return (
    <TooltipProvider delay={80}>
      <Table
        className="table-fixed"
        containerProps={{ className: "overflow-visible" }}
      >
        <colgroup>
          <col className={compact ? "w-[180px]" : "w-[196px]"} />
          <col className={compact ? "w-[104px]" : "w-[96px]"} />
          <col className={compact ? "w-[104px]" : "w-[96px]"} />
          {!compact && <col className="w-[124px]" />}
          <col />
          {!compact && <col className="w-[128px]" />}
        </colgroup>
        <TableHeader className="sticky top-0 z-10">
          <TableRow className="hover:bg-transparent">
            <SortHeader onSort={onSort} sort={sort} sortKey="name" />
            <SortHeader onSort={onSort} sort={sort} sortKey="days" />
            <SortHeader onSort={onSort} sort={sort} sortKey="minutes" />
            {!compact && (
              <SortHeader onSort={onSort} sort={sort} sortKey="average" />
            )}
            <TableHead>Harian · {days.length} hari</TableHead>
            {!compact && <TableHead>Catatan</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {employees.map((employee) => {
            const totals = employeeTotals(employee, from, to)
            const selected = employee.id === selectedId
            const issueLabel = totals.issues
              ? `${totals.issues} lupa keluar`
              : ""
            return (
              <TableRow
                aria-selected={selected}
                className={`cursor-pointer transition-colors duration-150 ease-out motion-reduce:transition-none ${selected ? "bg-muted/70 shadow-[inset_3px_0_0_var(--color-primary)] hover:bg-muted/70" : ""}`}
                data-rekap-motion=""
                key={employee.id}
                onClick={() => onSelect(employee.id)}
              >
                <TableCell className="py-2.5">
                  <button
                    aria-current={selected ? "true" : undefined}
                    aria-label={`${employee.name}, lihat rincian harian`}
                    className="block w-full min-w-0 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    id={`rekap-row-${employee.id}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      onSelect(employee.id)
                    }}
                    type="button"
                  >
                    <span className="block truncate text-label">
                      {employee.name}
                    </span>
                    <span className="block truncate text-caption">
                      {outletOf(employee.outletId).name}
                      {compact && issueLabel && (
                        <span className="text-warning-strong">
                          {" "}
                          · {issueLabel}
                        </span>
                      )}
                    </span>
                  </button>
                </TableCell>
                <TableCell className="tabular-nums">{totals.days}</TableCell>
                <TableCell className="tabular-nums">
                  {formatDuration(totals.minutes)}
                </TableCell>
                {!compact && (
                  <TableCell className="text-muted-foreground tabular-nums">
                    {totals.days ? formatDuration(averageMinutes(totals)) : "—"}
                  </TableCell>
                )}
                <TableCell>
                  <DayStrip days={days} employee={employee} />
                </TableCell>
                {!compact && (
                  <TableCell>
                    {issueLabel ? (
                      <Badge variant="warning">{issueLabel}</Badge>
                    ) : (
                      <span className="text-caption">—</span>
                    )}
                  </TableCell>
                )}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TooltipProvider>
  )
}

export function StripLegend() {
  return (
    <ul
      aria-label="Keterangan strip harian"
      className="flex items-center gap-3 text-caption"
    >
      <li className="flex items-center gap-1">
        <span className="flex gap-px" aria-hidden="true">
          {BAND_CLASS.slice(1).map((band) => (
            <span className={`size-2.5 rounded-[2px] ${band}`} key={band} />
          ))}
        </span>
        Lama kerja
      </li>
      <li className="flex items-center gap-1">
        <span
          aria-hidden="true"
          className={`size-2.5 rounded-[2px] ${HATCH}`}
        />
        Belum absen keluar
      </li>
      <li className="flex items-center gap-1">
        <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-muted" />
        Tidak ada sesi
      </li>
    </ul>
  )
}
