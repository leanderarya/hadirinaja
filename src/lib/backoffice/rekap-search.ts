/**
 * Params Rekap accepts from the URL. Hari ini's "Ubah jam" and "Lihat rekap"
 * links use `employee` + `date`; the legacy report redirect forwards
 * `from`/`to`/`status`; Karyawan's "Lihat rekap" uses `employee_id`. Anything
 * invalid is dropped silently rather than rejected.
 */
export const REKAP_STATUSES = [
  "present",
  "leave",
  "sick",
  "permission",
  "potential_absence",
  "confirmed_absence_pending_finalization",
  "exceptional_attendance",
  "no_recorded_outcome",
] as const

/** The API caps a report range at 31 calendar days. */
export const REKAP_MAX_RANGE_DAYS = 31

export type RekapSearch = {
  from?: string
  to?: string
  status?: string
  /** Numeric employee id, as a string so it keys the report rows directly. */
  employee?: string
  /** The day the deep link wants opened, "YYYY-MM-DD". */
  date?: string
}

export function isValidCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  )
}

/** A positive integer id, kept as a string. */
export function validEmployeeId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d*$/.test(value)
}

function daysBetween(from: string, to: string) {
  return (
    Math.round(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
        86_400_000
    ) + 1
  )
}

function firstString(value: unknown): string | undefined {
  if (typeof value === "string") return value
  // TanStack Router parses numeric params (?employee=11) into numbers.
  if (typeof value === "number" && Number.isSafeInteger(value))
    return String(value)
  // TanStack Router may parse a repeated param into an array.
  if (Array.isArray(value)) {
    const first = value.find((item) => typeof item === "string")
    return typeof first === "string" ? first : undefined
  }
  return undefined
}

/**
 * Validates the Rekap search params. Invalid values are dropped silently; a
 * `from`/`to` pair that is unordered or wider than the API cap is dropped as a
 * pair so the page falls back to its preset instead of triggering a 422.
 */
export function parseRekapSearch(search: Record<string, unknown>): RekapSearch {
  const result: RekapSearch = {}

  const from = firstString(search.from)
  const to = firstString(search.to)
  if (isValidCalendarDate(from) && isValidCalendarDate(to)) {
    const days = daysBetween(from, to)
    if (days >= 1 && days <= REKAP_MAX_RANGE_DAYS) {
      result.from = from
      result.to = to
    }
  }

  const status = firstString(search.status)
  if (
    typeof status === "string" &&
    (REKAP_STATUSES as readonly string[]).includes(status)
  )
    result.status = status

  // `employee` is the Hari ini link; `employee_id` is Karyawan's. They are aliases.
  const employee = firstString(search.employee)
  const employeeId = firstString(search.employee_id)
  if (validEmployeeId(employee)) result.employee = employee
  else if (validEmployeeId(employeeId)) result.employee = employeeId

  const date = firstString(search.date)
  if (isValidCalendarDate(date)) result.date = date

  return result
}

/**
 * The range a deep-linked `date` needs. The API cap is 31 days, so the window
 * starts 30 days before the date and ends on it — the day is always inside it.
 */
export function rangeForDate(date: string): { from: string; to: string } {
  const start = new Date(`${date}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() - (REKAP_MAX_RANGE_DAYS - 1))
  return { from: start.toISOString().slice(0, 10), to: date }
}
