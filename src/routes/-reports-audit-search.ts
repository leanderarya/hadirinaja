function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  )
}

export function validateAuditSearch(search: Record<string, unknown>): {
  from?: string
  to?: string
} {
  return {
    from: validDate(search.from) ? search.from : undefined,
    to: validDate(search.to) ? search.to : undefined,
  }
}
