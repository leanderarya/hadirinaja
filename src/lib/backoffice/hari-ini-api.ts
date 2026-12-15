import { apiRequest, apiUrl } from "@/lib/api"
import {
  type BoardRow,
  type HariIniEvidence,
  type HariIniOutlet,
  type HariIniSession,
  presenceOf,
} from "@/lib/backoffice/hari-ini"

/** Raw `GET /management/attendance/board` payload (see docs/backoffice/attendance-board-api.md). */
export type AttendanceBoardResponse = {
  date: string
  outlets: Array<{
    id: number
    name: string
    address: string | null
    latitude: number | null
    longitude: number | null
    radius_meters: number | null
  }>
  employees: Array<{
    employee_id: number
    name: string
    outlet_id: number
    photo_url: string | null
    state: "belum" | "bekerja" | "pulang"
    session: {
      id: number
      check_in_at: string
      check_out_at: string | null
      status: string
      home_outlet?: { id: number; name: string | null } | null
      cross_outlet_reason?: string | null
      cross_outlet_note?: string | null
      review_indicators: string[]
      check_in: ApiEvidence | null
      check_out: ApiEvidence | null
    } | null
  }>
}

type ApiEvidence = {
  event_id: number | string
  recorded_at: string
  photo_available: boolean
  expires_at: string | null
  accuracy_meters: number | null
  distance_meters: number | null
}

export type HariIniBoard = {
  date: string
  outlets: HariIniOutlet[]
  rows: BoardRow[]
}

function toEvidence(evidence: ApiEvidence | null): HariIniEvidence | null {
  if (!evidence) return null
  return {
    at: evidence.recorded_at,
    distance_meters: evidence.distance_meters,
    accuracy_meters: evidence.accuracy_meters,
    photo_available: evidence.photo_available,
    event_id: String(evidence.event_id),
  }
}

function toSession(
  session: NonNullable<AttendanceBoardResponse["employees"][number]["session"]>
): HariIniSession {
  return {
    id: String(session.id),
    status: session.status,
    check_in_at: session.check_in_at,
    check_out_at: session.check_out_at,
    home_outlet: session.home_outlet
      ? { id: String(session.home_outlet.id), name: session.home_outlet.name }
      : null,
    cross_outlet_reason: session.cross_outlet_reason ?? null,
    cross_outlet_note: session.cross_outlet_note ?? null,
    indicators: session.review_indicators,
    check_in: toEvidence(session.check_in),
    check_out: toEvidence(session.check_out),
  }
}

/**
 * The one pure adapter from the API payload to the board view model. Employees
 * whose outlet is missing from `outlets[]` are dropped: the server would only
 * omit an outlet it did not authorize.
 */
export function adaptAttendanceBoard(
  response: AttendanceBoardResponse
): HariIniBoard {
  const outlets: HariIniOutlet[] = response.outlets.map((outlet) => ({
    id: String(outlet.id),
    name: outlet.name,
    radius_meters: outlet.radius_meters,
    latitude: outlet.latitude,
    longitude: outlet.longitude,
  }))
  const outletById = new Map(outlets.map((outlet) => [outlet.id, outlet]))

  const rows: BoardRow[] = response.employees.flatMap((employee) => {
    const outlet = outletById.get(String(employee.outlet_id))
    if (!outlet) return []
    const session = employee.session ? toSession(employee.session) : null
    return [
      {
        employee: {
          id: String(employee.employee_id),
          name: employee.name,
          outlet_id: outlet.id,
        },
        outlet,
        session,
        presence: presenceOf(session),
        indicators: employee.session?.review_indicators ?? [],
      },
    ]
  })

  return { date: response.date, outlets, rows }
}

/**
 * One board read per load, for every outlet in the caller's scope. The outlet
 * filter is applied client-side, exactly like the preview: no per-outlet calls.
 */
export async function fetchAttendanceBoard(
  date: string,
  signal?: AbortSignal
): Promise<HariIniBoard> {
  const payload = await apiRequest<AttendanceBoardResponse>(
    `/management/attendance/board?date=${encodeURIComponent(date)}`,
    { signal }
  )
  return adaptAttendanceBoard(payload)
}

/** Auth-aware URL for the evidence binary shown by the detail photos. */
export function evidencePhotoUrl(eventId: string) {
  return apiUrl(`/management/attendance/events/${eventId}/evidence`)
}
