import { ImageOff } from "lucide-react"
import { useState } from "react"

import { PreviewPhoto } from "@/components/backoffice/preview-photo"
import type { HariIniEvidence } from "@/lib/backoffice/hari-ini"
import { cn } from "@/lib/utils"

export type PhotoType = "check_in" | "check_out"

const TYPE_LABEL: Record<PhotoType, string> = {
  check_in: "Foto masuk",
  check_out: "Foto keluar",
}

/**
 * Attendance evidence photo. Production passes `photoUrl` (an auth-aware URL to
 * the evidence binary); the DEV preview leaves it out and draws generated art.
 * `photo_available: false` always renders the placeholder, even with a URL.
 */
export function AttendancePhoto({
  ariaTime,
  art,
  evidence,
  photoUrl,
  size = "sm",
  type,
}: {
  /** "06.02" — the aria label suffix. */
  ariaTime?: string
  /** Generated-art stand-in for the preview (never used with a real photo). */
  art?: { date: string; employeeId: string; outletId: string }
  evidence: HariIniEvidence | null
  photoUrl?: (eventId: string) => string
  size?: "sm" | "lg"
  type: PhotoType
}) {
  const [failed, setFailed] = useState(false)
  const label = TYPE_LABEL[type]
  const box =
    size === "sm" ? "size-8 rounded-[6px]" : "aspect-[4/3] w-full rounded-[8px]"
  if (!evidence) return <span aria-hidden="true" className={box} />

  const src =
    evidence.photo_available && evidence.event_id && photoUrl
      ? photoUrl(evidence.event_id)
      : null

  if (!evidence.photo_available || failed || (!src && !art))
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

  const ariaLabel = ariaTime ? `${label} ${ariaTime}` : label
  return (
    <span
      aria-label={ariaLabel}
      className={cn("block overflow-hidden", box)}
      data-photo=""
      role="img"
    >
      {src ? (
        <img
          alt=""
          className="size-full object-cover"
          onError={() => setFailed(true)}
          src={src}
        />
      ) : (
        art && (
          <PreviewPhoto
            className="size-full"
            date={art.date}
            employee={{ id: art.employeeId, outletId: art.outletId }}
            type={type}
          />
        )
      )}
    </span>
  )
}
