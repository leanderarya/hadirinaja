export const approvalStatuses = ["pending", "approved", "rejected", "cancelled"]
export const approvalTypes = [
  "leave",
  "overtime",
  "attendance_correction",
  "attendance_review",
]
function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  )
}
export function validateApprovalsSearch(search: Record<string, unknown>): {
  status?: string
  type?: string
  from?: string
  to?: string
} {
  return {
    status:
      typeof search.status === "string" &&
      approvalStatuses.includes(search.status)
        ? search.status
        : undefined,
    type:
      typeof search.type === "string" && approvalTypes.includes(search.type)
        ? search.type
        : undefined,
    from: validDate(search.from) ? search.from : undefined,
    to: validDate(search.to) ? search.to : undefined,
  }
}
