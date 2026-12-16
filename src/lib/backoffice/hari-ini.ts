import { crossOutletReasonLabel } from "@/lib/attendance-presentation"
import { toInstantDate } from "@/lib/instant"

export { crossOutletReasonLabel }

/** WIB calendar used by every Hari ini read and label. */
export const HARI_INI_TIMEZONE = "Asia/Jakarta"

/** Today's `YYYY-MM-DD` on the Asia/Jakarta calendar. */
export function todayInWib(now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: HARI_INI_TIMEZONE,
  }).format(now)
}

/** Today's presence on the board. No schedule lookup: only "belum absen". */
export type Presence = "bekerja" | "pulang" | "belum"

/** KPI tabs, which double as the board filter. */
export type BoardFilter = Presence | "dicek"

export const BOARD_FILTERS = ["bekerja", "pulang", "belum", "dicek"] as const

export const PRESENCE_LABEL: Record<Presence, string> = {
  bekerja: "Sedang bekerja",
  pulang: "Sudah pulang",
  belum: "Belum absen",
}

export type HariIniEvidence = {
  /** `recorded_at`, ISO-8601 UTC. */
  at: string
  /** Metres from the outlet point, computed by the server. */
  distance_meters: number | null
  accuracy_meters: number | null
  /** False when there is no evidence or it aged out of retention. */
  photo_available: boolean
  /**
   * Attendance event the photo binary is served from. Set by the API adapter;
   * the DEV fixture leaves it unset and draws generated art instead.
   */
  event_id?: string
}

export type HariIniSession = {
  id: string
  status: string
  check_in_at: string
  check_out_at: string | null
  /** Present when the employee checked in at a non-home outlet. */
  home_outlet?: { id: string; name: string | null } | null
  cross_outlet_reason?: string | null
  cross_outlet_note?: string | null
  /** Server review indicators (`review_indicators`). */
  indicators: string[]
  check_in: HariIniEvidence | null
  check_out: HariIniEvidence | null
}

export type HariIniEmployee = {
  id: string
  name: string
  outlet_id: string
  /** Absent in production: the employee profile has no role. */
  role?: string
}

export type HariIniOutlet = {
  id: string
  name: string
  radius_meters: number | null
  latitude?: number | null
  longitude?: number | null
}

export type BoardRow = {
  employee: HariIniEmployee
  outlet: HariIniOutlet
  session: HariIniSession | null
  presence: Presence
  /** `session.indicators` when present, else empty. */
  indicators: string[]
}

export type OutletGroup = {
  outlet: HariIniOutlet
  /** Every active employee of the outlet (for "3 dari 4 hadir"). */
  total: number
  present: number
  rows: BoardRow[]
}

export function presenceOf(session: HariIniSession | null): Presence {
  if (!session) return "belum"
  return session.check_out_at ? "pulang" : "bekerja"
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
  outlets: readonly HariIniOutlet[],
  filter: BoardFilter | null
): OutletGroup[] {
  return outlets.map((outlet) => {
    const all = rows.filter((row) => row.outlet.id === outlet.id)
    return {
      outlet,
      total: all.length,
      present: all.filter((row) => row.presence !== "belum").length,
      rows: all.filter((row) => matchesFilter(row, filter)),
    }
  })
}

const REVIEW_INDICATOR_LABEL: Record<string, string> = {
  // Backend values (`ApprovalWorkflowService` / attendance review).
  missing_checkout: "Lupa absen keluar",
  potential_absence: "Belum ada presensi",
  approved_leave_with_recorded_attendance: "Izin tapi presensi tercatat",
  cross_outlet_checkin: "Beda outlet",
  duration_unscheduled: "Tanpa jadwal",
  // DEV preview fixture values, kept so the preview reads the same.
  outside_radius: "Masuk di luar radius",
  photo_missing: "Foto masuk tidak ada",
  missing_checkout_yesterday: "Lupa absen keluar kemarin",
}

/** Short Indonesian label; unknown values fall back to "Perlu dicek". */
export function reviewIndicatorLabel(value: string) {
  return REVIEW_INDICATOR_LABEL[value] ?? "Perlu dicek"
}

const TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: HARI_INI_TIMEZONE,
})

/** "07.02" (WIB, Indonesian dot separator). */
export function formatTime(value: string | Date) {
  const date = typeof value === "string" ? toInstantDate(value) : value
  if (!date) return "—"
  return TIME.format(date).replace(":", ".")
}

/** WIB hour (0–23) of an ISO timestamp; -1 when it cannot be parsed. */
export function hourOf(value: string) {
  const date = toInstantDate(value)
  if (!date) return -1
  return Number(TIME.format(date).slice(0, 2))
}

/** "Kamis, 26 Nov" */
export function formatDay(value: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: HARI_INI_TIMEZONE,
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
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("") || "?"
  ).toUpperCase()
}

export type ActivityEvent = {
  id: string
  kind: "check_in" | "check_out"
  at: string
  row: BoardRow
}

/**
 * Latest check-in/out events, newest first. When `date` is given only events
 * recorded on that WIB calendar day are kept.
 */
export function latestEvents(
  rows: BoardRow[],
  limit = 8,
  date?: string
): ActivityEvent[] {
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
    .filter((event) => !date || todayInWib(new Date(event.at)) === date)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit)
}

/** Arrival bars span 06.00–22.00 WIB. */
export const HOURS = Array.from({ length: 17 }, (_, index) => index + 6)

export function arrivalsByHour(rows: BoardRow[]) {
  return HOURS.map(
    (hour) =>
      rows.filter(
        (row) => row.session && hourOf(row.session.check_in_at) === hour
      ).length
  )
}
