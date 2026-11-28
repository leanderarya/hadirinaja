import { type AuthSession, apiRequest, downloadApiFile } from "@/lib/api"
import type { CorrectionInput } from "@/routes/dev-backoffice-rekap/-correction-form"
import {
  type CorrectionKind,
  type Employee,
  REKAP_TIMEZONE,
  type Session,
} from "@/routes/dev-backoffice-rekap/-data"
import { groupEmployees, type ReportPage, type ReportRow } from "./rekap-report"

export type RekapRange = { from: string; to: string }

export type RekapOutletOption = { id: string; name: string; apiId: number }

export type RekapDataset = {
  employees: Employee[]
  /** Rows loaded from the API; the page keys the empty state off this. */
  rowCount: number
  outlets: RekapOutletOption[]
  readOnly: boolean
  canExport: boolean
}

/** What one correction/reconstruction write returns. */
export type CorrectionOutcome = {
  applied: boolean
  classification?: string
  /** The approval request the API created. */
  requestId?: number
  /**
   * The decision the reversal endpoint accepts. Owner corrections apply
   * immediately and the response's `decision_history` carries it.
   */
  decisionId?: number
}

/** A correction write: which session/day, its recorded times and the proposal. */
export type CorrectionRequest = {
  sessionApiId: number
  date: string
  timezone?: string | null
  current: {
    checkIn: string
    checkOut: string | null
    checkOutNextDay: boolean
  }
  kind: CorrectionKind
  input: CorrectionInput
}

/** A reconstruction write: an employee's empty workday. */
export type ReconstructionRequest = {
  employeeApiId: number
  outletApiId: number
  date: string
  timezone?: string | null
  input: CorrectionInput
}

export type RekapSource = {
  load(range: RekapRange): Promise<RekapDataset>
  exportCsv(range: RekapRange): Promise<void>
  correct(request: CorrectionRequest): Promise<CorrectionOutcome>
  reconstruct(request: ReconstructionRequest): Promise<CorrectionOutcome>
  /** Undo an applied Owner correction through the reversal endpoint. */
  reverse(requestId: number, decisionId: number): Promise<void>
}

export type ApiCorrectionResponse = {
  applied: boolean
  classification?: string
  request?: {
    id: number
    status: string
    decision_history?: Array<{ id: number; action: string }>
  }
}

/** The fixed reason the Rekap undo sends to the reversal endpoint. */
export const REVERSAL_REASON = "Dibatalkan dari Rekap"

/** "YYYY-MM-DD" + one day, on the UTC calendar (no machine timezone). */
export function nextDate(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

/**
 * A wall-clock time on a work date in the outlet timezone as an ISO instant
 * with its UTC offset (WIB → `+07:00`). The backend requires the offset.
 */
export function outletInstant(
  date: string,
  time: string,
  timeZone = REKAP_TIMEZONE
) {
  const [hours, minutes] = time.split(/[.:]/).map(Number)
  const wallClock = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
    hours,
    minutes
  )
  const formatter = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  })
  const parts = Object.fromEntries(
    formatter
      .formatToParts(new Date(wallClock))
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, Number(value)])
  )
  const localAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute
  )
  const instant = wallClock - (localAsUtc - wallClock)
  const offsetMinutes = (localAsUtc - instant) / 60_000
  const sign = offsetMinutes < 0 ? "-" : "+"
  const offset = Math.abs(offsetMinutes)
  const offsetText = `${sign}${String(Math.floor(offset / 60)).padStart(2, "0")}:${String(offset % 60).padStart(2, "0")}`
  return `${date}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00${offsetText}`
}

/**
 * POST /management/attendance/sessions/{session}/corrections — only the
 * changed fields plus the required reason, exactly as the old callers send it.
 */
export function correctionBody(
  request: CorrectionRequest,
  timeZone = request.timezone ?? REKAP_TIMEZONE
) {
  const { date, current, input } = request
  const checkOutDate = input.checkOutNextDay ? nextDate(date) : date
  const body: Record<string, string> = { reason: input.reason.trim() }
  if (input.checkIn !== current.checkIn)
    body.effective_check_in_at = outletInstant(date, input.checkIn, timeZone)
  if (
    input.checkOut !== current.checkOut ||
    input.checkOutNextDay !== current.checkOutNextDay
  )
    body.effective_check_out_at = outletInstant(
      checkOutDate,
      input.checkOut,
      timeZone
    )
  return body
}

