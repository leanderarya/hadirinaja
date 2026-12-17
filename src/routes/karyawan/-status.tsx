import {
  StatusBadge,
  type StatusTone,
} from "@/components/backoffice/status-badge"
import { effectiveStatus, relativeTime } from "./-fixture"
import type { AccountStatus, Employee } from "./-types"

const LABELS: Record<AccountStatus, string> = {
  active: "Aktif",
  invited: "Undangan terkirim",
  expired: "Undangan kedaluwarsa",
  none: "Belum diundang",
  // "Akses nonaktif": the account exists (is_active = false) but is not
  // revoked — history stays and the access can be reactivated.
  deactivated: "Akses nonaktif",
}

const TONES: Record<AccountStatus, StatusTone> = {
  active: "success",
  invited: "info",
  expired: "warning",
  none: "neutral",
  deactivated: "muted",
}

export function statusLabel(status: AccountStatus) {
  return LABELS[status]
}

/** Status is always text + color, never color only. */
export function StatusPill({ employee }: { employee: Employee }) {
  const status = effectiveStatus(employee)
  return <StatusBadge tone={TONES[status]}>{LABELS[status]}</StatusBadge>
}

/** Short age under the pill, e.g. "2 hari lalu" for an invitation. */
export function statusAge(employee: Employee) {
  const status = effectiveStatus(employee)
  if ((status === "invited" || status === "expired") && employee.invitedAt)
    return relativeTime(employee.invitedAt)
  return null
}
