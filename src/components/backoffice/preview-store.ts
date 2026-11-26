export type PreviewCorrectionKind = "close" | "record" | "adjust"
export type PreviewEvidenceType = "check_in" | "check_out"

export type PreviewOwnerCorrection = {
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
  status: "pending" | "approved" | "rejected"
  finalized: boolean
  decisionNote?: string
  finalizationNote?: string
}

let snapshot: readonly PreviewOwnerCorrection[] = []
const listeners = new Set<() => void>()

export function previewCorrectionId(employeeId: string, date: string) {
  return `rekap-${employeeId}-${date}`
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSnapshot() {
  return snapshot
}

function publish(next: readonly PreviewOwnerCorrection[]) {
  snapshot = next
  for (const listener of listeners) listener()
}

export function upsertPreviewCorrection(correction: PreviewOwnerCorrection) {
  publish([...snapshot.filter(({ id }) => id !== correction.id), correction])
}

export function updatePreviewCorrection(
  id: string,
  changes: Partial<PreviewOwnerCorrection>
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
