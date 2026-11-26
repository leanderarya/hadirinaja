import type {
  PreviewCorrectionKind,
  PreviewEvidenceType,
} from "@/components/backoffice/preview-store"

export type Stage = "decision" | "finalization" | "history"
export type CaseType = "correction" | "leave" | "missing" | "conflict"

export type QueueItem = {
  id: string
  type: CaseType
  title: string
  employee: string
  outlet: string
  date: string
  requestedRange?: string
  leaveType?: string
  age: string
  reason: string
  recordedIn: string
  recordedOut: string
  proposedIn: string
  proposedOut: string
  proposedOutNextDay?: boolean
  permission: boolean
  employeeRequest: boolean
  mixedUnscheduled?: boolean
  status: "pending" | "approved" | "rejected"
  finalized: boolean
  onlyUnscheduled?: boolean
  supervisorCorrection?: boolean
  supervisorCorrectionKind?: PreviewCorrectionKind
  employeeId?: string
  outletId?: string
  sessionDate?: string
  recordedEvidence?: PreviewEvidenceType[]
  previewCorrectionId?: string
  decisionNote?: string
  finalizationNote?: string
}
