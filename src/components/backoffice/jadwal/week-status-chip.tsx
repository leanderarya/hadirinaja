import { StatusBadge, type StatusTone } from "@/components/backoffice/status-badge"

export type WeekScheduleStatus =
  | "belum_aktif"
  | "draf"
  | "terbit"
  | "ada_perubahan"

const STATUS_META: Record<
  WeekScheduleStatus,
  { label: string; tone: StatusTone }
> = {
  belum_aktif: { label: "Belum aktif", tone: "muted" },
  draf: { label: "Draf", tone: "warning" },
  terbit: { label: "Terbit", tone: "success" },
  ada_perubahan: { label: "Ada perubahan belum terbit", tone: "info" },
}

/** Displays the publication status of an outlet's weekly schedule. */
export function WeekStatusChip({
  status,
  className,
}: {
  status: WeekScheduleStatus
  className?: string
}) {
  const meta = STATUS_META[status]
  return (
    <StatusBadge className={className} tone={meta.tone}>
      {meta.label}
    </StatusBadge>
  )
}
