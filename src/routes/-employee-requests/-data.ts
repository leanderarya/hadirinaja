import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import {
  type CorrectionSearch,
  correctionSearch,
  type PersonalCorrectionOptions,
} from "@/lib/attendance-correction-navigation"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import {
  invalidate,
  invalidatePrefix,
  isForbidden,
} from "@/lib/backoffice/swr-cache"
import type { RequestAccess } from "@/lib/personal-eligibility"
import {
  attendanceRequestTitle,
  attendanceStatusLabel,
  type BuatStep,
  formatRequestDate,
  formatShortDate,
  parseIsoWorkDate,
  REQUEST_FORM_STEPS,
  type RequestRecord,
  type ShiftChangeRecord,
  type ShiftChangeStatus,
  type ShiftSummary,
  shiftChangeStatusLabel,
  shiftChangeTitle,
} from "./-labels"

export type RequestsSearch = CorrectionSearch & {
  buat?: BuatStep
  week?: string
}

export function requestsSearch(
  search: Record<string, unknown>
): RequestsSearch {
  const base: RequestsSearch =
    search.correction !== undefined ? { ...correctionSearch(search) } : {}

  if (
    typeof search.buat === "string" &&
    (REQUEST_FORM_STEPS as readonly string[]).includes(search.buat)
  ) {
    base.buat = search.buat as BuatStep
  }

  if (typeof search.week === "string" && parseIsoWorkDate(search.week)) {
    base.week = search.week
  }

  return base
}

export type ReconstructionOutlet = { id: number; name: string }

export type EffectiveSession = {
  id: number
  outlet?: { id: number; name: string | null }
  original: {
    check_in_at: string | null
    check_out_at: string | null
    work_date?: string
    events: Array<{ id: number }>
    outlet?: { id: number; name: string | null }
  }
  effective: {
    work_date?: string
    check_in_at: string | null
    check_out_at: string | null
    duration_seconds: number | null
    outlet_id?: number
  }
  correction: { request_id: number; reason: string | null } | null
}

export type EffectiveDay = {
  work_date: string
  outcome: string
  sessions: EffectiveSession[]
  actual_duration_seconds: number | null
  effective_duration_seconds: number | null
  approved_leave: { category?: string } | null
  overtime_requests: Array<{ status: string; details: Record<string, unknown> }>
  review: { status: string; indicators: string[]; cases: RequestRecord[] }
  unresolved_conflicts: string[]
  is_finalized: boolean
}

export type PublishedShiftDay = {
  employee_id?: number
  tenant_id?: number
  work_date: string
  scheduled_start: string | null
  scheduled_end?: string | null
  timezone?: string | null
  status: string
  outlet: { id?: number; name: string } | null
  shift: ShiftSummary | null
  provenance: { source: string; entry_id?: number | null }
  holiday_references?: Array<{
    id?: number
    name: string
    region?: string | null
  }>
  outlet_operating?: boolean | null
  conflicts?: string[]
}

export type RecipientOption = {
  id: number
  name: string
  shifts: Array<{ entry_id: number; date: string; shift: ShiftSummary }>
}

export type AttendanceRequestsPayload = {
  requests: RequestRecord[]
  request_access: RequestAccess
  reconstruction_outlets?: ReconstructionOutlet[]
  employee_id?: number | null
}

export type ShiftChangesPayload = {
  requests: ShiftChangeRecord[]
  server_now?: string
  /** Server minus device clock, measured on arrival: cached data must not age it. */
  clock_offset_ms?: number
  employee_id?: number | null
  unavailable?: boolean
}

export type EffectiveAttendancePayload = {
  attendance: EffectiveDay[]
  correction_options?: PersonalCorrectionOptions
  access?: RequestAccess
}

export type PersonalWeekPayload = {
  week_start: string
  server_time?: string
  clock_offset_ms?: number
  days: PublishedShiftDay[]
  unavailable?: boolean
  forbidden_message?: string
}

