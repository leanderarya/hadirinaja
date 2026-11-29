import { formatCompactWorkDate } from "@/lib/attendance-presentation"
import type {
  CaseSource,
  CaseType,
  FinalizationOutcome,
  QueueItem,
  SessionPhoto,
  Stage,
} from "./-components/-types"

/** One row of `GET /management/approvals` (B3 contract). */
export type ApprovalApiRow = {
  id: number
  type: "leave" | "overtime" | "attendance_correction" | "attendance_review"
  status: "pending" | "approved" | "rejected" | "cancelled"
  reversed?: boolean
  employee: { id: number; name: string | null }
  outlet: { id: number; name: string | null } | null
  requester_user_id: number | null
  work_date: string | null
  starts_on: string | null
  ends_on: string | null
  reason: string | null
  details: Record<string, unknown>
  case_type: string | null
  source: CaseSource
  finalized: boolean
  finalization: {
    revision: number
    outcome: string
    reason: string | null
    finalized_at: string
    finalized_by_name: string | null
  } | null
  classification: string | null
  correction: {
    original_values: Record<string, unknown>
    proposed_values: Record<string, unknown>
  } | null
  can_decide: boolean
  eligibility_reason: string | null
  decision_history: Array<{
    id: number
    action: string
    reason: string | null
    actor_user_id: number
    acted_at: string
  }>
}

export type ApprovalsPayload = {
  pending_count: number
  requests: ApprovalApiRow[]
}

const WIB = "Asia/Jakarta"
const TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: WIB,
})
const DATE_FORMAT = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: WIB,
})

const LEAVE_CATEGORY: Record<string, string> = {
  annual: "Permintaan cuti",
  sick: "Permintaan sakit",
  permission: "Permintaan izin",
}

const OUTCOME_BY_LEAVE_CATEGORY: Record<string, FinalizationOutcome> = {
  annual: "leave",
  sick: "sick",
  permission: "permission",
}

/** `HH.MM` in WIB, or "—" when the value is missing or unparsable. */
export function clock(iso: string | null | undefined): string {
  if (!iso) return "—"
  const date = new Date(iso)
  if (Number.isNaN(date.valueOf())) return "—"
  return TIME_FORMAT.format(date).replace(":", ".")
}

/** WIB calendar date (`YYYY-MM-DD`) of an instant. */
export function wibDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.valueOf())) return null
  return DATE_FORMAT.format(date)
}

function statedClock(value: unknown): string {
  return clock(typeof value === "string" ? value : null)
}

function correctionValues(
  row: ApprovalApiRow,
  key: "original" | "proposed"
): Record<string, unknown> | undefined {
  const fromDetails = row.details[key]
  if (fromDetails && typeof fromDetails === "object")
    return fromDetails as Record<string, unknown>
  return key === "original"
    ? row.correction?.original_values
    : row.correction?.proposed_values
}

/**
 * Which chip a decided row belongs to. The backend `type` decides first; an
 * `attendance_review` is split by `details.case_type`.
 */
export function caseTypeOf(row: ApprovalApiRow): CaseType {
  if (row.type === "attendance_correction") return "correction"
  if (row.type === "leave") return "leave"
  if (row.type === "overtime") return "overtime"
  const caseType = row.case_type ?? ""
  if (
    caseType === "potential_absence" ||
    caseType === "leave_attendance_conflict"
  )
    return "conflict"
  return "missing"
}

export function caseTitle(row: ApprovalApiRow): string {
  if (row.type === "attendance_correction") {
    const original = correctionValues(row, "original")
    const proposed = correctionValues(row, "proposed")
    if (
      proposed?.check_in_at !== undefined &&
      proposed.check_in_at !== original?.check_in_at
    )
      return "Koreksi presensi masuk"
    if (proposed?.check_out_at !== undefined) return "Koreksi presensi keluar"
    return "Koreksi presensi"
  }
  if (row.type === "leave")
    return (
      LEAVE_CATEGORY[String(row.details.category ?? "permission")] ??
      "Permintaan izin"
    )
  if (row.type === "overtime") return "Permintaan lembur"
  return (
    {
      potential_absence: "Potensi tidak hadir",
      missing_checkout: "Lupa presensi keluar",
      leave_attendance_conflict: "Izin berbenturan dengan presensi",
      attendance_exception: "Kehadiran perlu ditinjau",
    }[row.case_type ?? ""] ?? "Kehadiran perlu ditinjau"
  )
}

