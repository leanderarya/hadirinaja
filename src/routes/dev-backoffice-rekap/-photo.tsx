import { ImageOff } from "lucide-react"
import {
  type Employee,
  type Session,
  type SessionEvidence,
  TODAY,
} from "./-data"

export type EvidenceType = SessionEvidence["type"]
const PREVIEW_NOW = Date.parse(`${TODAY}T23:59:59+07:00`)

export const EVIDENCE_LABEL: Record<EvidenceType, string> = {
  check_in: "Masuk",
  check_out: "Keluar",
}

export function evidenceOf(session: Session | undefined, type: EvidenceType) {
  return session?.evidence.find((item) => item.type === type)
}

export function evidenceAvailable(
  evidence: SessionEvidence,
  now = PREVIEW_NOW
) {
  const expiresAt = Date.parse(evidence.expires_at)
  return evidence.available && Number.isFinite(expiresAt) && expiresAt > now
}

/** A recorded event whose photo is missing or no longer available. */
export function missingPhotos(session: Session | undefined, now = PREVIEW_NOW) {
  return (session?.evidence ?? []).filter(
    (item) => !evidenceAvailable(item, now)
  )
}

function hash(text: string) {
  let value = 0
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) % 9973
  return value
}

/**
 * Generated stand-in for an attendance photo: an abstract silhouette in front
 * of an outlet backdrop. No real faces, no network. Same employee → same
 * figure colours; same outlet → same backdrop; day/type nudge the framing so
 * a filmstrip still shows variation.
 */
export function EvidencePhoto({
  employee,
  date,
  type,
  className,
}: {
  employee: Pick<Employee, "id" | "outletId">
  date: string
  type: EvidenceType
  className?: string
}) {
  const person = hash(employee.id)
  const shot = hash(`${employee.id}${date}${type}`)
  const hue = (person * 37) % 360
  const wall = employee.outletId === "utara" ? 32 : 200
  const shiftX = (shot % 14) - 7
  const shiftY = (shot % 9) - 4
  const light = type === "check_in" ? 88 : 80
  return (
    <svg
      aria-hidden="true"
      className={className}
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 160 120"
    >
      <rect fill={`hsl(${wall} 30% ${light}%)`} height="120" width="160" />
      <rect
        fill={`hsl(${wall} 22% ${light - 14}%)`}
        height="34"
        width="160"
        y="86"
      />
      <rect
        fill={`hsl(${wall} 25% ${light - 24}%)`}
        height="40"
        rx="3"
        width="34"
        x={type === "check_in" ? 116 : 10}
        y="22"
      />
      <g transform={`translate(${shiftX} ${shiftY})`}>
        <path
          d="M40 120 C42 92 58 82 80 82 C102 82 118 92 120 120 Z"
          fill={`hsl(${hue} 32% 42%)`}
        />
        <circle
          cx="80"
          cy="56"
          fill={`hsl(${(hue + 20) % 360} 18% 62%)`}
          r="22"
        />
        <path
          d="M58 52 C58 36 70 30 80 30 C92 30 102 36 102 52 C96 44 66 44 58 52 Z"
          fill={`hsl(${(hue + 200) % 360} 20% 28%)`}
        />
      </g>
    </svg>
  )
}

/** 40 px thumbnail button for one event; placeholder icon when there is no photo. */
export function PhotoThumb({
  employee,
  date,
  type,
  evidence,
  dayLabel,
  onOpen,
}: {
  employee: Employee
  date: string
  type: EvidenceType
  evidence: SessionEvidence | undefined
  dayLabel: string
  onOpen: () => void
}) {
  const label = EVIDENCE_LABEL[type]
  const available = evidence ? evidenceAvailable(evidence) : false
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
        <EvidencePhoto
          className="size-full"
          date={date}
          employee={employee}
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
