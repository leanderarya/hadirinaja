/**
 * Pure adapter from `GET /management/reports/attendance` rows to the Rekap
 * view model. One function per concern; nothing here touches the network, so
 * every shape conversion is unit tested in `rekap-report.test.ts`.
 */
import { parseInstant } from "@/lib/instant"
import {
  type Employee,
  type Outlet,
  REKAP_TIMEZONE,
  type Session,
  type SessionEvidence,
} from "@/routes/dev-backoffice-rekap/-data"

/** One `sessions[].events[]` entry of an attendance report row. */
export type ReportEvent = {
  id: number
  type: string
  origin: string
  recorded_at: string
  available: boolean
  expires_at: string | null
  accuracy_meters: number | null
  distance_meters: number | null
}

export type ReportSession = {
  id: number
  timezone: string | null
  recording_status: string
  effective: {
    check_in_at: string | null
    check_out_at: string | null
    duration_seconds: number | null
    scheduled_duration_seconds?: number | null
    overtime_seconds?: number | null
    basis?: "schedule" | "raw"
  }
  events?: ReportEvent[]
  correction: {
    request_id: number
    decision_id: number
    actor_user_id: number
    /** Resolved server-side: the acting manager's name and role, or null. */
    actor: { name: string; role: "owner" | "supervisor" | null } | null
    decided_at: string
    classification: string
    reason: string
  } | null
}

export type ReportRow = {
  work_date: string
  employee: { id: number; name: string; identity_deleted?: boolean }
  outlets: Array<{ id: number; name: string }>
  sessions: ReportSession[]
  reconstructions?: Array<{
    source_id: number
    decision_id: number
    effective: {
      check_in_at: string
      check_out_at: string
      timezone: string
      outlet_id: number
      duration_seconds?: number | null
      scheduled_duration_seconds?: number | null
      overtime_seconds?: number | null
      basis?: "schedule" | "raw"
    }
  }>
  /** Total effective duration of the workday, including reconstructions. */
  effective_duration_seconds: number | null
  review: {
    status: string
    indicators: string[]
    unreviewed_indicators: string[]
  }
  pending_correction_request_ids?: number[]
}

export type ReportPage = {
  data: ReportRow[]
  pagination: {
    current_page: number
    last_page: number
    has_more: boolean
  }
}

const clockFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  timeZone: REKAP_TIMEZONE,
})
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  month: "2-digit",
  timeZone: REKAP_TIMEZONE,
  year: "numeric",
})

/** An ISO instant → the WIB wall clock the UI shows: "07.35". */
export function wibClock(iso: string | null): string {
  if (!iso) return "—"
  const time = parseInstant(iso)
  if (!Number.isFinite(time)) return "—"
  const parts = clockFormatter.formatToParts(new Date(time))
  const hour = parts.find(({ type }) => type === "hour")?.value ?? "00"
  const minute = parts.find(({ type }) => type === "minute")?.value ?? "00"
  return `${hour}.${minute}`
}

/** An ISO instant → its WIB calendar date, "YYYY-MM-DD". */
export function wibDate(iso: string | null): string {
  if (!iso) return ""
  const time = parseInstant(iso)
  if (!Number.isFinite(time)) return ""
  return dateFormatter.format(new Date(time))
}

const EVIDENCE_TYPES = new Set(["check_in", "check_out"])

/** Builds the evidence binary URL for an event; the app owns the API base. */
export type PhotoUrlBuilder = (eventId: number) => string

/** One report event → one UI evidence slot; events of other types are dropped. */
export function mapEvidence(
  event: ReportEvent,
  photoUrl?: PhotoUrlBuilder
): SessionEvidence[] {
  if (!EVIDENCE_TYPES.has(event.type)) return []
  return [
    {
      event_id: event.id,
      type: event.type as SessionEvidence["type"],
      available: event.available,
      expires_at: event.expires_at,
      accuracy_meters: event.accuracy_meters,
      distance_meters: event.distance_meters,
      // Only fetch a binary the server says is still available.
      photo_url: event.available && photoUrl ? photoUrl(event.id) : null,
    },
  ]
}

/**
 * A checkout is "next day" when its WIB date is after the work date. The work
 * date is the outlet's own calendar day, WIB for every Cepat Kopi outlet.
 */
export function checkoutCrossesDay(
  workDate: string,
  checkOutAt: string | null
): boolean {
  if (!checkOutAt) return false
  const date = wibDate(checkOutAt)
  return date !== "" && date > workDate
}

