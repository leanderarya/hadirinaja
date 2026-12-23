import type { PersonalCorrectionOptions } from "@/lib/attendance-correction-navigation"
import type {
  CrossOutletReason,
  EffectiveAttendanceDay,
} from "@/lib/attendance-presentation"
import type { AttendanceEligibilityStatus } from "@/lib/personal-eligibility"

export type PersonalLocationVerdict =
  | "verified"
  | "verified_low_accuracy"
  | "low_accuracy"
  | "outside_range"
  | "permission_denied"
  | "unavailable"
  | "unconfigured"

export type ReviewableSession = {
  id: number
  status: "active" | "closed" | "administratively_resolved"
  work_date: string
  timezone: string
  check_in_at: string
  check_out_at: string | null
  outlet: { id: number; name: string | null }
  home_outlet?: { id: number; name: string | null } | null
  cross_outlet_reason?: string | null
  cross_outlet_note?: string | null
  review_indicators: string[]
}

export type Schedule = {
  work_date: string
  status: "scheduled" | "rest" | "unscheduled"
  outlet: { id: number; name: string } | null
  timezone: string
  shift: { name: string | null; start_time: string; end_time: string } | null
  scheduled_start: string | null
  scheduled_end: string | null
  outlet_operating: boolean | null
  conflicts: string[]
}

export type AttendanceReady = {
  eligibility: {
    status: Exclude<
      AttendanceEligibilityStatus,
      | "employee_link_required"
      | "employee_unavailable"
      | "employee_role_required"
    >
  }
  require_personal_photo?: boolean
  server_time: string
  employee: { id: number; name: string }
  outlets: Array<{ id: number; name: string }>
  selected_outlet_id: number | null
  cross_outlet_targets?: Array<{ id: number; name: string }>
  cross_outlet_target?:
    | (CheckoutDestination & {
        require_personal_photo?: boolean
      })
    | null
  schedule: Schedule | null
  active_session: ReviewableSession | null
  allowed_next_operation: "check_in" | "check_out" | null
  personal_location: PersonalLocationPolicy
  checkout_destination: {
    id: number
    name: string
    timezone: string
    mode_allowed: boolean
    personal_location: PersonalLocationPolicy
  } | null
  effective_attendance?: EffectiveAttendanceDay[]
  correction_options?: PersonalCorrectionOptions
  recent_history: ReviewableSession[]
}

export type PersonalLocationPolicy = {
  required: boolean
  radius_meters: number | null
  geofence_configured: boolean
  latitude?: number | null
  longitude?: number | null
  max_accuracy_meters?: number | null
}

export type AttendanceIdentityUnavailable = {
  eligibility: {
    status:
      | "employee_link_required"
      | "employee_unavailable"
      | "employee_role_required"
  }
  employee: null
}

export type AttendanceState = AttendanceReady | AttendanceIdentityUnavailable

export type CheckoutDestination = NonNullable<
  AttendanceReady["checkout_destination"]
>

export type AttendanceHome = {
  attendance: AttendanceState
  selectedOutletId: string
  selectableOutlets: AttendanceReady["outlets"]
  crossOutletTargets: NonNullable<AttendanceReady["cross_outlet_targets"]>
  checkoutDestinations: CheckoutDestination[]
}

export type AttendanceRequestSummary = {
  id: number
  type: string
  status: "pending" | "approved" | "rejected" | "cancelled"
  details: Record<string, unknown>
}

export type LocationEvidence = {
  status: "provided" | "unavailable" | "permission_denied"
  latitude?: number
  longitude?: number
  accuracy_meters?: number
}

export type AttendanceOperation = "check_in" | "check_out"

export type AttendanceOperationState =
  | "idle"
  | "sending"
  | "checking"
  | "pending"
  | "not_found"
  | "cleanup_failed"
  | "preparation_failed"

export type AttendanceVerificationStage = "destination" | "location" | "photo"

export type PendingOperation = {
  key: string
  operation: AttendanceOperation
  userId: number
  tenantId: number
  employeeId: number
  outletId: number | null
  checkoutSessionId?: number
  crossOutletReason?: CrossOutletReason
  crossOutletNote?: string
  savedAt?: number
  location: LocationEvidence | null
  needsRecovery: boolean
  photoUnavailable?: boolean
  photo?: Blob
  photoSkipped?: boolean
}

export type CheckoutSelection = {
  outletId: number | null
  sessionId: number | null
  employeeId: number
}

export type AttendanceDraft = {
  operation: AttendanceOperation
  crossOutlet?: boolean
  userId: number
  tenantId: number
  employeeId: number
  outletId: number | null
  checkoutSessionId?: number
  outletName: string | null
  crossOutletReason?: CrossOutletReason | null
  crossOutletNote?: string
  location: LocationEvidence
}

export type OperationResult = {
  operation: {
    key: string
    type: AttendanceOperation
    state: "completed" | "pending"
  }
  event?: { id: number; type: AttendanceOperation; recorded_at: string }
  session?: ReviewableSession
  server_time?: string
}

export type AttendanceReceipt = {
  operation: AttendanceOperation
  time: string | null
  totalDuration: string | null
}
