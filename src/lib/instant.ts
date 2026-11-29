const NAIVE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/

/**
 * Parses an API timestamp into milliseconds. A string without a timezone
 * designator (`2026-11-28 01:00:00`) is read as UTC: the backend stores UTC and
 * used to emit it bare, so `new Date(value)` would interpret it as local wall
 * time and echo the UTC clock back. Explicit offsets and `Z` are kept as-is.
 */
export function parseInstant(value: string): number {
  const trimmed = value.trim()
  if (NAIVE.test(trimmed)) {
    return Date.parse(`${trimmed.replace(" ", "T")}Z`)
  }
  return Date.parse(trimmed)
}

/** `parseInstant` as a Date, or null when the value is not a usable instant. */
export function toInstantDate(value: string): Date | null {
  const time = parseInstant(value)
  return Number.isFinite(time) ? new Date(time) : null
}

const WIB_DAY = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: "Asia/Jakarta",
})
const WIB_CLOCK = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jakarta",
})

/**
 * An instant as the app's public-page expiry label:
 * "Minggu, 29 Nov · 18.18 WIB".
 */
export function formatExpiryWib(value: string): string {
  const date = toInstantDate(value)
  if (!date) return "—"
  return `${WIB_DAY.format(date).replace(/\.$/, "")} · ${WIB_CLOCK.format(date).replace(":", ".")} WIB`
}
