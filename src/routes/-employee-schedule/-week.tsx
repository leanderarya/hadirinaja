import { Link } from "@tanstack/react-router"
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react"
import { useRef } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import {
  formatDateRange,
  formatShortWeekday,
  shiftDate,
} from "../-employee-requests/-labels"
import {
  formatRowShortDate,
  formatShiftTimeRange,
  hasMultipleOutletsInWeek,
  isAllUnscheduledWeek,
  type ResolvedDayState,
  shiftDisplayName,
} from "./-data"

export function WeekSchedule({
  weekMonday,
  todayDate,
  isCurrentWeek,
  resolvedDays,
  isLoading,
  errorMessage,
  forbiddenMessage,
  showSwapButton,
  announcement,
  onPrevWeek,
  onNextWeek,
  onTodayWeek,
  onRetry,
}: {
  weekMonday: string
  todayDate: string
  isCurrentWeek: boolean
  resolvedDays: ResolvedDayState[] | null
  isLoading: boolean
  errorMessage: string | null
  forbiddenMessage: string | null
  showSwapButton: boolean
  announcement: string
  onPrevWeek: () => void
  onNextWeek: () => void
  onTodayWeek: () => void
  onRetry: () => void
}) {
  const rangeLabel = formatDateRange(weekMonday, shiftDate(weekMonday, 6))
  const allUnscheduled = resolvedDays
    ? isAllUnscheduledWeek(resolvedDays)
    : false
  const showOutlet = resolvedDays
    ? hasMultipleOutletsInWeek(resolvedDays)
    : false

  const previousRef = useRef<HTMLButtonElement>(null)

  return (
    <section aria-label={rangeLabel} className="flex flex-col gap-3">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      <div className="flex min-h-11 items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Minggu sebelumnya"
          ref={previousRef}
          onClick={onPrevWeek}
        >
          <ChevronLeft />
        </Button>

        <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">
          <span className="text-label text-foreground tabular-nums">
            {rangeLabel}
          </span>
          {!isCurrentWeek && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-3 text-label text-primary"
              onClick={() => {
                // This button unmounts on click; keep keyboard focus nearby.
                previousRef.current?.focus()
                onTodayWeek()
              }}
            >
              Minggu ini
            </Button>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Minggu berikutnya"
          onClick={onNextWeek}
        >
          <ChevronRight />
        </Button>
      </div>

      {forbiddenMessage ? (
        <p className="text-body text-danger-strong" role="alert">
          {forbiddenMessage}
        </p>
      ) : isLoading && !resolvedDays ? (
        <WeekRowsSkeleton />
      ) : !resolvedDays && errorMessage ? (
        <div className="flex flex-col items-start gap-3 py-2">
          <p className="text-body text-danger-strong" role="alert">
            {errorMessage}
          </p>
          <Button type="button" variant="outline" onClick={onRetry}>
            Coba lagi
          </Button>
        </div>
      ) : resolvedDays ? (
        <>
          {errorMessage && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 text-body text-danger-strong"
              role="alert"
            >
              <span>{errorMessage}</span>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 px-3 text-label text-primary"
                onClick={onRetry}
              >
                Coba lagi
              </Button>
            </div>
          )}

          {allUnscheduled ? (
            <div className="flex flex-col gap-1 py-4">
              {isCurrentWeek ? (
                <>
                  <p className="text-body text-foreground">
                    Belum ada jadwal minggu ini.
                  </p>
                  <p className="text-body text-muted-foreground">
                    Absen tetap bisa dicatat.
                  </p>
                </>
              ) : (
                <p className="text-body text-muted-foreground">
                  Belum ada jadwal pada {rangeLabel}.
                </p>
              )}
            </div>
          ) : (
            <>
              <ul className="flex flex-col divide-y divide-border/50">
                {resolvedDays.map((item) => (
                  <WeekDayRow
                    key={item.workDate}
                    item={item}
                    isToday={item.workDate === todayDate}
                    isPast={item.workDate < todayDate}
                    showOutlet={showOutlet}
                  />
                ))}
              </ul>

              {showSwapButton && (
                <div className="pt-2">
                  <Button
                    variant="outline"
                    nativeButton={false}
                    render={
                      <Link
                        to="/requests"
                        search={{ buat: "tukar", week: weekMonday }}
                      />
                    }
                  >
                    Tukar shift
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      ) : null}
    </section>
  )
}

function WeekDayRow({
  item,
  isToday,
  isPast,
  showOutlet,
}: {
  item: ResolvedDayState
  isToday: boolean
  isPast: boolean
  showOutlet: boolean
}) {
  const dateLabel = formatRowShortDate(item.workDate)
  const toneClass = isToday
    ? "font-semibold text-foreground"
    : isPast
      ? "text-muted-foreground"
      : "text-foreground"

  return (
    <li
      aria-current={isToday ? "date" : undefined}
      className="flex min-h-12 items-center justify-between gap-3 py-2"
    >
      <div className="flex min-w-0 items-baseline gap-3">
        <span className={cn("w-14 shrink-0 text-body tabular-nums", toneClass)}>
          {dateLabel}
        </span>

        <div className="min-w-0 flex-1">
          <DayRowContent
            item={item}
            isToday={isToday}
            isPast={isPast}
            showOutlet={showOutlet}
          />
        </div>
      </div>

      {isToday && (
        <span className="shrink-0 font-semibold text-label text-primary">
          Hari ini
        </span>
      )}
    </li>
  )
}

function DayRowContent({
  item,
  isToday,
  isPast,
  showOutlet,
}: {
  item: ResolvedDayState
  isToday: boolean
  isPast: boolean
  showOutlet: boolean
}) {
  if (item.kind === "outlet_closed") {
    return (
      <p className="text-body text-danger-strong">
        <AlertCircle
          aria-hidden="true"
          className="mr-1.5 inline size-4 align-[-0.15em]"
        />
        <span>Outlet tutup. Tanya pengelola.</span>
      </p>
    )
  }

  if (item.kind === "problem") {
    return (
      <p className="text-body text-danger-strong">
        <AlertCircle
          aria-hidden="true"
          className="mr-1.5 inline size-4 align-[-0.15em]"
        />
        <span>Jadwal bermasalah. Tanya pengelola.</span>
      </p>
    )
  }

  if (item.kind === "rest") {
    return (
      <div className="flex flex-col">
        <span
          className={cn(
            "text-body",
            isToday ? "font-semibold text-foreground" : "text-muted-foreground"
          )}
        >
          Libur
        </span>
        {item.holidays.length > 0 && (
          <span className="text-caption">{item.holidays.join(", ")}</span>
        )}
      </div>
    )
  }

  if (item.kind === "unscheduled") {
    return (
      <span
        className={cn(
          "text-body text-muted-foreground",
          isToday && "font-semibold text-foreground"
        )}
      >
        Belum ada jadwal
      </span>
    )
  }

  const shift = item.day?.shift
  if (!shift) return null

  const timeRange = formatShiftTimeRange(shift.start_time, shift.end_time)
  const nextWeekday = shift.crosses_midnight
    ? formatShortWeekday(shiftDate(item.workDate, 1))
    : ""
  const detailParts = [
    shiftDisplayName(shift.name),
    nextWeekday ? `selesai ${nextWeekday}` : null,
    showOutlet ? item.day?.outlet?.name : null,
  ].filter(Boolean)

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span
          className={cn(
            "text-body tabular-nums",
            isToday
              ? "font-semibold text-foreground"
              : isPast
                ? "text-muted-foreground"
                : "text-foreground"
          )}
        >
          {timeRange}
        </span>
        {detailParts.length > 0 && (
          <span className="text-body text-muted-foreground">
            {detailParts.join(" \u00b7 ")}
          </span>
        )}
      </div>
      {item.holidays.length > 0 && (
        <span className="text-caption">{item.holidays.join(", ")}</span>
      )}
    </div>
  )
}

function WeekRowsSkeleton() {
  return (
    <div className="flex flex-col divide-y divide-border/50" aria-hidden="true">
      {Array.from({ length: 7 }, (_, index) => (
        <div
          // Fixed 7-day placeholder matching the final week list height.
          key={`row-skeleton-${index}`}
          className="flex min-h-12 items-center gap-3 py-2"
        >
          <Skeleton className="h-4 w-14 shrink-0" />
          <Skeleton className="h-4 w-36" />
        </div>
      ))}
    </div>
  )
}
