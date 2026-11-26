/*
 * Offline fixture for the "Hari ini" preview (synthetic tenant without schedules).
 * Field names mirror backend AttendanceSession / attendance events
 * (`work_date`, `check_in_at`, `check_out_at`, `status`,
 * `review_indicators`, `accuracy_meters`, outlet `radius_meters`).
 * [BELUM PASTI] `distance_meters` and `photo_url` are not exposed by the API
 * yet; the names here are placeholders.
 */

import {
  PREVIEW_EMPLOYEES,
  PREVIEW_OUTLETS,
  PREVIEW_TIMEZONE,
  PREVIEW_TODAY,
  PREVIEW_TODAY_SESSIONS,
  type PreviewOutletId,
  type PreviewReviewIndicator,
} from "@/components/backoffice/preview-fixtures"

/** Synthetic tenant name, like every other preview (no real customer names). */
export const ORGANIZATION = "Organisasi Contoh"

export const TODAY = PREVIEW_TODAY
/** Fixture clock start: Kamis, 26 Nov 2026 08.41 WIB. */
export const FIXTURE_NOW = new Date("2026-11-26T08:41:00+07:00")
export const TIMEZONE = PREVIEW_TIMEZONE

export type OutletId = PreviewOutletId

export type Outlet = { id: OutletId; name: string; radius_meters: number }

export const OUTLETS: Outlet[] = PREVIEW_OUTLETS.map(
  ({ id, name, radiusMeters }) => ({
    id,
    name,
    radius_meters: radiusMeters,
  })
)

/** Supervisor sees only the outlets they are assigned to. */
export const SUPERVISOR_OUTLET_IDS: OutletId[] = ["utara"]

export type Employee = {
  id: string
  name: string
  outlet_id: OutletId
  role: "Karyawan" | "Supervisor"
}

/** Active employees only (deactivated ones never appear on the board). */
export const EMPLOYEES: Employee[] = PREVIEW_EMPLOYEES.map(
  ({ hariIniId, name, outletId, role }) => ({
    id: hariIniId,
    name,
    outlet_id: outletId,
    role: role === "supervisor" ? "Supervisor" : "Karyawan",
  })
)

export type Evidence = {
  at: string
  /** [BELUM PASTI] metres from the outlet point. */
  distance_meters: number
  accuracy_meters: number
  /** [BELUM PASTI] signed photo URL; `null` = no photo submitted. */
  photo_url: string | null
}

export type ReviewIndicator = PreviewReviewIndicator

export type Session = {
  id: string
  employee_id: string
  outlet_id: OutletId
  work_date: string
  /** [BELUM PASTI] value set; the preview only needs open vs closed. */
  status: "open" | "closed"
  check_in_at: string
  check_out_at: string | null
  check_in: Evidence
  check_out: Evidence | null
  review_indicators: ReviewIndicator[]
}

function at(time: string) {
  return `${TODAY}T${time}:00+07:00`
}

function isoTime(time: string) {
  return time.replace(".", ":")
}

function evidence(
  time: string,
  distance: number,
  accuracy = 12,
  photo: boolean = true
): Evidence {
  return {
    at: at(time),
    distance_meters: distance,
    accuracy_meters: accuracy,
    photo_url: photo ? `fixture://foto/${time}` : null,
  }
}

function session(
  employee: Employee,
  checkIn: Evidence,
  checkOut: Evidence | null,
  review_indicators: ReviewIndicator[] = []
): Session {
  return {
    id: `s-${employee.id}`,
    employee_id: employee.id,
    outlet_id: employee.outlet_id,
    work_date: TODAY,
    status: checkOut ? "closed" : "open",
    check_in_at: checkIn.at,
    check_out_at: checkOut?.at ?? null,
    check_in: checkIn,
    check_out: checkOut,
    review_indicators,
  }
}

function byId(id: string): Employee {
  const employee = EMPLOYEES.find((item) => item.id === id)
  if (!employee) throw new Error(`Unknown fixture employee ${id}`)
  return employee
}

export const SESSIONS: Session[] = [
  ...PREVIEW_TODAY_SESSIONS.map((fixture) => {
    const sharedEmployee = PREVIEW_EMPLOYEES.find(
      ({ rekapId }) => rekapId === fixture.employeeId
    )
    if (!sharedEmployee)
      throw new Error(`Unknown preview employee ${fixture.employeeId}`)

    const employee = byId(sharedEmployee.hariIniId)
    const checkIn = evidence(
      isoTime(fixture.checkIn),
      fixture.checkInEvidence.distanceMeters,
      fixture.checkInEvidence.accuracyMeters,
      fixture.checkInEvidence.photoAvailable
    )
    const checkOut = fixture.checkOut
      ? evidence(
          isoTime(fixture.checkOut),
          fixture.checkOutEvidence?.distanceMeters ?? 0,
          fixture.checkOutEvidence?.accuracyMeters ?? 12,
          fixture.checkOutEvidence?.photoAvailable ?? true
        )
      : null

    return session(employee, checkIn, checkOut, fixture.reviewIndicators)
  }),
]

export const REVIEW_LABEL: Record<ReviewIndicator, string> = {
  outside_radius: "Masuk di luar radius",
  photo_missing: "Foto masuk tidak ada",
  missing_checkout_yesterday: "Lupa absen keluar kemarin",
}

/** Average arrivals per hour over the last 4 weeks, 06.00–22.00. */
export const HOURS = Array.from({ length: 17 }, (_, index) => index + 6)
export const AVERAGE_ARRIVALS: number[] = [
  2.5, 3.8, 1.6, 0.6, 0.4, 0.8, 1.2, 2.9, 1.1, 0.5, 0.4, 0.9, 0.6, 0.3, 0.1, 0,
  0,
]