function reviewIndicators(row: ApprovalApiRow): string[] {
  const indicators = row.details.indicators
  return Array.isArray(indicators)
    ? indicators.filter((value): value is string => typeof value === "string")
    : []
}

function ranges(row: ApprovalApiRow) {
  const first = row.work_date ?? row.starts_on
  const last = row.ends_on ?? row.work_date ?? row.starts_on
  if (!first) return "—"
  if (!last || last === first)
    return formatCompactWorkDate(first).replace(",", "")
  return `${formatCompactWorkDate(first).replace(",", "")} – ${formatCompactWorkDate(last).replace(",", "")}`
}

/** Age is measured from the work date: `created_at` is not in the contract. */
export function ageLabel(workDate: string | null, today: string): string {
  if (!workDate) return "—"
  const from = Date.parse(`${workDate}T00:00:00Z`)
  const to = Date.parse(`${today}T00:00:00Z`)
  if (Number.isNaN(from) || Number.isNaN(to)) return "—"
  const days = Math.round((to - from) / 86_400_000)
  if (days <= 0) return days === 0 ? "Hari ini" : `${-days} hari lagi`
  return days === 1 ? "1 hari lalu" : `${days} hari lalu`
}

/** Today's WIB calendar date. */
export function wibToday(now = new Date()): string {
  return DATE_FORMAT.format(now)
}

/**
 * The stage tabs, in one place. Pending waits for a decision; an approved
 * attendance case whose day is not finalized yet waits for finalization;
 * everything else is history. Leave and overtime approvals have no per-day
 * finalization of their own, so a decision on them is already final.
 */
export function stageOf(item: {
  status: string
  finalized: boolean
  reversed?: boolean
  type: CaseType | ApprovalApiRow["type"]
}): Stage {
  if (item.status === "pending") return "decision"
  const attendanceCase =
    item.type === "attendance_correction" ||
    item.type === "attendance_review" ||
    item.type === "conflict" ||
    item.type === "missing" ||
    item.type === "correction"
  if (
    item.status === "approved" &&
    !item.finalized &&
    !item.reversed &&
    attendanceCase
  )
    return "finalization"
  return "history"
}

export function summarizeStages(
  items: readonly QueueItem[]
): Record<Stage, number> {
  return items.reduce<Record<Stage, number>>(
    (counts, item) => {
      // Unscheduled-work-only reviews are informational, not actionable.
      if (!item.onlyUnscheduled) counts[stageOf(item)] += 1
      return counts
    },
    { decision: 0, finalization: 0, history: 0 }
  )
}

function latestDecision(row: ApprovalApiRow, actions: readonly string[]) {
  return [...row.decision_history]
    .reverse()
    .find((decision) => actions.includes(decision.action))
}

export function suggestedOutcome(row: ApprovalApiRow): FinalizationOutcome {
  if (row.type === "leave")
    return (
      OUTCOME_BY_LEAVE_CATEGORY[String(row.details.category ?? "permission")] ??
      "permission"
    )
  if (row.type === "attendance_review" && row.case_type === "potential_absence")
    return "absence"
  return "present"
}

/**
 * Whether the row has a session that needs an attendance outcome at all. Used
 * to hide the "Tetapkan hasil" dialog for leave/overtime history.
 */
export function needsFinalization(row: ApprovalApiRow): boolean {
  return (
    (row.type === "attendance_correction" ||
      row.type === "attendance_review") &&
    row.work_date !== null
  )
}

/**
 * One pure mapping from the approvals payload to the queue view model. All
 * shape conversion for this page lives here, never in components.
 */