export type UnifiedRequestItem =
  | {
      kind: "attendance"
      key: string
      id: number
      title: string
      dateLabel: string
      statusLabel: string
      sortDate: string
      sortActedAt: string
      isPending: boolean
      isNeedsAnswer: false
      isRejected: boolean
      request: RequestRecord
    }
  | {
      kind: "shift_change"
      key: string
      id: number
      title: string
      dateLabel: string
      statusLabel: string
      sortDate: string
      sortActedAt: string
      isPending: boolean
      isNeedsAnswer: boolean
      isRejected: boolean
      effectiveStatus: ShiftChangeStatus
      change: ShiftChangeRecord
    }

export function requestsSessionScope(session: AuthSession): string | null {
  const membership = session.active_membership
  if (!membership) return null
  return `${session.user.id}:${membership.tenant.id}:${membership.id}`
}

export function attendanceRequestsKey(scope: string): string {
  return `employee:requests:attendance:${scope}`
}

export function shiftChangesKey(scope: string): string {
  return `employee:requests:changes:${scope}`
}

export function effectiveAttendanceKey(
  scope: string,
  from: string,
  to: string
): string {
  return `employee:requests:effective:${scope}:${from}:${to}`
}

export function personalWeekKey(scope: string, weekMonday: string): string {
  return `employee:requests:week:${scope}:${weekMonday}`
}

export function invalidateRequestLists(scope: string) {
  invalidate([attendanceRequestsKey(scope), shiftChangesKey(scope)])
  invalidatePrefix(`employee:requests:effective:${scope}:`)
  invalidatePrefix(`employee:requests:week:${scope}:`)
}

export function invalidateEffectiveAndWeeks(scope: string) {
  invalidatePrefix(`employee:requests:effective:${scope}:`)
  invalidatePrefix(`employee:requests:week:${scope}:`)
}

function clockOffset(serverTime: string | undefined): number | undefined {
  const parsed = serverTime ? Date.parse(serverTime) : Number.NaN
  return Number.isFinite(parsed) ? parsed - Date.now() : undefined
}

function redirectIfAuthRecovery(caught: unknown) {
  const recoveryPath = getAuthRecoveryPath(caught)
  if (recoveryPath && typeof window !== "undefined") {
    window.location.assign(recoveryPath)
  }
}

export async function fetchAttendanceRequests(
  signal: AbortSignal
): Promise<AttendanceRequestsPayload> {
  try {
    return await apiRequest<AttendanceRequestsPayload>(
      "/attendance/me/requests",
      { signal }
    )
  } catch (caught) {
    redirectIfAuthRecovery(caught)
    throw caught
  }
}

export async function fetchShiftChanges(
  signal: AbortSignal
): Promise<ShiftChangesPayload> {
  try {
    const payload = await apiRequest<ShiftChangesPayload>(
      "/management/scheduling/me/changes",
      { signal }
    )
    return { ...payload, clock_offset_ms: clockOffset(payload.server_now) }
  } catch (caught) {
    redirectIfAuthRecovery(caught)
    // An organization without scheduling or an employee without scheduling access returns 403.
    if (isForbidden(caught)) {
      return { requests: [], unavailable: true }
    }
    throw caught
  }
}

export async function fetchEffectiveAttendance(
  from: string,
  to: string,
  signal: AbortSignal
): Promise<EffectiveAttendancePayload> {
  try {
    return await apiRequest<EffectiveAttendancePayload>(
      `/attendance/me/effective?from=${from}&to=${to}`,
      { signal }
    )
  } catch (caught) {
    redirectIfAuthRecovery(caught)
    if (
      caught instanceof ApiError &&
      caught.code === "employee_link_required"
    ) {
      return {
        attendance: [],
        access: {
          status: "employee_link_required",
          linked: false,
          can_submit: false,
        },
      }
    }
    throw caught
  }
}

