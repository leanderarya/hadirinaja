/**
 * Offline fixture + pure helpers for the DEV "Rekap" preview. No network.
 * Times use the Indonesian dotted format ("08.10") so they can feed the
 * shared Perlu ditindak timeline unchanged.
 */

import {
  PREVIEW_EMPLOYEES,
  PREVIEW_OUTLETS,
  PREVIEW_TODAY,
  PREVIEW_TODAY_SESSIONS,
  type PreviewTodaySession,
} from "@/components/backoffice/preview-fixtures"
import { type Coordinates, distanceMeters } from "@/lib/geofence"

export type CorrectionKind = "close" | "record" | "adjust"
/** `lain` = a correction made by a manager the row does not attribute. */
export type CorrectionActor = "owner" | "supervisor" | "lain"

/**
 * One photo per attendance event. Mirrors `sessions[].events[]` of the
 * management report row (`id`, `type`, `available`, `expires_at`,
 * `accuracy_meters`, `distance_meters`); the image itself is
 * GET /management/attendance/events/{event}/evidence (jpeg/webp binary, 404
 * "Bukti kehadiran tidak tersedia." when gone).
 */
export type SessionEvidence = {
  event_id: number
  type: "check_in" | "check_out"
  available: boolean
  /** Retention end from the API; null when the event carries no evidence. */
  expires_at: string | null
  /** attendance_events.location_accuracy_meters. */
  accuracy_meters: number | null
  /** API-computed distance to the outlet point. Absent in the preview fixture. */
  distance_meters?: number | null
  /** Production: the evidence binary URL. The preview renders a generated photo. */
  photo_url?: string | null
  /** Preview fixture only: raw event point, used to derive the distance. */
  location_latitude?: number
  location_longitude?: number
}

/** A Supervisor correction awaiting the Owner's decision (202, applied=false). */
export type PendingCorrection = {
  kind: CorrectionKind
  checkIn: string
  checkOut: string
  checkOutNextDay: boolean
  reason: string
}

export type Session = {
  id: string
  /** Backend attendance session id (corrections endpoint path). */
  apiId: number
  date: string
  checkIn: string
  /** null = no checkout recorded. */
  checkOut: string | null
  /** Checkout belongs to the calendar day after `date`. */
  checkOutNextDay?: boolean
  /** API `effective.duration_seconds`; preferred over recomputing from times. */
  durationMinutes?: number | null
  /** Set when a manager changed or created this record. */
  administrativeCorrection?: {
    /**
     * "owner"/"supervisor" only when known for certain (the preview assigns it).
     * A production row keeps "lain" and carries the server-resolved name/role.
     */
    actor: CorrectionActor
    /** Resolved actor name, when the loaded data can supply one. */
    actorName?: string
    /** The actor's tenant role, shown next to the name when the API resolves it. */
    actorRole?: "owner" | "supervisor" | null
    kind: CorrectionKind
    reason: string
  }
  pendingCorrection?: PendingCorrection
  /** A correction request is awaiting a decision, without the proposed times. */
  pendingRequest?: boolean
  /** Fixture-only "Tandai perlu dicek"; the V1 production page hides it. */
  flagged?: boolean
  /** `review.indicators` of the report row. */
  reviewIndicators?: string[]
  /** `review.status === "pending"` of the report row. */
  reviewPending?: boolean
  evidence: SessionEvidence[]
}

export type Outlet = {
  id: string
  /** Backend `effective_outlet_id` mirror. */
  apiId: number
  name: string
  /** Outlet calendar timezone. */
  timezone: string
  photoRequired?: boolean
  /** Opening time. Not in the API; fixture only, so the form helper is optional. */
  opensAt: string
  /**
   * Outlet point (outlets.latitude / outlets.longitude). Only the preview
   * fixture carries it; the production rows use the API `distance_meters`.
   */
  latitude?: number
  longitude?: number
  /**
   * Outlet closing time for the "jam tutup" helpers. Not in the API (no
   * schedules for Cepat Kopi) — fixture only, [BELUM PASTI].
   */
  closingTime?: string
}

export type Employee = {
  id: string
  /** Backend `employee_id` mirror. */
  apiId: number
  name: string
  identityDeleted?: boolean
  outletId: string
  /** API outlet of the report rows; takes precedence over the fixture list. */
  outlet?: Outlet
  sessions: Session[]
  /** Reconstruction for an unrecorded day awaiting a Supervisor decision. */
  pendingRecords?: (PendingCorrection & { date: string })[]
}

