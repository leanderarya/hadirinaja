import { useEffect, useState } from "react"

import type { BoardRow } from "@/lib/backoffice/hari-ini"
import {
  EMPLOYEES,
  FIXTURE_NOW,
  OUTLETS,
  type OutletId,
  SESSIONS,
} from "./-fixture"

export {
  type ActivityEvent,
  arrivalsByHour,
  BOARD_FILTERS,
  type BoardFilter,
  filterCounts,
  formatDay,
  formatDuration,
  formatTime,
  groupByOutlet,
  latestEvents,
  type OutletGroup,
  PRESENCE_LABEL,
  type Presence,
} from "@/lib/backoffice/hari-ini"

/**
 * Fixture board: every active employee of the given outlets, joined with the
 * fixture sessions. The DEV preview needs the `noSessions` switch to show its
 * "kosong" state; production always reads a server-built board.
 */
export function boardRows(
  outletIds: readonly OutletId[],
  { noSessions = false }: { noSessions?: boolean } = {}
): BoardRow[] {
  return EMPLOYEES.filter((employee) =>
    outletIds.includes(employee.outlet_id)
  ).map((employee) => {
    const outlet = OUTLETS.find((item) => item.id === employee.outlet_id)
    if (!outlet) throw new Error(`Unknown fixture outlet ${employee.outlet_id}`)
    const session = noSessions
      ? null
      : (SESSIONS.find((item) => item.employee.id === employee.id)?.session ??
        null)
    return {
      employee,
      outlet,
      session,
      presence: !session
        ? "belum"
        : session.check_out_at
          ? "pulang"
          : "bekerja",
      indicators: session?.indicators ?? [],
    }
  })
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