export function adaptApprovalRow(
  row: ApprovalApiRow,
  today = wibToday()
): QueueItem {
  const original = correctionValues(row, "original")
  const proposed = correctionValues(row, "proposed")
  const type = caseTypeOf(row)
  const indicators = reviewIndicators(row)
  const unscheduledOnly =
    row.type === "attendance_review" &&
    indicators.length > 0 &&
    indicators.every((indicator) => indicator === "unscheduled_work")
  const workDate = row.work_date
  const proposedOutDate = wibDate(
    typeof proposed?.check_out_at === "string" ? proposed.check_out_at : null
  )
  const recordedDate = wibDate(
    typeof original?.check_in_at === "string" ? original.check_in_at : null
  )
  const proposedOutNextDay = Boolean(
    proposedOutDate &&
      recordedDate &&
      proposedOutDate > recordedDate &&
      proposedOutDate !== workDate
  )
  const approvedDecision =
    row.status === "approved"
      ? latestDecision(row, ["approved", "routine_applied"])
      : undefined
  const lastDecision = latestDecision(row, [
    "approved",
    "routine_applied",
    "rejected",
    "review_accepted",
    "review_rejected",
  ])

  return {
    id: String(row.id),
    type,
    title: caseTitle(row),
    production: true,
    employee: row.employee.name ?? "Karyawan",
    employeeId: String(row.employee.id),
    outletId: row.outlet ? String(row.outlet.id) : undefined,
    outlet: row.outlet?.name ?? "Organisasi",
    date:
      workDate || row.starts_on
        ? formatCompactWorkDate((workDate ?? row.starts_on) as string).replace(
            ",",
            ""
          )
        : "—",
    workDate,
    requestedRange: row.type === "leave" ? ranges(row) : undefined,
    leaveType:
      row.type === "leave"
        ? String(row.details.category ?? "permission")
        : undefined,
    age: ageLabel(workDate ?? row.starts_on, today),
    reason: row.reason ?? "Tanpa alasan tertulis.",
    recordedIn:
      row.type === "leave" || row.type === "overtime"
        ? "—"
        : statedClock(original?.check_in_at),
    recordedOut:
      row.type === "leave" || row.type === "overtime"
        ? "—"
        : statedClock(original?.check_out_at),
    proposedIn:
      row.type === "leave" || row.type === "overtime"
        ? "—"
        : statedClock(proposed?.check_in_at),
    proposedOut:
      row.type === "leave" || row.type === "overtime"
        ? "—"
        : statedClock(proposed?.check_out_at),
    proposedOutNextDay,
    permission: row.can_decide && row.status === "pending",
    employeeRequest: row.source === "employee_request",
    mixedUnscheduled:
      !unscheduledOnly && indicators.includes("unscheduled_work"),
    status: row.status,
    finalized: row.finalized,
    onlyUnscheduled: unscheduledOnly,
    supervisorCorrection: row.source === "supervisor_correction",
    ownerCorrection: row.source === "owner_correction",
    source: row.source,
    caseType: row.case_type,
    reversed: row.reversed,
    eligibilityReason: row.eligibility_reason,
    correctionRequestId:
      row.type === "attendance_correction" ? row.id : undefined,
    classification: row.classification,
    decisions: row.decision_history
      .filter(({ action }) =>
        ["approved", "routine_applied", "rejected", "reversed"].includes(action)
      )
      .map(({ id, action }) => ({ id, action })),
    reversalDecisionId:
      row.type === "attendance_correction" &&
      row.status === "approved" &&
      !row.reversed
        ? approvedDecision?.id
        : undefined,
    decisionNote: lastDecision?.reason ?? undefined,
    finalizationNote: row.finalization?.reason ?? undefined,
    suggestedOutcome: suggestedOutcome(row),
    finalizationBlockedReason: needsFinalization(row)
      ? null
      : "Kasus ini tidak menunggu penetapan hasil.",
    reviewedBasis: null,
    sessionDate: workDate ?? undefined,
  }
}

export function adaptApprovals(
  payload: ApprovalsPayload,
  today = wibToday()
): QueueItem[] {
  return payload.requests.map((row) => adaptApprovalRow(row, today))
}

/** Rows the queue acts on; unscheduled-work-only reviews are informational. */
export function actionableQueue<T extends { onlyUnscheduled?: boolean }>(
  items: T[]
): T[] {
  return items.filter((item) => !item.onlyUnscheduled)
}

export function stageItems(items: QueueItem[], stage: Stage): QueueItem[] {
  return items.filter(
    (item) => !item.onlyUnscheduled && stageOf(item) === stage
  )
}

/** Matches the preview: outlet name plus employee / title / outlet text. */
export function matchesFilters(
  item: QueueItem,
  outlet: string,
  query: string
): boolean {
  return (
    (outlet === "all" || item.outletId === outlet) &&
    `${item.employee} ${item.title} ${item.outlet}`
      .toLocaleLowerCase("id-ID")
      .includes(query.toLocaleLowerCase("id-ID"))
  )
}

