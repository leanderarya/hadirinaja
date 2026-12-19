import { AlertCircle } from "lucide-react"
import {
  formatShiftClock,
  formatShortDate,
  formatShortWeekday,
  shiftDate,
} from "../-employee-requests/-labels"
import {
  formatShiftTimeRange,
  type ResolvedDayState,
  shiftDisplayName,
} from "./-data"

export function TodayFocus({
  todayDate,
  todayState,
  nextShift,
}: {
  todayDate: string
  todayState: ResolvedDayState
  nextShift: ResolvedDayState | null
}) {
  const dateLabel = formatShortDate(todayDate)

  return (
    <section aria-label="Hari ini" className="flex flex-col gap-1">
      <p className="text-label text-primary">Hari ini, {dateLabel}</p>

      {todayState.kind === "scheduled" && todayState.day?.shift ? (
        <TodayScheduled
          day={todayState}
          shift={todayState.day.shift}
          outletName={todayState.day.outlet?.name ?? null}
        />
      ) : todayState.kind === "rest" ? (
        <TodayRest nextShift={nextShift} holidays={todayState.holidays} />
      ) : todayState.kind === "outlet_closed" ? (
        <TodayProblem message="Outlet tutup. Tanya pengelola." />
      ) : todayState.kind === "problem" ? (
        <TodayProblem message="Jadwal bermasalah. Tanya pengelola." />
      ) : (
        <p className="text-body text-muted-foreground">Belum ada jadwal</p>
      )}
    </section>
  )
}

function TodayScheduled({
  day,
  shift,
  outletName,
}: {
  day: ResolvedDayState
  shift: NonNullable<NonNullable<ResolvedDayState["day"]>["shift"]>
  outletName: string | null
}) {
  const timeRange = formatShiftTimeRange(shift.start_time, shift.end_time)
  const nextWeekday = shift.crosses_midnight
    ? formatShortWeekday(shiftDate(day.workDate, 1))
    : ""
  const metaLine = [
    shiftDisplayName(shift.name),
    nextWeekday ? `selesai ${nextWeekday}` : null,
    outletName,
  ]
    .filter(Boolean)
    .join(" \u00b7 ")

  return (
    <>
      <p className="text-display text-foreground tabular-nums">{timeRange}</p>
      {metaLine && (
        <p className="text-body text-muted-foreground">{metaLine}</p>
      )}
      {day.holidays.length > 0 && (
        <p className="text-caption">{day.holidays.join(", ")}</p>
      )}
    </>
  )
}

function TodayRest({
  nextShift,
  holidays,
}: {
  nextShift: ResolvedDayState | null
  holidays: string[]
}) {
  const nextShiftSummary =
    nextShift?.day?.shift != null
      ? `Berikutnya ${formatShortDate(nextShift.workDate)}, ${formatShiftClock(nextShift.day.shift.start_time)}\u2013${formatShiftClock(nextShift.day.shift.end_time)}`
      : null

  return (
    <>
      <p className="text-title text-foreground">Libur</p>
      {nextShiftSummary && (
        <p className="text-body text-muted-foreground tabular-nums">
          {nextShiftSummary}
        </p>
      )}
      {holidays.length > 0 && (
        <p className="text-caption">{holidays.join(", ")}</p>
      )}
    </>
  )
}

function TodayProblem({ message }: { message: string }) {
  return (
    <p className="flex items-center gap-2 text-body text-danger-strong">
      <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
      <span>{message}</span>
    </p>
  )
}