export async function fetchPersonalWeek(
  weekStart: string,
  signal: AbortSignal
): Promise<PersonalWeekPayload> {
  try {
    const payload = await apiRequest<PersonalWeekPayload>(
      `/management/scheduling/me/week?week_start=${weekStart}`,
      { signal }
    )
    return { ...payload, clock_offset_ms: clockOffset(payload.server_time) }
  } catch (caught) {
    redirectIfAuthRecovery(caught)
    if (isForbidden(caught)) {
      return {
        week_start: weekStart,
        days: [],
        unavailable: true,
        forbidden_message:
          caught instanceof ApiError ? caught.message : undefined,
      }
    }
    throw caught
  }
}

export function effectiveShiftChangeStatus(
  row: ShiftChangeRecord,
  clockMs: number,
  serverOffsetMs: number
): ShiftChangeStatus {
  if (
    row.status === "pending" &&
    row.expires_at &&
    Date.parse(row.expires_at) <= clockMs + serverOffsetMs
  ) {
    return "expired"
  }
  return row.status
}

function compareDesc(a: UnifiedRequestItem, b: UnifiedRequestItem): number {
  const dateCmp = b.sortDate.localeCompare(a.sortDate)
  if (dateCmp !== 0) return dateCmp
  const actedCmp = b.sortActedAt.localeCompare(a.sortActedAt)
  if (actedCmp !== 0) return actedCmp
  return b.id - a.id
}

export function groupRequests(
  attendanceRequests: RequestRecord[],
  shiftChanges: ShiftChangeRecord[],
  employeeId: number | null,
  clockMs: number,
  serverOffsetMs: number
): {
  needsAnswer: UnifiedRequestItem[]
  pending: UnifiedRequestItem[]
  completed: UnifiedRequestItem[]
} {
  const needsAnswer: UnifiedRequestItem[] = []
  const pending: UnifiedRequestItem[] = []
  const completed: UnifiedRequestItem[] = []

  for (const request of attendanceRequests) {
    const sortDate =
      request.work_date ?? request.starts_on ?? request.ends_on ?? ""
    const sortActedAt =
      request.decision_history[request.decision_history.length - 1]?.acted_at ??
      ""
    const item: UnifiedRequestItem = {
      kind: "attendance",
      key: `req:${request.id}`,
      id: request.id,
      title: attendanceRequestTitle(request),
      dateLabel: formatRequestDate(request),
      statusLabel: attendanceStatusLabel(request),
      sortDate,
      sortActedAt,
      isPending: request.status === "pending",
      isNeedsAnswer: false,
      isRejected: request.status === "rejected" || Boolean(request.reversed),
      request,
    }
    if (item.isPending) pending.push(item)
    else completed.push(item)
  }

  for (const change of shiftChanges) {
    const effStatus = effectiveShiftChangeStatus(
      change,
      clockMs,
      serverOffsetMs
    )
    const isNeedsAnswer =
      effStatus === "pending" &&
      employeeId !== null &&
      change.recipient_id === employeeId
    const item: UnifiedRequestItem = {
      kind: "shift_change",
      key: `swap:${change.id}`,
      id: change.id,
      title: shiftChangeTitle(change, employeeId),
      dateLabel: formatShortDate(change.source_date),
      statusLabel: shiftChangeStatusLabel(change, effStatus, employeeId),
      sortDate: change.source_date ?? change.target_date ?? "",
      sortActedAt: "",
      isPending: effStatus === "pending",
      isNeedsAnswer,
      isRejected: effStatus === "rejected",
      effectiveStatus: effStatus,
      change,
    }
    if (isNeedsAnswer) needsAnswer.push(item)
    else if (item.isPending) pending.push(item)
    else completed.push(item)
  }

  needsAnswer.sort((a, b) => {
    const dateCmp = a.sortDate.localeCompare(b.sortDate)
    return dateCmp !== 0 ? dateCmp : b.id - a.id
  })
  pending.sort(compareDesc)
  completed.sort(compareDesc)

  return { needsAnswer, pending, completed }
}
