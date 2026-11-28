import type {
  PreviewCorrectionKind,
  PreviewEvidenceType,
} from "@/components/backoffice/preview-store"

export type Stage = "decision" | "finalization" | "history"
export type CaseType =
  | "correction"
  | "leave"
  | "missing"
  | "conflict"
  | "overtime"

/** Server-owned finalization outcomes (`POST /management/attendance/finalizations`). */
export type FinalizationOutcome =
  | "present"
  | "leave"
  | "sick"
  | "permission"
  | "absence"
  | "exceptional_attendance"

/** Where the queue row came from (`source` in the API payload). */
export type CaseSource =
  | "owner_correction"
  | "supervisor_correction"
  | "employee_request"
  | "system"

export type SessionPhoto = {
  type: "check_in" | "check_out"
  time: string
  eventId: number
  available: boolean
}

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
  status: "pending" | "approved" | "rejected" | "cancelled"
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
  /** Production-only fields. */
  production?: boolean
  ownerCorrection?: boolean
  reversed?: boolean
  caseType?: string | null
  source?: CaseSource
  /** Why the signed-in actor cannot decide this case; shown instead of buttons. */
  eligibilityReason?: string | null
  /** Wall-clock work date (`YYYY-MM-DD`) the case belongs to. */
  workDate?: string | null
  /** Approval id for the correction-evidence panel and for reversal. */
  correctionRequestId?: number
  /** `sensitive` or `routine`; decides whether a supplement can be required. */
  classification?: string | null
  /** Decision history, used by the evidence panel's attachment binding. */
  decisions?: Array<{ id: number; action: string }>
  /** Decision id used by "Batalkan keputusan". */
  reversalDecisionId?: number
  /** Session photos resolved from the effective projection. */
  sessionPhotos?: SessionPhoto[]
  /** The projection denied photo access, so the photo block stays hidden. */
  photoUnavailable?: boolean
  /** Pre-selected finalization outcome. */
  suggestedOutcome?: FinalizationOutcome
  /** Why the case cannot be finalized yet. */
  finalizationBlockedReason?: string | null
  /** Server-owned review basis, sent back as `reviewed_basis`. */
  reviewedBasis?: string | null
}

/** Read-only context the production page needs before finalizing a case. */
export type FinalizationContext = {
  reviewedBasis: string | null
  suggestedOutcome: FinalizationOutcome
  photos: SessionPhoto[]
  presence: { checkIn: string; checkOut: string } | null
}
