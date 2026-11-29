import { toInstantDate } from "@/lib/instant"

const AUDIT_TIME = new Intl.DateTimeFormat("id-ID", {
  timeZone: "UTC",
  dateStyle: "medium",
  timeStyle: "short",
})

export function formatAuditTime(value: string): string {
  if (!value || typeof value !== "string") return "Waktu tidak valid"
  const date = toInstantDate(value)
  if (!date) return "Waktu tidak valid"

  return `${AUDIT_TIME.format(date)} UTC`
}
