/**
 * Offline fixture + pure helpers for the DEV "Rekap" preview. No network.
 * Times use the Indonesian dotted format ("08.10") so they can feed the
 * shared Perlu ditindak timeline unchanged.
 */

export type Session = {
  id: string
  date: string
  checkIn: string
  /** null = no checkout recorded. */
  checkOut: string | null
  /** Set when the Owner changed or created this record administratively. */
  ownerCorrection?: { kind: "close" | "record"; reason: string }
}

export type Outlet = {
  id: string
  /** Backend `effective_outlet_id` mirror. */
  apiId: number
  name: string
  opensAt: string
  closesAt: string
}

export type Employee = {
  id: string
  /** Backend `employee_id` mirror. */
  apiId: number
  name: string
  outletId: string
  sessions: Session[]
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
  issues: number
}

/** Fixture "now": Wednesday 25 Nov 2026, late morning. */
export const TODAY = "2026-11-25"

export const OUTLETS: Outlet[] = [
  {
    id: "utara",
    apiId: 1,
    name: "Outlet Utara",
    opensAt: "08.00",
    closesAt: "17.00",
  },
  {
    id: "selatan",
    apiId: 2,
    name: "Outlet Selatan",
    opensAt: "13.00",
    closesAt: "21.00",
  },
]

export function outletOf(outletId: string): Outlet {
  return OUTLETS.find(({ id }) => id === outletId) ?? OUTLETS[0]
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

export function sessionMinutes(session: Session) {
  if (!session.checkOut) return 0
  return Math.max(0, toMinutes(session.checkOut) - toMinutes(session.checkIn))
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

type Seed = {
  name: string
  outletId: string
  /** Weekday (0 = Sunday) this employee is usually off. */
  offDay: number
  /** Works only these weekdays (part-time); undefined = six days a week. */
  workDays?: number[]
  startsOn?: string
}

const SEEDS: Seed[] = [
  { name: "Karyawan Contoh 01", outletId: "utara", offDay: 0 },
  { name: "Karyawan Contoh 02", outletId: "utara", offDay: 1 },
  { name: "Karyawan Contoh 03", outletId: "utara", offDay: 3 },
  {
    name: "Karyawan Contoh 04",
    outletId: "utara",
    offDay: 0,
    workDays: [5, 6, 0],
  },
  { name: "Karyawan Contoh 05", outletId: "selatan", offDay: 2 },
  { name: "Karyawan Contoh 06", outletId: "selatan", offDay: 4 },
  { name: "Karyawan Contoh 07", outletId: "selatan", offDay: 5 },
  {
    name: "Karyawan Contoh 08",
    outletId: "selatan",
    offDay: 1,
    startsOn: "2026-11-09",
  },
]

/** Sessions closed without checkout (the "Perlu dicek" cases). */
const MISSING_CHECKOUT = new Set([
  "e01:2026-11-24",
  "e06:2026-11-18",
  "e03:2026-10-14",
])

function seededSessions(seed: Seed, index: number, id: string): Session[] {
  const outlet = outletOf(seed.outletId)
  const sessions: Session[] = []
  for (const date of daysBetween(DATA_START, TODAY)) {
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
    // Today: only the morning outlet has started.
    if (date === TODAY && seed.outletId !== "utara") continue
    const start =
      toMinutes(outlet.opensAt) - 12 + ((dayNumber * 13 + index * 7) % 22)
    const end =
      toMinutes(outlet.closesAt) + ((dayNumber * 17 + index * 5) % 41) - 8
    sessions.push({
      id: `${id}-${date}`,
      date,
      checkIn: fromMinutes(start),
      checkOut:
        date === TODAY || MISSING_CHECKOUT.has(key) ? null : fromMinutes(end),
    })
  }
  return sessions
}

export const INITIAL_EMPLOYEES: Employee[] = SEEDS.map((seed, index) => {
  const id = `e${String(index + 1).padStart(2, "0")}`
  return {
    id,
    apiId: 101 + index,
    name: seed.name,
    outletId: seed.outletId,
    sessions: seededSessions(seed, index, id),
  }
})

// ---------- derived ----------

export function dayStatus(
  session: Session | undefined,
  date: string
): DayStatus {
  if (date > TODAY) return "future"
  if (!session) return "empty"
  if (session.checkOut) return "complete"
  return date === TODAY ? "working" : "missing-checkout"
}

export function sessionsInRange(employee: Employee, from: string, to: string) {
  return employee.sessions.filter(({ date }) => date >= from && date <= to)
}

export function employeeTotals(
  employee: Employee,
  from: string,
  to: string
): Totals {
  const sessions = sessionsInRange(employee, from, to)
  return {
    days: sessions.length,
    minutes: sessions.reduce(
      (sum, session) => sum + sessionMinutes(session),
      0
    ),
    issues: sessions.filter(
      (session) => dayStatus(session, session.date) === "missing-checkout"
    ).length,
  }
}

export function teamTotals(employees: Employee[], from: string, to: string) {
  return employees.reduce<Totals>(
    (sum, employee) => {
      const value = employeeTotals(employee, from, to)
      return {
        days: sum.days + value.days,
        minutes: sum.minutes + value.minutes,
        issues: sum.issues + value.issues,
      }
    },
    { days: 0, minutes: 0, issues: 0 }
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

/** POST /management/attendance/sessions/{session}/corrections */
export function correctionPayload(
  session: Session,
  checkOut: string,
  reason: string
) {
  return {
    effective_check_out_at: `${session.date}T${toInputTime(checkOut)}:00`,
    reason: reason.trim(),
  }
}

/** POST /management/attendance/reconstructions */
export function reconstructionPayload(
  employee: Employee,
  date: string,
  checkIn: string,
  checkOut: string,
  reason: string
) {
  return {
    employee_id: employee.apiId,
    work_date: date,
    effective_check_in_at: `${date}T${toInputTime(checkIn)}:00`,
    effective_check_out_at: `${date}T${toInputTime(checkOut)}:00`,
    effective_outlet_id: outletOf(employee.outletId).apiId,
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
