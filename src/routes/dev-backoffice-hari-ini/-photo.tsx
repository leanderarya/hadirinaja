import { ImageOff, UserRound } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Employee, Evidence } from "./-fixture"
import { formatTime } from "./-model"

export type PhotoType = "check_in" | "check_out"

const TYPE_LABEL: Record<PhotoType, string> = {
  check_in: "Foto masuk",
  check_out: "Foto keluar",
}

/**
 * The only place Hari ini draws an attendance photo. `PhotoArt` is the swap
 * point: at merge, replace its body with Rekap's `EvidencePhoto`
 * (src/routes/dev-backoffice-rekap/-photo.tsx, same employee/date/type
 * inputs). Do not import across branches before then.
 */
function PhotoArt({
  className,
}: {
  employee: Employee
  date: string
  type: PhotoType
  className?: string
}) {
  return (
    <span
      className={cn(
        "grid size-full place-items-end justify-center bg-gradient-to-b from-muted to-secondary text-muted-foreground",
        className
      )}
    >
      <UserRound
        aria-hidden="true"
        className="-mb-[8%] h-[80%] w-auto"
        strokeWidth={1.25}
      />
    </span>
  )
}

export function AttendancePhoto({
  date,
  employee,
  evidence,
  size = "sm",
  type,
}: {
  date: string
  employee: Employee
  evidence: Evidence | null
  size?: "sm" | "lg"
  type: PhotoType
}) {
  const label = TYPE_LABEL[type]
  const box =
    size === "sm" ? "size-8 rounded-[6px]" : "aspect-[4/3] w-full rounded-[8px]"
  if (!evidence) return <span aria-hidden="true" className={box} />
  if (!evidence.photo_url)
    return (
      <span
        aria-label={`${label}: tidak ada foto`}
        className={cn(
          "grid place-items-center border border-dashed border-border-strong text-muted-foreground",
          box
        )}
        role="img"
      >
        <ImageOff aria-hidden="true" className="size-3.5" />
      </span>
    )
  return (
    <span
      aria-label={`${label} ${formatTime(evidence.at)}`}
      className={cn("block overflow-hidden", box)}
      data-photo=""
      role="img"
    >
      <PhotoArt date={date} employee={employee} type={type} />
    </span>
  )
}
