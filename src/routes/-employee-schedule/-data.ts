import type {
  PersonalWeekPayload,
  PublishedShiftDay,
} from "../-employee-requests/-data"
import { effectiveShiftChangeStatus } from "../-employee-requests/-data"
import {
  formatShiftClock,
  formatShortDate,
  jakartaDate,
  parseIsoWorkDate,
  type ShiftChangeRecord,
  shiftDate,
} from "../-employee-requests/-labels"

export type { PersonalWeekPayload, PublishedShiftDay }

export type ResolvedDayKind =
  | "scheduled"
  | "rest"
  | "unscheduled"
  | "outlet_closed"
  | "problem"

export type ResolvedDayState = {
  workDate: string
  kind: ResolvedDayKind
  day: PublishedShiftDay | null
  holidays: string[]
}

export function isManagerRole(roles: readonly string[]): boolean {
  return roles.some((role) => role === "owner" || role === "supervisor")
}

export function resolveScheduleTimezone(
  days: readonly PublishedShiftDay[] | undefined
): string {
  const found = days?.find((day) => Boolean(day.timezone))?.timezone
  return found || "Asia/Jakarta"
}

export function workDateInTimezone(nowMs: number, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(nowMs))
  } catch {
    return jakartaDate(nowMs)
  }
}

export function msUntilNextMidnightInZone(
  nowServerMs: number,
  timeZone: string
): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(nowServerMs))
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0)
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0)
    const second = Number(parts.find((p) => p.type === "second")?.value ?? 0)
    const ms = ((nowServerMs % 1000) + 1000) % 1000
    const remaining =
      ((23 - hour) * 3600 + (59 - minute) * 60 + (60 - second)) * 1000 - ms + 50
    return Math.min(Math.max(remaining, 100), 2_147_483_647)
  } catch {
    return 60_000
  }
}

export function resolveWeekDays(
  weekMonday: string,
  days: readonly PublishedShiftDay[]
): ResolvedDayState[] {
  return Array.from({ length: 7 }, (_, index) => {
    const workDate = shiftDate(weekMonday, index)
    const matches = days.filter((day) => day.work_date === workDate)
    if (matches.length !== 1) {
      return { workDate, kind: "problem", day: null, holidays: [] }
    }

    const day = matches[0]
    const holidays = (day.holiday_references ?? [])
      .map((ref) => ref.name)
      .filter(Boolean)

    const validStatus =
      day.status === "scheduled" ||
      day.status === "rest" ||
      day.status === "unscheduled"
    const hasContradictoryShape =
      !validStatus ||
      (day.status === "scheduled" && (!day.shift || !day.scheduled_start)) ||
      ((day.status === "rest" || day.status === "unscheduled") &&
        Boolean(day.shift || day.scheduled_start))

    if (hasContradictoryShape) {
      return { workDate, kind: "problem", day, holidays }
    }

    // Ignore attendance_policy_missing on days without a shift (unscheduled/rest).
    const hasShift = day.status === "scheduled" && day.shift !== null
    const relevantConflicts = (day.conflicts ?? []).filter(
      (conflict) => hasShift || conflict !== "attendance_policy_missing"
    )

    if (relevantConflicts.includes("outlet_closed")) {
      return { workDate, kind: "outlet_closed", day, holidays }
    }
    if (relevantConflicts.length > 0) {
      return { workDate, kind: "problem", day, holidays }
    }

    return {
      workDate,
      kind: day.status as "scheduled" | "rest" | "unscheduled",
      day,
      holidays,
    }
  })
}

export function isAllUnscheduledWeek(
  resolvedDays: readonly ResolvedDayState[]
): boolean {
  return (
    resolvedDays.length === 7 &&
    resolvedDays.every((day) => day.kind === "unscheduled")
  )
}

export function hasMultipleOutletsInWeek(
  resolvedDays: readonly ResolvedDayState[]
): boolean {
  const outlets = new Set<string>()
  for (const item of resolvedDays) {
    if (item.kind !== "scheduled" || !item.day?.outlet) continue
    const key =
      item.day.outlet.id !== undefined
        ? `id:${item.day.outlet.id}`
        : `name:${item.day.outlet.name}`
    outlets.add(key)
    if (outlets.size > 1) return true
  }
  return false
}

export function findNextScheduledShift(
  afterDate: string,
  weeks: ReadonlyArray<readonly ResolvedDayState[] | undefined>
): ResolvedDayState | null {
  const candidates: ResolvedDayState[] = []
  for (const week of weeks) {
    if (!week) continue
    for (const day of week) {
      if (day.kind === "scheduled" && day.workDate > afterDate) {
        candidates.push(day)
      }
    }
  }
  if (candidates.length === 0) return null
  candidates.sort((a, b) => a.workDate.localeCompare(b.workDate))
  return candidates[0]
}

export function hasEligibleSwapShift(
  days: readonly PublishedShiftDay[],
  nowMs: number
): boolean {
  return days.some((day) => {
    const entryId = day.provenance.entry_id
    return (
      day.status === "scheduled" &&
      day.provenance.source === "published_roster" &&
      Boolean(entryId) &&
      Boolean(day.scheduled_start) &&
      Date.parse(day.scheduled_start as string) > nowMs
    )
  })
}

export function pendingIncomingSwapNotice(
  changes: readonly ShiftChangeRecord[],
  employeeId: number | null,
  clockMs: number,
  serverOffsetMs: number
): { text: string } | null {
  if (employeeId === null) return null
  const pending = changes.filter(
    (change) =>
      change.recipient_id === employeeId &&
      effectiveShiftChangeStatus(change, clockMs, serverOffsetMs) === "pending"
  )
  if (pending.length === 0) return null
  if (pending.length > 1) {
    return {
      text: `${pending.length} permintaan tukar shift menunggu jawaban Anda`,
    }
  }
  const only = pending[0]
  const requester = only.requester_name || "Rekan"
  const date = formatShortDate(only.source_date)
  return {
    text:
      only.kind === "replacement"
        ? `${requester} minta digantikan ${date}`
        : `${requester} minta tukar shift ${date}`,
  }
}

export function nextPendingExpiryMs(
  changes: readonly ShiftChangeRecord[],
  nowServerMs: number
): number | null {
  const upcoming = changes
    .filter((change) => change.status === "pending" && change.expires_at)
    .map((change) => Date.parse(change.expires_at ?? ""))
    .filter((at) => at > nowServerMs)
  return upcoming.length > 0 ? Math.min(...upcoming) : null
}

export function forbiddenScheduleMessage(serverMessage?: string): string {
  if (serverMessage?.toLowerCase().includes("terhubung")) {
    return "Akun Anda belum terhubung ke data karyawan. Hubungi pengelola."
  }
  return "Akses ke jadwal tidak tersedia untuk akun Anda. Hubungi pengelola."
}

export function formatRowShortDate(workDate: string): string {
  const date = parseIsoWorkDate(workDate)
  if (!date) return workDate
  const parts = new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  }).formatToParts(date)
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? ""
  const day = parts.find((p) => p.type === "day")?.value ?? ""
  return `${weekday} ${day}`.trim()
}

/** Managers often put the hours in the shift name; the row already shows them. */
export function shiftDisplayName(name: string | null | undefined): string {
  return (name ?? "")
    .replace(
      /[\s(,]*\d{1,2}[.:]\d{2}\s*[-\u2013]\s*\d{1,2}[.:]\d{2}\)?\s*$/,
      ""
    )
    .trim()
}

export function formatShiftTimeRange(
  startTime: string,
  endTime: string
): string {
  return `${formatShiftClock(startTime)}\u2013${formatShiftClock(endTime)}`
}
