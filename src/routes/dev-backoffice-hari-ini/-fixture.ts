/*
 * Offline fixture for the "Hari ini" preview (synthetic tenant without schedules).
 * Field names mirror backend AttendanceSession / attendance events
 * (`work_date`, `check_in_at`, `check_out_at`, `status`,
 * `review_indicators`, `accuracy_meters`, outlet `radius_meters`).
 * [BELUM PASTI] `distance_meters` and `photo_url` are not exposed by the API
 * yet; the names here are placeholders.
 */

/** Synthetic tenant name, like every other preview (no real customer names). */
export const ORGANIZATION = "Organisasi Contoh"

export const TODAY = "2026-11-26"
/** Fixture clock start: Kamis, 26 Nov 2026 08.41 WIB. */
export const FIXTURE_NOW = new Date("2026-11-26T08:41:00+07:00")
export const TIMEZONE = "Asia/Jakarta"

export type OutletId = "utara" | "selatan" | "timur" | "barat"

export type Outlet = { id: OutletId; name: string; radius_meters: number }

export const OUTLETS: Outlet[] = [
  { id: "utara", name: "Outlet Utara", radius_meters: 50 },
  { id: "selatan", name: "Outlet Selatan", radius_meters: 100 },
  { id: "timur", name: "Outlet Timur", radius_meters: 100 },
  { id: "barat", name: "Outlet Barat", radius_meters: 100 },
]

/** Supervisor sees only the outlets they are assigned to. */
export const SUPERVISOR_OUTLET_IDS: OutletId[] = ["utara"]

export type Employee = {
  id: string
  name: string
  outlet_id: OutletId
  role: "Karyawan" | "Supervisor"
}

/** Active employees only (deactivated ones never appear on the board). */
export const EMPLOYEES: Employee[] = [
  {
    id: "k01",
    name: "Karyawan Contoh 01",
    outlet_id: "utara",
    role: "Karyawan",
  },
  {
    id: "k02",
    name: "Karyawan Contoh 02",
    outlet_id: "utara",
    role: "Supervisor",
  },
  {
    id: "k03",
    name: "Karyawan Contoh 03",
    outlet_id: "utara",
    role: "Karyawan",
  },
  {
    id: "k04",
    name: "Karyawan Contoh 04",
    outlet_id: "utara",
    role: "Karyawan",
  },
  {
    id: "k05",
    name: "Karyawan Contoh 05",
    outlet_id: "selatan",
    role: "Karyawan",
  },
  {
    id: "k06",
    name: "Karyawan Contoh 06",
    outlet_id: "selatan",
    role: "Karyawan",
  },
  {
    id: "k07",
    name: "Karyawan Contoh 07",
    outlet_id: "selatan",
    role: "Karyawan",
  },
  {
    id: "k08",
    name: "Karyawan Contoh 08",
    outlet_id: "timur",
    role: "Karyawan",
  },
  {
    id: "k09",
    name: "Karyawan Contoh 09",
    outlet_id: "timur",
    role: "Karyawan",
  },
]

export type Evidence = {
  at: string
  /** [BELUM PASTI] metres from the outlet point. */
  distance_meters: number
  accuracy_meters: number
  /** [BELUM PASTI] signed photo URL; `null` = no photo submitted. */
  photo_url: string | null
}

export type ReviewIndicator =
  | "outside_radius"
  | "photo_missing"
  | "missing_checkout_yesterday"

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
  session(byId("k01"), evidence("06:55", 140, 9), null, ["outside_radius"]),
  session(byId("k02"), evidence("07:48", 18, 11), null),
  session(byId("k03"), evidence("06:02", 12), evidence("08:05", 15)),
  session(byId("k05"), evidence("07:02", 24, 14), null, [
    "missing_checkout_yesterday",
  ]),
  session(byId("k06"), evidence("07:55", 31, 18), null),
  session(byId("k07"), evidence("06:10", 9), evidence("08:20", 22)),
  session(byId("k08"), evidence("07:10", 40, 20), null),
  session(byId("k09"), evidence("08:12", 16, 8), null),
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
