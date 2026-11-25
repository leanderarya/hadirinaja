import { Badge } from "@/components/ui/badge"
import { effectiveStatus, relativeTime } from "./-fixture"
import type { AccountStatus, Employee } from "./-types"

const LABELS: Record<AccountStatus, string> = {
  active: "Aktif",
  invited: "Undangan terkirim",
  expired: "Undangan kedaluwarsa",
  none: "Belum diundang",
  deactivated: "Nonaktif",
}

const VARIANTS = {
  active: "success",
  invited: "info",
  expired: "warning",
  none: "neutral",
  deactivated: "outline",
} as const

export function statusLabel(status: AccountStatus) {
  return LABELS[status]
}

/** Status is always text + color, never color only. */
export function StatusPill({ employee }: { employee: Employee }) {
  const status = effectiveStatus(employee)
  return (
    <Badge
      className={status === "deactivated" ? "text-muted-foreground" : ""}
      variant={VARIANTS[status]}
    >
      {LABELS[status]}
    </Badge>
  )
}

/** Short age under the pill, e.g. "2 hari lalu" for an invitation. */
export function statusAge(employee: Employee) {
  const status = effectiveStatus(employee)
  if ((status === "invited" || status === "expired") && employee.invitedAt)
    return relativeTime(employee.invitedAt)
  return null
}
