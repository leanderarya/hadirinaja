import { configurationSearch } from "./configuration-navigation"

function isoWeekDate(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined
  }
  const match = value.match(/^\d{4}-\d{2}-\d{2}$/)
  return match ? match[0] : undefined
}

export function schedulingSearch(search: Record<string, unknown>) {
  const date = configurationSearch({ date: search.week }).date
  const weekStart = isoWeekDate(search.weekStart)
  const shiftOutletId =
    typeof search.shiftOutletId === "string" || typeof search.shiftOutletId === "number"
      ? String(search.shiftOutletId)
      : undefined
  return {
    ...(weekStart ? { weekStart } : {}),
    ...(shiftOutletId ? { shiftOutletId } : {}),
    ...(Object.keys(search).some((key) =>
      ["scope", "date", "outletId", "days"].includes(key)
    )
      ? configurationSearch(search)
      : {}),
    ...(date && new Date(`${date}T00:00:00Z`).getUTCDay() === 1
      ? { week: date }
      : {}),
  }
}