export type DayStatus =
  | "complete"
  | "missing-checkout"
  | "working"
  | "empty"
  | "future"

export type Totals = {
  days: number
  minutes: number
  /** Days that need a look: missing checkout or flagged by the Owner. */
  issues: number
  /** Of `issues`, the days with no checkout. */
  missing: number
  /** Of `issues`, the days flagged with "Tandai perlu dicek". */
  flagged: number
}

/** Fixture "now": Thursday 26 Nov 2026, late morning. */
export const TODAY = PREVIEW_TODAY

/** The preview fixture outlets always carry a point; production ones need not. */
export type FixtureOutlet = Outlet & { latitude: number; longitude: number }

export const OUTLETS: FixtureOutlet[] = PREVIEW_OUTLETS.filter(
  ({ id }) => id !== "barat"
).map(
  ({
    id,
    apiId,
    name,
    timezone,
    opensAt,
    latitude,
    longitude,
    closingTime,
  }) => {
    if (apiId === undefined) throw new Error(`Missing API id for outlet ${id}`)
    return {
      id,
      apiId,
      name,
      timezone,
      opensAt,
      latitude,
      longitude,
      closingTime,
    }
  }
)

export function outletOf(outletId: string): FixtureOutlet {
  return OUTLETS.find(({ id }) => id === outletId) ?? OUTLETS[0]
}

/**
 * The outlet an employee belongs to. Production rows carry the API outlet on
 * the employee; only the preview ids resolve against the fixture list, so a
 * production row with no outlet gets a neutral placeholder rather than a
 * fixture outlet.
 */
export function outletForEmployee(employee: Employee): Outlet {
  if (employee.outlet) return employee.outlet
  const fixture = OUTLETS.find(({ id }) => id === employee.outletId)
  if (fixture) return fixture
  return {
    id: employee.outletId,
    apiId: 0,
    name: "Tanpa outlet",
    timezone: REKAP_TIMEZONE,
    opensAt: "",
  }
}

// ---------- dates (UTC math only: never depends on the machine timezone) ----

const WEEKDAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"]
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
]

function toUtc(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

export function isValidCalendarDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const value = new Date(`${date}T00:00:00Z`)
  return (
    Number.isFinite(value.getTime()) &&
    value.toISOString().slice(0, 10) === date
  )
}

function fromUtc(date: Date) {
  return date.toISOString().slice(0, 10)
}

export function addDays(date: string, amount: number) {
  const value = toUtc(date)
  value.setUTCDate(value.getUTCDate() + amount)
  return fromUtc(value)
}

export function daysBetween(from: string, to: string): string[] {
  const result: string[] = []
  if (from > to) return result
  for (let day = from; day <= to; day = addDays(day, 1)) result.push(day)
  return result
}

export function weekdayOf(date: string) {
  return toUtc(date).getUTCDay()
}

/** "Sen 3 Nov" */
export function formatDay(date: string) {
  const value = toUtc(date)
  return `${WEEKDAYS[value.getUTCDay()]} ${value.getUTCDate()} ${MONTHS[value.getUTCMonth()]}`
}

/** "1–30 Nov 2026", "28 Okt – 3 Nov 2026" */
export function formatRange(from: string, to: string) {
  const start = toUtc(from)
  const end = toUtc(to)
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear()
  const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth()
  const endLabel = `${end.getUTCDate()} ${MONTHS[end.getUTCMonth()]} ${end.getUTCFullYear()}`
  if (from === to) return endLabel
  if (sameMonth) return `${start.getUTCDate()}–${endLabel}`
  const startLabel = sameYear
    ? `${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]}`
    : `${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]} ${start.getUTCFullYear()}`
  return `${startLabel} – ${endLabel}`
}

// ---------- periods ----------

export type PresetPeriod = "week" | "month" | "last-month"
export type Period = PresetPeriod | "custom"

export const PRESET_PERIODS: Record<
  PresetPeriod,
  { label: string; from: string; to: string }
> = {
  week: { label: "Minggu ini", from: "2026-11-23", to: "2026-11-29" },
  month: { label: "Bulan ini", from: "2026-11-01", to: "2026-11-30" },
  "last-month": { label: "Bulan lalu", from: "2026-10-01", to: "2026-10-31" },
}

/** Earliest day the fixture holds data for (custom range lower bound). */
export const DATA_START = "2026-10-01"

