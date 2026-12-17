import { ImageOff } from "lucide-react"
import { PreviewPhoto } from "@/components/backoffice/preview-photo"
import { cn } from "@/lib/utils"
import {
  type Employee,
  type Session,
  type SessionEvidence,
  TODAY,
} from "./-data"

export type EvidenceType = SessionEvidence["type"]

/** The fixture "now": photos live until their fixture expiry. */
export const PREVIEW_NOW = Date.parse(`${TODAY}T23:59:59+07:00`)

export const EVIDENCE_LABEL: Record<EvidenceType, string> = {
  check_in: "Masuk",
  check_out: "Keluar",
}

export { PreviewPhoto as EvidencePhoto }

export function evidenceOf(session: Session | undefined, type: EvidenceType) {
  return session?.evidence.find((item) => item.type === type)
}

export function evidenceAvailable(
  evidence: SessionEvidence,
  now = PREVIEW_NOW
) {
  if (!evidence.available || !evidence.expires_at) return false
  const expiresAt = Date.parse(evidence.expires_at)
  return Number.isFinite(expiresAt) && expiresAt > now
}

/** A recorded event whose photo is missing or no longer available. */
export function missingPhotos(session: Session | undefined, now = PREVIEW_NOW) {
  return (session?.evidence ?? []).filter(
    (item) => !evidenceAvailable(item, now)
  )
}

/**
 * "Tanpa foto": a check-in or check-out that has no available photo, including
 * an event that is absent entirely. A session always needs a check-in photo;
 * a check-out photo is only expected once the checkout is recorded.
 */
export function hasMissingPhoto(
  session: Session | undefined,
  now = PREVIEW_NOW
) {
  if (!session) return false
  const needsCheckOut = Boolean(session.checkOut)
  return (["check_in", "check_out"] as const).some((type) => {
    if (type === "check_out" && !needsCheckOut) return false
    const evidence = evidenceOf(session, type)
    return !evidence || !evidenceAvailable(evidence, now)
  })
}

/**
 * The photo for one event: the real evidence binary when the row carries a
 * `photo_url`, otherwise the generated preview stand-in.
 */
export function EvidenceImage({
  employee,
  date,
  type,
  evidence,
  className,
}: {
  employee: Employee
  date: string
  type: EvidenceType
  evidence?: SessionEvidence
  className?: string
}) {
  if (evidence?.photo_url)
    return (
      <img
        alt=""
        className={cn("object-cover", className)}
        draggable={false}
        src={evidence.photo_url}
      />
    )
  return (
    <PreviewPhoto
      className={className}
      date={date}
      employee={employee}
      type={type}
    />
  )
}

/** 40 px thumbnail button for one event; placeholder icon when there is no photo. */
export function PhotoThumb({
  employee,
  date,
  type,
  evidence,
  dayLabel,
  now = PREVIEW_NOW,
  onOpen,
}: {
  employee: Employee
  date: string
  type: EvidenceType
  evidence: SessionEvidence | undefined
  dayLabel: string
  now?: number
  onOpen: () => void
}) {
  const label = EVIDENCE_LABEL[type]
  const available = evidence ? evidenceAvailable(evidence, now) : false
  const status = !evidence
    ? "belum ada"
    : available
      ? "lihat bukti"
      : "tanpa foto"
  return (
    <button
      aria-label={`Foto ${label.toLowerCase()} ${dayLabel}, ${status}`}
      className="relative size-10 shrink-0 overflow-hidden rounded-[6px] border border-border bg-muted transition-colors duration-150 ease-out hover:border-border-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-default motion-reduce:transition-none"
      data-backoffice-motion=""
      disabled={!evidence}
      onClick={onOpen}
      title={`${label}: ${status}`}
      type="button"
    >
      {available ? (
        <EvidenceImage
          className="size-full"
          date={date}
          employee={employee}
          evidence={evidence}
          type={type}
        />
      ) : (
        <ImageOff
          aria-hidden="true"
          className="m-auto size-4 text-muted-foreground"
        />
      )}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 bg-black/45 text-center text-[8px] leading-3 font-medium text-white"
      >
        {label}
      </span>
    </button>
  )
}