export function matchesType(item: QueueItem, type: CaseType | "all"): boolean {
  return type === "all" || item.type === type
}

/** Count of decided corrections/reviews for one employee within 30 days. */
export function employeeHistoryWithin(
  items: readonly QueueItem[],
  item: QueueItem
): QueueItem[] {
  if (!item.employeeId || !item.workDate) return []
  const anchor = Date.parse(`${item.workDate}T00:00:00Z`)
  if (Number.isNaN(anchor)) return []
  return items.filter((candidate) => {
    if (candidate.id === item.id) return false
    if (candidate.employeeId !== item.employeeId) return false
    if (!candidate.workDate) return false
    const date = Date.parse(`${candidate.workDate}T00:00:00Z`)
    if (Number.isNaN(date)) return false
    return Math.abs(date - anchor) <= 30 * 86_400_000
  })
}

/** One attendance day from `GET /management/attendance/effective`. */
export type EffectiveDayApi = {
  work_date: string
  outcome: string
  approved_leave: { category?: string } | null
  is_finalized: boolean
  /** True when an approved correction changed the basis since the last finalization. */
  requires_refinalization?: boolean
  finalization_review_basis?: string | null
  finalization: { revision: number; outcome: string; reason: string } | null
  review: { status: string; indicators: string[] }
  unresolved_conflicts: string[]
  sessions: Array<{
    id: number
    recording_status: string
    original: {
      check_in_at: string | null
      check_out_at: string | null
    }
    effective: {
      check_in_at: string | null
      check_out_at: string | null
      duration_seconds: number | null
      outlet_id: number
    }
    evidence?: Array<{
      event_id: number
      type: "check_in" | "check_out"
      available: boolean
      expires_at: string
    }>
    correction?: { request_id: number; reason: string | null } | null
  }>
}

export type DayContext = {
  reviewedBasis: string | null
  outcome: FinalizationOutcome
  blockedReason: string | null
  photos: SessionPhoto[]
  presence: { checkIn: string; checkOut: string } | null
}

/**
 * The projection's own `outcome` already encodes which finalization outcome the
 * server will accept (`assertOutcomeMatchesProjection`), so it is the source of
 * truth; the leave category only matters when the outcome is the category.
 */
function outcomeFromDay(day: EffectiveDayApi): FinalizationOutcome | null {
  switch (day.outcome) {
    case "confirmed_absence_pending_finalization":
      return "absence"
    case "present":
      return "present"
    case "exceptional_attendance":
      return "exceptional_attendance"
    case "leave":
    case "sick":
    case "permission":
      return day.outcome
    default:
      return null
  }
}

/**
 * Everything the detail pane needs for one attendance day: the review basis the
 * finalization endpoint validates, the most likely outcome, the session photos,
 * and whether the day can be finalized yet.
 */
export function adaptDayContext(
  days: readonly EffectiveDayApi[],
  workDate: string | null,
  fallbackOutcome: FinalizationOutcome = "present"
): DayContext {
  const day = workDate
    ? days.find((candidate) => candidate.work_date === workDate)
    : days[0]
  if (!day)
    return {
      reviewedBasis: null,
      outcome: fallbackOutcome,
      blockedReason: "Hasil kehadiran untuk tanggal ini belum tersedia.",
      photos: [],
      presence: null,
    }
  const photos = day.sessions.flatMap((session) =>
    (session.evidence ?? []).map((evidence) => ({
      type: evidence.type,
      time:
        evidence.type === "check_in"
          ? clock(session.original.check_in_at)
          : clock(session.original.check_out_at),
      eventId: evidence.event_id,
      available: evidence.available,
    }))
  )
  const first = day.sessions[0]
  // `is_finalized` stays false when an approved correction changed the basis, so
  // the server is ready for the next revision; only a still-valid finalization
  // closes the dialog. `reviewed_basis` is the hash the server validates.
  const blockedReason =
    day.review.status === "pending" || day.unresolved_conflicts.length > 0
      ? "Selesaikan tinjauan dan konflik kehadiran sebelum menetapkan hasil."
      : null
  return {
    reviewedBasis: day.finalization_review_basis ?? null,
    outcome: outcomeFromDay(day) ?? fallbackOutcome,
    blockedReason,
    photos,
    presence: first
      ? {
          checkIn: clock(first.original.check_in_at),
          checkOut: clock(first.original.check_out_at),
        }
      : null,
  }
}
