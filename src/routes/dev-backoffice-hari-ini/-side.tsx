import { LogIn, LogOut } from "lucide-react"
import { useState } from "react"

import { cn } from "@/lib/utils"
import { EmployeeAvatar } from "./-board"
import { AVERAGE_ARRIVALS, HOURS } from "./-fixture"
import {
  type ActivityEvent,
  type BoardRow,
  formatTime,
  hourOf,
  relativeTime,
} from "./-model"

export function arrivalsByHour(rows: BoardRow[]) {
  return HOURS.map(
    (hour) =>
      rows.filter(
        (row) => row.session && hourOf(row.session.check_in_at) === hour
      ).length
  )
}

const PLOT_HEIGHT = 96

/**
 * One series (today's arrivals) as bars, the 4-week average as a faint step
 * line. Title + caption name both, so no legend box.
 */
export function ArrivalsChart({ rows }: { rows: BoardRow[] }) {
  const today = arrivalsByHour(rows)
  const max = Math.max(4, ...today, ...AVERAGE_ARRIVALS)
  const [hover, setHover] = useState<number | null>(null)
  const peak = today.indexOf(Math.max(...today))
  const summary = `Kedatangan hari ini terbanyak pukul ${String(HOURS[peak]).padStart(2, "0")}.00 (${today[peak]} orang); rata-rata 4 minggu pada jam itu ${AVERAGE_ARRIVALS[peak]}.`

  return (
    <section
      aria-labelledby="kedatangan-title"
      className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-card p-5 shadow-(--shadow-surface)"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-subtitle" id="kedatangan-title">
          Kedatangan per jam
        </h2>
        <span className="flex items-center gap-2 text-caption text-muted-foreground">
          <span
            aria-hidden="true"
            className="w-3 border-t-2 border-t-muted-foreground/40"
          />
          Rata-rata 4 minggu terakhir
        </span>
      </div>
      <div className="relative">
        <div
          aria-label={summary}
          className="relative grid items-end gap-[2px] border-b border-b-border"
          role="group"
          style={{
            gridTemplateColumns: `repeat(${HOURS.length}, minmax(0, 1fr))`,
            height: PLOT_HEIGHT,
          }}
        >
          {HOURS.map((hour, index) => {
            const value = today[index]
            const average = AVERAGE_ARRIVALS[index]
            return (
              <button
                aria-label={`${String(hour).padStart(2, "0")}.00, hari ini ${value}, rata-rata ${average}`}
                className="relative flex h-full cursor-default items-end"
                data-hour={hour}
                key={hour}
                onBlur={() => setHover(null)}
                onFocus={() => setHover(index)}
                onMouseEnter={() => setHover(index)}
                onMouseLeave={() => setHover(null)}
                tabIndex={-1}
                type="button"
              >
                <span
                  className={cn(
                    "block w-full rounded-t-[4px] bg-chart-1 transition-opacity duration-150 motion-reduce:transition-none",
                    hover !== null && hover !== index && "opacity-50"
                  )}
                  style={{ height: `${(value / max) * 100}%` }}
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 border-t-2 border-t-muted-foreground/40"
                  style={{ bottom: `${(average / max) * 100}%` }}
                />
              </button>
            )
          })}
        </div>
        {hover !== null && (
          <div
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-[6px] border border-border bg-popover px-2 py-1 text-caption whitespace-nowrap text-popover-foreground shadow-(--shadow-surface) tabular-nums"
            role="tooltip"
            style={{ left: `${((hover + 0.5) / HOURS.length) * 100}%` }}
          >
            {String(HOURS[hover]).padStart(2, "0")}.00 · hari ini {today[hover]}{" "}
            · rata-rata {AVERAGE_ARRIVALS[hover]}
          </div>
        )}
        <div
          aria-hidden="true"
          className="mt-1 flex justify-between text-caption text-muted-foreground tabular-nums"
        >
          {[6, 10, 14, 18, 22].map((hour) => (
            <span key={hour}>{String(hour).padStart(2, "0")}</span>
          ))}
        </div>
      </div>
    </section>
  )
}

export function ActivityFeed({
  events,
  now,
  onSelect,
  selectedId,
}: {
  events: ActivityEvent[]
  now: Date
  onSelect: (id: string) => void
  selectedId: string | null
}) {
  return (
    <section
      aria-labelledby="aktivitas-title"
      className="flex min-h-0 flex-1 flex-col rounded-[var(--radius-card)] border border-border bg-card shadow-(--shadow-surface)"
    >
      <h2 className="px-5 pt-5 pb-3 text-subtitle" id="aktivitas-title">
        Aktivitas terbaru
      </h2>
      {events.length ? (
        <ol className="min-h-0 flex-1 overflow-y-auto pb-2">
          {events.map((event) => {
            const Icon = event.kind === "check_in" ? LogIn : LogOut
            const verb = event.kind === "check_in" ? "Masuk" : "Keluar"
            const selected = selectedId === event.row.employee.id
            return (
              <li key={event.id}>
                <button
                  className={cn(
                    "flex w-full items-center gap-3 px-5 py-2 text-left transition-colors duration-150 hover:bg-muted motion-reduce:transition-none",
                    selected && "bg-muted"
                  )}
                  data-event={event.id}
                  onClick={() => onSelect(event.row.employee.id)}
                  type="button"
                >
                  <EmployeeAvatar name={event.row.employee.name} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-label">
                      {event.row.employee.name}
                    </span>
                    <span className="flex items-center gap-1 text-caption text-muted-foreground">
                      <Icon aria-hidden="true" className="size-3" />
                      {verb} {formatTime(event.at)}
                    </span>
                  </span>
                  <span className="shrink-0 text-caption text-muted-foreground tabular-nums">
                    {relativeTime(event.at, now)}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="px-5 pb-5 text-caption text-muted-foreground">
          Belum ada absen masuk atau keluar hari ini.
        </p>
      )}
    </section>
  )
}
