export type PreviewCorrectionKind = "close" | "record" | "adjust"
export type PreviewEvidenceType = "check_in" | "check_out"

export type PreviewCorrection = {
  id: string
  employee: string
  employeeId: string
  outletId: string
  outlet: string
  date: string
  sessionDate: string
  correctionKind: PreviewCorrectionKind
  recordedIn: string
  recordedOut: string
  recordedEvidence: PreviewEvidenceType[]
  proposedIn: string
  proposedOut: string
  proposedOutNextDay?: boolean
  reason: string
  requestedBy: "supervisor"
  status: "pending" | "approved" | "rejected"
  finalized: boolean
  decisionNote?: string
  finalizationNote?: string
}

const STORAGE_KEY = "hadirinaja:backoffice-preview-corrections:v1"

function isPreviewCorrection(value: unknown): value is PreviewCorrection {
  if (typeof value !== "object" || value === null) return false
  const correction = value as Partial<PreviewCorrection>
  return (
    typeof correction.id === "string" &&
    typeof correction.employee === "string" &&
    typeof correction.employeeId === "string" &&
    typeof correction.outletId === "string" &&
    typeof correction.outlet === "string" &&
    typeof correction.date === "string" &&
    typeof correction.sessionDate === "string" &&
    ["close", "record", "adjust"].includes(correction.correctionKind ?? "") &&
    typeof correction.recordedIn === "string" &&
    typeof correction.recordedOut === "string" &&
    Array.isArray(correction.recordedEvidence) &&
    correction.recordedEvidence.every((evidence) =>
      ["check_in", "check_out"].includes(evidence)
    ) &&
    typeof correction.proposedIn === "string" &&
    typeof correction.proposedOut === "string" &&
    (correction.proposedOutNextDay === undefined ||
      typeof correction.proposedOutNextDay === "boolean") &&
    typeof correction.reason === "string" &&
    correction.requestedBy === "supervisor" &&
    ["pending", "approved", "rejected"].includes(correction.status ?? "") &&
    typeof correction.finalized === "boolean" &&
    (correction.decisionNote === undefined ||
      typeof correction.decisionNote === "string") &&
    (correction.finalizationNote === undefined ||
      typeof correction.finalizationNote === "string")
  )
}

function readSnapshot(): readonly PreviewCorrection[] {
  if (typeof window === "undefined") return []
  try {
    const saved = window.sessionStorage.getItem(STORAGE_KEY)
    if (!saved) return []
    const parsed: unknown = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed.filter(isPreviewCorrection) : []
  } catch {
    return []
  }
}

let snapshot = readSnapshot()
const listeners = new Set<() => void>()

export function previewCorrectionId(employeeId: string, date: string) {
  return `rekap-${employeeId}-${date}`
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSnapshot(): readonly PreviewCorrection[] {
  return snapshot
}

function publish(next: readonly PreviewCorrection[]) {
  snapshot = next
  try {
    if (typeof window !== "undefined")
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // Keep fixture previews usable if session storage is unavailable.
  }
  for (const listener of listeners) listener()
}

export function upsertPreviewCorrection(correction: PreviewCorrection) {
  publish([...snapshot.filter(({ id }) => id !== correction.id), correction])
}

export function updatePreviewCorrection(
  id: string,
  changes: Partial<PreviewCorrection>
) {
  const current = snapshot.find((correction) => correction.id === id)
  if (!current) return
  publish(
    snapshot.map((correction) =>
      correction.id === id ? { ...correction, ...changes } : correction
    )
  )
}

export function removePreviewCorrection(id: string) {
  const next = snapshot.filter((correction) => correction.id !== id)
  if (next.length !== snapshot.length) publish(next)
}