/** POST /management/attendance/reconstructions — the managed reconstruction contract. */
export function reconstructionBody(
  request: ReconstructionRequest,
  timeZone = request.timezone ?? REKAP_TIMEZONE
) {
  const { date, input } = request
  const checkOutDate = input.checkOutNextDay ? nextDate(date) : date
  return {
    employee_id: request.employeeApiId,
    work_date: date,
    effective_check_in_at: outletInstant(date, input.checkIn, timeZone),
    effective_check_out_at: outletInstant(
      checkOutDate,
      input.checkOut,
      timeZone
    ),
    effective_outlet_id: request.outletApiId,
    reason: input.reason.trim(),
  }
}

/**
 * Reads the decision the reversal endpoint needs from the write response. The
 * correction response's `request.decision_history` lists the applied decision;
 * a pending (202) correction has none, so no undo is offered.
 */
export function reversalTarget(
  response: ApiCorrectionResponse
): number | undefined {
  if (!response.applied) return undefined
  const decision = response.request?.decision_history?.find(
    (entry) => entry.action === "approved" || entry.action === "routine_applied"
  )
  return decision?.id
}

function reportQuery(range: RekapRange, page: number) {
  return new URLSearchParams({
    from: range.from,
    to: range.to,
    page: String(page),
    per_page: "100",
  }).toString()
}

/** Loads every page of the report sequentially; one page in flight at a time. */
export async function loadAllRows(range: RekapRange): Promise<ReportRow[]> {
  const rows: ReportRow[] = []
  let page = 1
  let hasMore = true
  while (hasMore) {
    const result = await apiRequest<ReportPage>(
      `/management/reports/attendance?${reportQuery(range, page)}`
    )
    rows.push(...result.data)
    hasMore = result.pagination.has_more
    page += 1
    // Bounded so a server that keeps claiming more pages cannot spin forever.
    if (page > 200) break
  }
  return rows
}

function outletOptions(rows: readonly ReportRow[]): RekapOutletOption[] {
  const outlets = new Map<number, RekapOutletOption>()
  for (const row of rows)
    for (const outlet of row.outlets)
      outlets.set(outlet.id, {
        id: String(outlet.id),
        name: outlet.name,
        apiId: outlet.id,
      })
  return [...outlets.values()].sort((a, b) => a.apiId - b.apiId)
}

/**
 * Production data source. Every call goes through `apiRequest`, so CSRF,
 * 401/419 and `ApiError` behave like the rest of the app.
 */
export function createRekapApiSource(session: AuthSession): RekapSource {
  const roles = session.active_membership?.roles ?? []
  const canExport = roles.includes("owner")
  // A retry with the same content must reuse its key; a changed body gets a new one.
  const attempts = new Map<string, { body: string; key: string }>()
  function keyFor(path: string, body: unknown) {
    const serialized = JSON.stringify(body)
    const existing = attempts.get(path)
    if (existing?.body === serialized) return existing.key
    const key = crypto.randomUUID()
    attempts.set(path, { body: serialized, key })
    return key
  }

  return {
    async load(range) {
      const rows = await loadAllRows(range)
      return {
        employees: groupEmployees(rows),
        rowCount: rows.length,
        outlets: outletOptions(rows),
        readOnly: !roles.includes("owner"),
        canExport,
      }
    },
    async exportCsv(range) {
      const params = new URLSearchParams({ from: range.from, to: range.to })
      await downloadApiFile(
        `/management/reports/attendance.csv?${params.toString()}`,
        `rekap-presensi-${range.from}-${range.to}.csv`
      )
    },
    async correct(request) {
      const path = `/management/attendance/sessions/${request.sessionApiId}/corrections`
      const body = correctionBody(request)
      const response = await apiRequest<ApiCorrectionResponse>(path, {
        method: "POST",
        headers: { "Idempotency-Key": keyFor(path, body) },
        body,
      })
      attempts.delete(path)
      return {
        applied: response.applied,
        classification: response.classification,
        requestId: response.request?.id,
        decisionId: reversalTarget(response),
      }
    },
    async reverse(requestId, decisionId) {
      const path = `/management/approvals/${requestId}/reversal`
      const body = { decision_id: decisionId, reason: REVERSAL_REASON }
      await apiRequest(path, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body,
      })
    },
    async reconstruct(request) {
      const path = "/management/attendance/reconstructions"
      const body = reconstructionBody(request)
      const response = await apiRequest<ApiCorrectionResponse>(path, {
        method: "POST",
        headers: { "Idempotency-Key": keyFor(path, body) },
        body,
      })
      attempts.delete(path)
      return {
        applied: response.applied,
        requestId: response.request?.id,
        decisionId: reversalTarget(response),
      }
    },
  }
}

/** The session of an employee on a date, for the correction write. */
export function sessionToCorrect(
  employee: Employee,
  date: string
): { session: Session | undefined; timezone: string } {
  return {
    session: employee.sessions.find((item) => item.date === date),
    timezone: employee.outlet?.timezone ?? REKAP_TIMEZONE,
  }
}