/** The API rejects a range wider than this (`ReportingController::assertRange`). */
export const MAX_RANGE_DAYS = 31

export const REKAP_TIMEZONE = "Asia/Jakarta"

/** Success feedback after a CSV export, shared by the page and its DEV preview. */
export const CSV_DOWNLOADED = "CSV rekap diunduh"

/** Today on the WIB calendar as "YYYY-MM-DD", independent of the machine zone. */
export function wibToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: REKAP_TIMEZONE,
    year: "numeric",
  }).format(now)
}

/** Inclusive calendar-day count of `from`..`to`; 0 when `to` precedes `from`. */
export function rangeDays(from: string, to: string) {
  return daysBetween(from, to).length
}

/**
 * Preset ranges on the WIB calendar: this week (Monday–Sunday), this month and
 * last month. The preview keeps its fixed periods above; the production page
 * derives these from the real date.
 */
export function presetRange(
  period: PresetPeriod,
  today = wibToday()
): { from: string; to: string } {
  if (period === "week") {
    const weekday = weekdayOf(today)
    // Monday starts the week; Sunday (0) belongs to the week that began 6 days ago.
    const offset = (weekday + 6) % 7
    const from = addDays(today, -offset)
    return { from, to: addDays(from, 6) }
  }
  if (period === "month") {
    return { from: `${today.slice(0, 7)}-01`, to: lastDayOfMonth(today) }
  }
  const previousMonth = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)
  return {
    from: `${previousMonth}-01`,
    to: lastDayOfMonth(`${previousMonth}-01`),
  }
}

function lastDayOfMonth(date: string) {
  const [year, month] = date.split("-").map(Number)
  return fromUtc(new Date(Date.UTC(year, month, 0)))
}

export const PRESET_LABELS: Record<PresetPeriod, string> = {
  week: "Minggu ini",
  month: "Bulan ini",
  "last-month": "Bulan lalu",
}

// ---------- time ----------

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(/[.:]/).map(Number)
  return hours * 60 + minutes
}

