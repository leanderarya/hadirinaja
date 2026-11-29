/*
 * DEV fixture for the "Hari ini" preview (synthetic tenant without schedules).
 * The shapes are the shared view model in `@/lib/backoffice/hari-ini`, so the
 * preview and the production page render the same components.
 */

import {
  PREVIEW_EMPLOYEES,
  PREVIEW_OUTLETS,
  PREVIEW_TODAY,
  PREVIEW_TODAY_SESSIONS,
} from "@/components/backoffice/preview-fixtures"
import type { HariIniOutlet, HariIniSession } from "@/lib/backoffice/hari-ini"

/** Synthetic tenant name, like every other preview (no real customer names). */
export const ORGANIZATION = "Organisasi Contoh"

export const TODAY = PREVIEW_TODAY
/** Fixture clock start: Kamis, 26 Nov 2026 08.41 WIB. */
export const FIXTURE_NOW = new Date("2026-11-26T08:41:00+07:00")

export type OutletId = string

export const OUTLETS: HariIniOutlet[] = PREVIEW_OUTLETS.map(
  ({ id, name, radiusMeters, latitude, longitude }) => ({
    id,
    name,
    radius_meters: radiusMeters,
    latitude,
    longitude,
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

function at(time: string) {
  return `${TODAY}T${time}:00+07:00`
}

function isoTime(time: string) {
  return time.replace(".", ":")
}

function session(
  employee: Employee,
  checkIn: { time: string; distance: number; accuracy: number; photo: boolean },
  checkOut: {
    time: string
    distance: number
    accuracy: number
    photo: boolean
  } | null,
  review_indicators: string[]
): HariIniSession {
  return {
    id: `s-${employee.id}`,
    status: checkOut ? "closed" : "open",
    check_in_at: at(isoTime(checkIn.time)),
    check_out_at: checkOut ? at(isoTime(checkOut.time)) : null,
    indicators: review_indicators,
    check_in: {
      at: at(isoTime(checkIn.time)),
      distance_meters: checkIn.distance,
      accuracy_meters: checkIn.accuracy,
      photo_available: checkIn.photo,
    },
    check_out: checkOut
      ? {
          at: at(isoTime(checkOut.time)),
          distance_meters: checkOut.distance,
          accuracy_meters: checkOut.accuracy,
          photo_available: checkOut.photo,
        }
      : null,
  }
}

export type FixtureSession = {
  employee: Employee
  session: HariIniSession
}

export const SESSIONS: FixtureSession[] = PREVIEW_TODAY_SESSIONS.map(
  (fixture) => {
    const sharedEmployee = PREVIEW_EMPLOYEES.find(
      ({ rekapId }) => rekapId === fixture.employeeId
    )
    if (!sharedEmployee)
      throw new Error(`Unknown preview employee ${fixture.employeeId}`)

    const employee = EMPLOYEES.find(
      (item) => item.id === sharedEmployee.hariIniId
    )
    if (!employee)
      throw new Error(`Unknown fixture employee ${sharedEmployee.hariIniId}`)

    return {
      employee,
      session: session(
        employee,
        {
          time: fixture.checkIn,
          distance: fixture.checkInEvidence.distanceMeters,
          accuracy: fixture.checkInEvidence.accuracyMeters,
          photo: fixture.checkInEvidence.photoAvailable,
        },
        fixture.checkOut
          ? {
              time: fixture.checkOut,
              distance: fixture.checkOutEvidence?.distanceMeters ?? 0,
              accuracy: fixture.checkOutEvidence?.accuracyMeters ?? 12,
              photo: fixture.checkOutEvidence?.photoAvailable ?? true,
            }
          : null,
        [...fixture.reviewIndicators]
      ),
    }
  }
)
