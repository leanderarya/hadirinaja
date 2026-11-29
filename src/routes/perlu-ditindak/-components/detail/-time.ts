export function timePosition(value: string) {
  if (value === "—") return null
  const [hours, minutes] = value.split(".").map(Number)
  return Math.max(0, Math.min(100, ((hours * 60 + minutes - 360) / 1080) * 100))
}

export function durationLabel(start: string, end: string, endNextDay = false) {
  if (start === "—" || end === "—") return "—"
  const [startHour, startMinute] = start.split(".").map(Number)
  const [endHour, endMinute] = end.split(".").map(Number)
  const duration =
    endHour * 60 +
    endMinute +
    (endNextDay ? 24 * 60 : 0) -
    (startHour * 60 + startMinute)
  if (duration < 0) return "—"
  return `${Math.floor(duration / 60)}j ${String(duration % 60).padStart(2, "0")}m`
}