export function fromMinutes(total: number) {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}.${String(total % 60).padStart(2, "0")}`
}

/** `<input type="time">` uses "08:10"; the preview stores "08.10". */
export const toInputTime = (time: string) => time.replace(".", ":")
export const fromInputTime = (time: string) => time.replace(":", ".")

/** Format an outlet wall-clock time as an ISO datetime with its UTC offset. */
export function toOutletIso(date: string, time: string, timeZone: string) {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const timeParts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (!dateParts || !timeParts) {
    throw new RangeError("Outlet datetime must use YYYY-MM-DD and HH:mm.")
  }
  const [, yearText, monthText, dayText] = dateParts
  const [, hourText, minuteText] = timeParts
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText)
  const minute = Number(minuteText)
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    throw new RangeError("Outlet date must be a valid calendar date.")
  }

  const formatter = new Intl.DateTimeFormat("en-GB", {
    calendar: "iso8601",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    numberingSystem: "latn",
    second: "2-digit",
    timeZone,
    year: "numeric",
  })
  function partsAt(timestamp: number) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(timestamp))
        .filter(({ type }) => type !== "literal")
        .map(({ type, value }) => [type, Number(value)])
    )
    return {
      year: parts.year,
      month: parts.month,
      day: parts.day,
      hour: parts.hour,
      minute: parts.minute,
      second: parts.second,
    }
  }
  const asUtc = (parts: ReturnType<typeof partsAt>) =>
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second
    )
  const wallClock = Date.UTC(year, month - 1, day, hour, minute)
  const initialParts = partsAt(wallClock)
  const instant = wallClock - (asUtc(initialParts) - wallClock)
  const local = partsAt(instant)
  if (
    local.year !== year ||
    local.month !== month ||
    local.day !== day ||
    local.hour !== hour ||
    local.minute !== minute
  ) {
    throw new RangeError("Outlet datetime does not exist in this timezone.")
  }

  const offsetMinutes = (asUtc(local) - instant) / 60_000
  const sign = offsetMinutes < 0 ? "-" : "+"
  const offset = Math.abs(offsetMinutes)
  const offsetText = `${sign}${String(Math.floor(offset / 60)).padStart(2, "0")}:${String(offset % 60).padStart(2, "0")}`
  return `${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00${offsetText}`
}

export function intervalMinutes(
  date: string,
  checkIn: string,
  checkOut: string,
  checkOutNextDay = false,
  timeZone = "Asia/Jakarta"
) {
  const checkoutDate = checkOutNextDay ? addDays(date, 1) : date
  const start = Date.parse(toOutletIso(date, toInputTime(checkIn), timeZone))
  const end = Date.parse(
    toOutletIso(checkoutDate, toInputTime(checkOut), timeZone)
  )
  return Math.max(0, (end - start) / 60_000)
}

export function sessionMinutes(session: Session, timeZone = "Asia/Jakarta") {
  if (session.durationMinutes !== undefined && session.durationMinutes !== null)
    return session.durationMinutes
  if (!session.checkOut) return 0
  return intervalMinutes(
    session.date,
    session.checkIn,
    session.checkOut,
    session.checkOutNextDay ?? false,
    timeZone
  )
}

/** Offline approximation of the Supervisor routine-correction fixture rule. */
export function correctionClassification(
  employeeId: string,
  date: string,
  session: Session | undefined,
  kind: CorrectionKind,
  proposed: {
    checkIn: string
    checkOut: string
    checkOutNextDay: boolean
  }
): "routine" | "sensitive" {
  const recentDays = daysBetween(date, TODAY).length
  if (
    kind !== "adjust" ||
    !session?.checkOut ||
    employeeId === "e02" ||
    session.flagged ||
    session.pendingCorrection ||
    Boolean(session.checkOutNextDay) !== proposed.checkOutNextDay ||
    recentDays === 0 ||
    recentDays > 8
  )
    return "sensitive"

  const startDelta = Math.abs(
    toMinutes(session.checkIn) - toMinutes(proposed.checkIn)
  )
  const endDelta = Math.abs(
    toMinutes(session.checkOut) - toMinutes(proposed.checkOut)
  )
  return startDelta <= 15 && endDelta <= 15 ? "routine" : "sensitive"
}

/** "8j 52m" */
export function formatDuration(minutes: number) {
  return `${Math.floor(minutes / 60)}j ${String(minutes % 60).padStart(2, "0")}m`
}

/** KPI form: "1.284j" (Indonesian thousands separator, whole hours). */
export function formatHoursTotal(minutes: number) {
  const hours = String(Math.floor(minutes / 60)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    "."
  )
  return `${hours}j`
}

// ---------- fixture ----------

type ScheduleSeed = {
  /** Weekday (0 = Sunday) this employee is usually off. */
  offDay: number
  /** Works only these weekdays (part-time); undefined = six days a week. */
  workDays?: number[]
  startsOn?: string
}

const SCHEDULES: ScheduleSeed[] = [
  { offDay: 0 },
  { offDay: 1 },
  { offDay: 3 },
  {
    offDay: 0,
    workDays: [5, 6, 0],
  },
  { offDay: 2 },
  { offDay: 4 },
  { offDay: 5 },
  {
    offDay: 1,
    startsOn: "2026-11-09",
  },
  { offDay: 0 },
]

/** Sessions closed without checkout (the "Perlu dicek" cases). */
const MISSING_CHECKOUT = new Set([
  "e01:2026-11-24",
  "e06:2026-11-18",
  "e03:2026-10-14",
])

/** Photos are kept 30 days after the work date (fixture rule). */
function evidenceExpiry(date: string) {
  return `${addDays(date, 30)}T23:59:59+07:00`
}

/** A point `north`/`east` metres away from `origin` (small offsets only). */
function offsetPoint(origin: Coordinates, north: number, east: number) {
  const metresPerDegree = 111_320
  return {
    location_latitude: origin.latitude + north / metresPerDegree,
    location_longitude:
      origin.longitude +
      east / (metresPerDegree * Math.cos((origin.latitude * Math.PI) / 180)),
  }
}

/**
 * Distance from the outlet point. The API already derives it from the event
 * coordinates (`distance_meters`); the preview computes it from the fixture
 * point with the same haversine as the check-in geofence. Whole metres,
 * rounded up like the geofence message.
 */
export function evidenceDistance(
  evidence: SessionEvidence,
  outlet: Outlet
): number | null {
  if (
    evidence.distance_meters !== undefined &&
    evidence.distance_meters !== null
  )
    return Math.ceil(evidence.distance_meters)
  if (
    evidence.location_latitude === undefined ||
    evidence.location_longitude === undefined ||
    outlet.latitude === undefined ||
    outlet.longitude === undefined
  )
    return null
  return Math.ceil(
    distanceMeters(
      { latitude: outlet.latitude, longitude: outlet.longitude },
      {
        latitude: evidence.location_latitude,
        longitude: evidence.location_longitude,
      }
    )
  )
}

function seededEvidence(
  sessionApiId: number,
  date: string,
  seed: number,
  checkOut: string | null,
  outlet: FixtureOutlet
): SessionEvidence[] {
  const events: SessionEvidence[] = [
    {
      event_id: sessionApiId * 10 + 1,
      type: "check_in",
      // Now and then the check-in photo failed to upload.
      available: seed % 11 !== 0 && !NO_PHOTO.has(date),
      expires_at: evidenceExpiry(date),
      accuracy_meters: 6 + ((seed * 7) % 18),
      ...offsetPoint(outlet, ((seed * 13) % 31) - 12, ((seed * 7) % 23) - 9),
    },
  ]
  if (checkOut)
    events.push({
      event_id: sessionApiId * 10 + 2,
      type: "check_out",
      available: seed % 13 !== 5,
      expires_at: evidenceExpiry(date),
      accuracy_meters: 5 + ((seed * 5) % 20),
      ...offsetPoint(outlet, ((seed * 11) % 37) - 15, ((seed * 5) % 19) - 8),
    })
  return events
}

function previewEvidence(
  sessionApiId: number,
  date: string,
  fixture: PreviewTodaySession,
  outlet: FixtureOutlet
): SessionEvidence[] {
  const event = (
    type: SessionEvidence["type"],
    evidence: NonNullable<PreviewTodaySession["checkOutEvidence"]>,
    eventId: number
  ): SessionEvidence => ({
    event_id: eventId,
    type,
    available: evidence.photoAvailable,
    expires_at: evidenceExpiry(date),
    accuracy_meters: evidence.accuracyMeters,
    ...offsetPoint(outlet, Math.max(0, evidence.distanceMeters - 0.1), 0),
  })
  const events = [
    event("check_in", fixture.checkInEvidence, sessionApiId * 10 + 1),
  ]
  if (fixture.checkOutEvidence)
    events.push(
      event("check_out", fixture.checkOutEvidence, sessionApiId * 10 + 2)
    )
  return events
}

/** Recorded checkouts pinned for the "Ubah jam" demo (16.43 → 16.00). */
const CHECKOUT_OVERRIDE: Record<string, string> = {
  "e02:2026-11-24": "16.43",
}

/** Days whose check-in photo is missing for everyone (demo "Tanpa foto"). */
const NO_PHOTO = new Set(["2026-11-20"])

function seededSessions(
  seed: ScheduleSeed,
  index: number,
  id: string,
  outletId: string
): Session[] {
  const outlet = outletOf(outletId)
  const sessions: Session[] = []
  for (const date of daysBetween(DATA_START, TODAY)) {
    if (date === TODAY) {
      const todaySession = PREVIEW_TODAY_SESSIONS.find(
        ({ employeeId }) => employeeId === id
      )
      if (todaySession) {
        const apiId = 5000 + index * 100 + sessions.length
        sessions.push({
          id: `${id}-${TODAY}`,
          apiId,
          date: TODAY,
          checkIn: todaySession.checkIn,
          checkOut: todaySession.checkOut,
          evidence: previewEvidence(apiId, TODAY, todaySession, outlet),
        })
      }
      continue
    }
    const key = `${id}:${date}`
    const weekday = weekdayOf(date)
    const dayNumber = Number(date.slice(8, 10)) + Number(date.slice(5, 7)) * 31
    if (seed.startsOn && date < seed.startsOn) continue
    const works = seed.workDays
      ? seed.workDays.includes(weekday)
      : weekday !== seed.offDay
    // A few extra days off so the strip is not perfectly regular.
    const extraOff = (dayNumber * 7 + index * 11) % 23 === 0
    if (!MISSING_CHECKOUT.has(key) && (!works || extraOff)) continue
    const start =
      toMinutes(outlet.opensAt) - 12 + ((dayNumber * 13 + index * 7) % 22)
    const end =
      toMinutes(outlet.closingTime ?? "17.00") +
      ((dayNumber * 17 + index * 5) % 41) -
      8
    const checkOut =
      date === TODAY || MISSING_CHECKOUT.has(key)
        ? null
        : (CHECKOUT_OVERRIDE[key] ?? fromMinutes(end))
    const apiId = 5000 + index * 100 + sessions.length
    sessions.push({
      id: `${id}-${date}`,
      apiId,
      date,
      checkIn: fromMinutes(start),
      checkOut,
      evidence: seededEvidence(
        apiId,
        date,
        dayNumber + index,
        checkOut,
        outlet
      ),
    })
  }
  return sessions
}

export const INITIAL_EMPLOYEES: Employee[] = SCHEDULES.map((seed, index) => {
  const shared = PREVIEW_EMPLOYEES[index]
  if (!shared || !seed)
    throw new Error("Preview employee and schedule fixtures are out of sync")
  const id = shared.rekapId
  return {
    id,
    apiId: 101 + index,
    name: shared.name,
    outletId: shared.outletId,
    sessions: seededSessions(seed, index, id, shared.outletId),
  }
})

// ---------- derived ----------

export function dayStatus(
  session: Session | undefined,
  date: string,
  today = TODAY
): DayStatus {
  if (date > today) return "future"
  if (!session) return "empty"
  if (session.checkOut) return "complete"
  return date === today ? "working" : "missing-checkout"
}

export function sessionsInRange(employee: Employee, from: string, to: string) {
  return employee.sessions.filter(({ date }) => date >= from && date <= to)
}

export function employeeTotals(
  employee: Employee,
  from: string,
  to: string,
  today = TODAY
): Totals {
  const sessions = sessionsInRange(employee, from, to)
  const timeZone = outletForEmployee(employee).timezone
  return {
    days: sessions.length,
    minutes: sessions.reduce(
      (sum, session) => sum + sessionMinutes(session, timeZone),
      0
    ),
    issues: sessions.filter((session) => needsCheck(session, today)).length,
    missing: sessions.filter(
      (session) =>
        dayStatus(session, session.date, today) === "missing-checkout"
    ).length,
    flagged: sessions.filter((session) => session.flagged).length,
  }
}

/**
 * A day counts in "Perlu dicek" when the server flags the review as pending
 * (missing checkout, unreviewed indicator, a pending correction) or, in the
 * preview only, when the Owner flagged it.
 */
export function needsCheck(session: Session, today = TODAY) {
  return (
    session.flagged === true ||
    session.reviewPending === true ||
    dayStatus(session, session.date, today) === "missing-checkout"
  )
}

export function teamTotals(
  employees: Employee[],
  from: string,
  to: string,
  today = TODAY
) {
  return employees.reduce<Totals>(
    (sum, employee) => {
      const value = employeeTotals(employee, from, to, today)
      return {
        days: sum.days + value.days,
        minutes: sum.minutes + value.minutes,
        issues: sum.issues + value.issues,
        missing: sum.missing + value.missing,
        flagged: sum.flagged + value.flagged,
      }
    },
    { days: 0, minutes: 0, issues: 0, missing: 0, flagged: 0 }
  )
}

/** Strip shade: 0 = empty, 1 < 4j, 2 < 7j, 3 < 9j, 4 ≥ 9j. */
export function hoursBand(minutes: number) {
  if (minutes <= 0) return 0
  if (minutes < 240) return 1
  if (minutes < 420) return 2
  if (minutes < 540) return 3
  return 4
}

// ---------- API payload mirrors (ApprovalController, read-only check) ----------

/**
 * POST /management/attendance/sessions/{session}/corrections — only the
 * changed fields plus the required reason. Response: { applied, classification,
 * request }; an Owner correction is classified "sensitive" → 202, applied=false.
 */
export function correctionPayload(
  session: Session,
  checkIn: string,
  checkOut: string,
  reason: string,
  timeZone = "Asia/Jakarta",
  checkOutNextDay = false
) {
  const at = (time: string) =>
    toOutletIso(session.date, toInputTime(time), timeZone)
  return {
    ...(checkIn !== session.checkIn
      ? { effective_check_in_at: at(checkIn) }
      : {}),
    ...(checkOut !== session.checkOut ||
    checkOutNextDay !== (session.checkOutNextDay ?? false)
      ? {
          effective_check_out_at: toOutletIso(
            checkOutNextDay ? addDays(session.date, 1) : session.date,
            toInputTime(checkOut),
            timeZone
          ),
        }
      : {}),
    reason: reason.trim(),
  }
}

/** Response shape of the corrections endpoint (fixture mirror). */
export type CorrectionResponse = {
  applied: boolean
  classification: "routine" | "sensitive"
  request: { id: number; status: "approved" | "pending" }
}

// ---------- diff preview ----------

/** "−43m", "+1j 05m", "±0m" */
export function formatDelta(minutes: number) {
  if (minutes === 0) return "±0m"
  const sign = minutes < 0 ? "−" : "+"
  const value = Math.abs(minutes)
  const hours = Math.floor(value / 60)
  const rest = value % 60
  return hours
    ? `${sign}${hours}j ${String(rest).padStart(2, "0")}m`
    : `${sign}${rest}m`
}

/**
 * Human diff of a proposed change: "Keluar 16.43 → 16.00 · durasi −43m".
 * Empty string when nothing changed.
 */
export function correctionDiff(
  session: Pick<Session, "date" | "checkIn" | "checkOut" | "checkOutNextDay">,
  checkIn: string,
  checkOut: string,
  checkOutNextDay = false,
  timeZone = "Asia/Jakarta"
) {
  const parts: string[] = []
  if (checkIn && checkIn !== session.checkIn)
    parts.push(`Masuk ${session.checkIn} → ${checkIn}`)
  if (
    checkOut &&
    (checkOut !== session.checkOut ||
      checkOutNextDay !== (session.checkOutNextDay ?? false))
  )
    parts.push(
      `Keluar ${session.checkOut ?? "—"} → ${checkOut}${checkOutNextDay ? " keesokan hari" : ""}`
    )
  if (!parts.length) return ""
  if (session.checkOut && checkIn && checkOut) {
    const before = intervalMinutes(
      session.date,
      session.checkIn,
      session.checkOut,
      session.checkOutNextDay ?? false,
      timeZone
    )
    const after = intervalMinutes(
      session.date,
      checkIn,
      checkOut,
      checkOutNextDay,
      timeZone
    )
    parts.push(`durasi ${formatDelta(after - before)}`)
  } else if (checkIn && checkOut) {
    parts.push(
      `durasi ${formatDuration(intervalMinutes(session.date, checkIn, checkOut, checkOutNextDay, timeZone))}`
    )
  }
  return parts.join(" · ")
}

/** Row note for a pending correction: "Usulan keluar 16.00". */
export function pendingLabel(session: Session) {
  const pending = session.pendingCorrection
  if (!pending) return ""
  const inChanged = pending.checkIn !== session.checkIn
  const outChanged =
    pending.checkOut !== session.checkOut ||
    pending.checkOutNextDay !== (session.checkOutNextDay ?? false)
  const nextDay = pending.checkOutNextDay ? " keesokan hari" : ""
  if (inChanged && outChanged)
    return `Usulan ${pending.checkIn}–${pending.checkOut}${nextDay}`
  if (inChanged) return `Usulan masuk ${pending.checkIn}`
  return `Usulan keluar ${pending.checkOut}${nextDay}`
}

/** POST /management/attendance/reconstructions */
export function reconstructionPayload(
  employee: Employee,
  date: string,
  checkIn: string,
  checkOut: string,
  reason: string,
  checkOutNextDay = false
) {
  const outlet = outletForEmployee(employee)
  const checkOutDate = checkOutNextDay ? addDays(date, 1) : date
  return {
    employee_id: employee.apiId,
    work_date: date,
    effective_check_in_at: toOutletIso(
      date,
      toInputTime(checkIn),
      outlet.timezone
    ),
    effective_check_out_at: toOutletIso(
      checkOutDate,
      toInputTime(checkOut),
      outlet.timezone
    ),
    effective_outlet_id: outlet.apiId,
    reason: reason.trim(),
  }
}

// ---------- CSV ----------

export function rekapCsv(
  employees: Employee[],
  from: string,
  to: string
): string {
  const rows = [
    ["Nama", "Outlet", "Hari masuk", "Total jam", "Belum absen keluar"],
    ...employees.map((employee) => {
      const value = employeeTotals(employee, from, to)
      return [
        employee.name,
        outletOf(employee.outletId).name,
        String(value.days),
        `${Math.floor(value.minutes / 60)}:${String(value.minutes % 60).padStart(2, "0")}`,
        String(value.issues),
      ]
    }),
  ]
  return rows
    .map((row) =>
      row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")
    )
    .join("\r\n")
}

/** Perlu ditindak search for the queue that holds Owner corrections waiting for a decision. */
export const PERLU_DITINDAK_SEARCH = {
  stage: "decision",
  type: "all",
  outlet: "all",
  q: "",
  case: "",
}