function minutesOf(seconds: number | null | undefined) {
  return seconds === null || seconds === undefined
    ? null
    : Math.round(seconds / 60)
}

/**
 * Collapses the report's one-workday row into the single session the Rekap day
 * list renders. The duration is the row total, so a reconstructed day still
 * matches the KPI. A row with neither a session nor a reconstruction has no day.
 */
export function mapSession(
  row: ReportRow,
  photoUrl?: PhotoUrlBuilder
): Session | null {
  const session = row.sessions[0]
  const reconstruction = row.reconstructions?.[0]
  const durationMinutes = minutesOf(row.effective_duration_seconds)
  const review = {
    reviewIndicators: row.review.indicators,
    reviewPending: row.review.status === "pending",
  }
  if (!session) {
    if (!reconstruction) return null
    return {
      id: `${row.employee.id}-${row.work_date}-reconstruction`,
      apiId: 0,
      date: row.work_date,
      checkIn: wibClock(reconstruction.effective.check_in_at),
      checkOut: wibClock(reconstruction.effective.check_out_at),
      checkOutNextDay: checkoutCrossesDay(
        row.work_date,
        reconstruction.effective.check_out_at
      ),
      durationMinutes,
      evidence: [],
      ...review,
    }
  }
  const checkInAt = session.effective.check_in_at
  const checkOutAt = session.effective.check_out_at
  return {
    id: `${row.employee.id}-${row.work_date}`,
    apiId: session.id,
    date: row.work_date,
    checkIn: wibClock(checkInAt),
    checkOut: checkOutAt ? wibClock(checkOutAt) : null,
    checkOutNextDay: checkoutCrossesDay(row.work_date, checkOutAt),
    durationMinutes,
    evidence: (session.events ?? []).flatMap((event) =>
      mapEvidence(event, photoUrl)
    ),
    // A pending correction hides the edit controls. The report row carries only
    // the request id, not the proposed times.
    pendingRequest: (row.pending_correction_request_ids ?? []).length > 0,
    ...review,
  }
}

/**
 * The correction note for a row. The API resolves the decision's
 * `actor_user_id` to `actor: { name, role }`; when it cannot, the label stays
 * neutral instead of guessing the manager's role from the classification.
 */
export function mapCorrection(
  row: ReportRow
): Session["administrativeCorrection"] | undefined {
  const correction = row.sessions[0]?.correction
  if (!correction) return undefined
  const actor = correction.actor
  return {
    actor: "lain",
    ...(actor?.name ? { actorName: actor.name } : {}),
    ...(actor ? { actorRole: actor.role } : {}),
    kind: "adjust",
    reason: correction.reason,
  }
}

/** The outlet of the row, in the UI's outlet shape. */
export function outletFromRow(
  row: ReportRow,
  timezone = REKAP_TIMEZONE
): Outlet | undefined {
  const outlet = row.outlets[0]
  if (!outlet) return undefined
  return {
    id: String(outlet.id),
    apiId: outlet.id,
    name: outlet.name,
    timezone: row.sessions[0]?.timezone ?? timezone,
    opensAt: "",
  }
}

/**
 * Groups every report row per employee. Rows arrive newest-first across pages,
 * so each employee's days are sorted ascending to match the day strip.
 */
export function groupEmployees(
  rows: readonly ReportRow[],
  photoUrl?: PhotoUrlBuilder
): Employee[] {
  const byId = new Map<number, Employee>()
  for (const row of rows) {
    const outlet = outletFromRow(row)
    const session = mapSession(row, photoUrl)
    const correction = mapCorrection(row)
    const existing = byId.get(row.employee.id)
    if (!existing) {
      byId.set(row.employee.id, {
        id: String(row.employee.id),
        apiId: row.employee.id,
        name: row.employee.name,
        identityDeleted: row.employee.identity_deleted === true,
        outletId: String(outlet?.apiId ?? ""),
        outlet,
        sessions: session
          ? [{ ...session, administrativeCorrection: correction }]
          : [],
      })
      continue
    }
    if (session)
      existing.sessions.push({
        ...session,
        administrativeCorrection: correction,
      })
  }
  const employees = [...byId.values()]
  for (const employee of employees)
    employee.sessions.sort((a, b) => a.date.localeCompare(b.date))
  return employees
}
