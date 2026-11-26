import { useEffect, useState } from "react"

import {
  EMPLOYEES,
  type Employee,
  FIXTURE_NOW,
  OUTLETS,
  type Outlet,
  type OutletId,
  type ReviewIndicator,
  SESSIONS,
  type Session,
  TIMEZONE,
} from "./-fixture"

/** Today's presence. No schedules, so never late/absent: only "belum absen". */
export type Presence = "bekerja" | "pulang" | "belum"
export type BoardFilter = Presence | "dicek"

export const BOARD_FILTERS = ["bekerja", "pulang", "belum", "dicek"] as const

export const PRESENCE_LABEL: Record<Presence, string> = {
  bekerja: "Sedang bekerja",
  pulang: "Sudah pulang",
  belum: "Belum absen",
}

export type BoardRow = {
  employee: Employee
  session: Session | null
  presence: Presence
  indicators: ReviewIndicator[]
}

export type OutletGroup = {
  outlet: Outlet
  /** Every active employee of the outlet (for "3 dari 4 hadir"). */
  total: number
  present: number
  rows: BoardRow[]
}

export function presenceOf(session: Session | null): Presence {
  if (!session) return "belum"
  return session.check_out_at ? "pulang" : "bekerja"
}

export function boardRows(
  outletIds: readonly OutletId[],
  { noSessions = false }: { noSessions?: boolean } = {}
): BoardRow[] {
  return EMPLOYEES.filter((employee) =>
    outletIds.includes(employee.outlet_id)
  ).map((employee) => {
    const session = noSessions
      ? null
      : (SESSIONS.find((item) => item.employee_id === employee.id) ?? null)
    return {
      employee,
      session,
      presence: presenceOf(session),
      indicators: session?.review_indicators ?? [],
    }
  })
}

export function matchesFilter(row: BoardRow, filter: BoardFilter | null) {
  if (!filter) return true
  if (filter === "dicek") return row.indicators.length > 0
  return row.presence === filter
}

export function filterCounts(rows: BoardRow[]) {
  return {
    total: rows.length,
    bekerja: rows.filter((row) => row.presence === "bekerja").length,
    pulang: rows.filter((row) => row.presence === "pulang").length,
    belum: rows.filter((row) => row.presence === "belum").length,
    dicek: rows.filter((row) => row.indicators.length > 0).length,
  }
}

export function groupByOutlet(
  rows: BoardRow[],
  outletIds: readonly OutletId[],
  filter: BoardFilter | null
): OutletGroup[] {
  return OUTLETS.filter((outlet) => outletIds.includes(outlet.id)).map(
    (outlet) => {
      const all = rows.filter((row) => row.employee.outlet_id === outlet.id)
      return {
        outlet,
        total: all.length,
        present: all.filter((row) => row.presence !== "belum").length,
        rows: all.filter((row) => matchesFilter(row, filter)),
      }
    }
  )
}

const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: TIMEZONE,
})

/** "07.02" (WIB, Indonesian dot separator). */
export function formatTime(value: string | Date) {
  return TIME.format(
    typeof value === "string" ? new Date(value) : value
  ).replace(":", ".")
}

export function hourOf(value: string) {
  return Number(TIME.format(new Date(value)).slice(0, 2))
}

/** "Kamis, 26 Nov" */
export function formatDay(value: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: TIMEZONE,
  })
    .format(value)
    .replace(/\.$/, "")
}

/** Running or closed duration, e.g. "5j 12m" or "46m". */
export function formatDuration(fromIso: string, to: Date | string) {
  const end = typeof to === "string" ? new Date(to) : to
  const minutes = Math.max(
    0,
    Math.floor((end.getTime() - new Date(fromIso).getTime()) / 60_000)
  )
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}j ${minutes % 60}m` : `${minutes}m`
}

/** "baru saja", "12 mnt lalu", "2 jam lalu" */
export function relativeTime(iso: string, now: Date) {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return "baru saja"
  if (minutes < 60) return `${minutes} mnt lalu`
  return `${Math.floor(minutes / 60)} jam lalu`
}

export function initials(name: string) {
  const number = name.match(/\d+$/)?.[0]
  if (number) return number
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
}

export type ActivityEvent = {
  id: string
  kind: "check_in" | "check_out"
  at: string
  row: BoardRow
}

/** Latest check-in/out events, newest first. */
export function latestEvents(rows: BoardRow[], limit = 8): ActivityEvent[] {
  return rows
    .flatMap((row) => {
      if (!row.session) return []
      const events: ActivityEvent[] = [
        {
          id: `${row.session.id}-in`,
          kind: "check_in",
          at: row.session.check_in_at,
          row,
        },
      ]
      if (row.session.check_out_at)
        events.push({
          id: `${row.session.id}-out`,
          kind: "check_out",
          at: row.session.check_out_at,
          row,
        })
      return events
    })
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit)
}

export const CLOCK_TICK_MS = 60_000

/**
 * Fixture clock: starts at 08.41 and advances one minute per real minute,
 * paused while the tab is hidden (no refresh work for an unseen page).
 */
export function useFixtureClock(start: Date = FIXTURE_NOW) {
  const [now, setNow] = useState(start)
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return
      setNow((current) => new Date(current.getTime() + CLOCK_TICK_MS))
    }, CLOCK_TICK_MS)
    return () => clearInterval(id)
  }, [])
  return now
}
