import { ImageOff } from "lucide-react"

import { rekapEmployeeId } from "@/components/backoffice/preview-links"
import { PreviewPhoto } from "@/components/backoffice/preview-photo"
import { cn } from "@/lib/utils"
import type { Employee, Evidence } from "./-fixture"
import { formatTime } from "./-model"

export type PhotoType = "check_in" | "check_out"

const TYPE_LABEL: Record<PhotoType, string> = {
  check_in: "Foto masuk",
  check_out: "Foto keluar",
}

function PhotoArt({
  date,
  employee,
  type,
}: {
  employee: Employee
  date: string
  type: PhotoType
}) {
  return (
    <PreviewPhoto
      className="size-full"
      date={date}
      employee={{
        id: rekapEmployeeId(employee.id),
        outletId: employee.outlet_id,
      }}
      type={type}
    />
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
