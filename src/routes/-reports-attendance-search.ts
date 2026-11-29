function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  )
}

const attendanceOutcomes = [
  "present",
  "leave",
  "sick",
  "permission",
  "potential_absence",
  "confirmed_absence_pending_finalization",
  "exceptional_attendance",
  "no_recorded_outcome",
]

export function validateAttendanceSearch(search: Record<string, unknown>): {
  from?: string
  to?: string
  status?: string
  business_unit_id?: string
  outlet_ids?: string[]
} {
  return {
    from: validDate(search.from) ? search.from : undefined,
    to: validDate(search.to) ? search.to : undefined,
    status:
      typeof search.status === "string" &&
      attendanceOutcomes.includes(search.status)
        ? search.status
        : undefined,
    business_unit_id:
      typeof search.business_unit_id === "string"
        ? search.business_unit_id
        : undefined,
    outlet_ids: Array.isArray(search.outlet_ids)
      ? search.outlet_ids.filter((id): id is string => typeof id === "string")
      : undefined,
  }
}
export function attendanceFilterDefaults(
  search: ReturnType<typeof validateAttendanceSearch>,
  defaults: { from: string; to: string }
) {
  return {
    from: search.from ?? defaults.from,
    to: search.to ?? defaults.to,
    status: search.status ?? "",
  }
}

