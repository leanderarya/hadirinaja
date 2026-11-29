import { ApiError, apiRequest } from "@/lib/api"
import {
  type ApprovalApiRow,
  type ApprovalsPayload,
  adaptApprovals,
  adaptDayContext,
  type DayContext,
  type EffectiveDayApi,
  wibToday,
} from "./-adapter"
import type { OutletOption } from "./-components/-queue-panel"
import type { FinalizationOutcome, QueueItem } from "./-components/-types"

export type QueueSnapshot = {
  pendingCount: number
  items: QueueItem[]
  outlets: OutletOption[]
}

export type DiscoverResult = { created: number; existing: number }

export type DecisionPayload = "approved" | "rejected"

/**
 * Everything the Perlu ditindak page reads and writes. Two implementations sit
 * behind it: `createApiQueueSource` (production, real endpoints) and
 * `createPreviewQueueSource` (the DEV fixture route).
 */
export interface QueueSource {
  /** Load the queue plus the outlets the actor may filter on. */
  load(): Promise<QueueSnapshot>
  /** Session photos, review basis and the likely outcome for one case. */
  dayContext(item: QueueItem): Promise<DayContext>
  decide(
    item: QueueItem,
    decision: DecisionPayload,
    reason: string
  ): Promise<void>
  finalize(
    item: QueueItem,
    outcome: FinalizationOutcome,
    reason: string,
    reviewedBasis: string | null
  ): Promise<void>
  reverse(item: QueueItem, decisionId: number, reason: string): Promise<void>
  discover(): Promise<DiscoverResult>
}

/** The 13-day review window the old page discovered over. */
function discoverWindow(today = wibToday()) {
  const end = Date.parse(`${today}T00:00:00Z`)
  const from = new Date(end - 13 * 86_400_000).toISOString().slice(0, 10)
  return { from, to: today }
}

/**
 * Reuses the old page's idempotency behaviour: a retry of the same payload
 * reuses the key, a changed payload gets a fresh one.
 */
function idempotencyKey(
  attempt: { payload: string; key: string } | null,
  payload: string
): string {
  if (attempt?.payload === payload) return attempt.key
  return crypto.randomUUID()
}

export function createApiQueueSource(): QueueSource {
  let decisionAttempt: { payload: string; key: string } | null = null
  let reversalAttempt: { payload: string; key: string } | null = null

  return {
    async load() {
      const [queue, organization] = await Promise.all([
        apiRequest<ApprovalsPayload>("/management/approvals"),
        apiRequest<{ outlets: Array<{ id: number; name: string }> }>(
          "/management/organization"
        ),
      ])
      return {
        pendingCount: queue.pending_count,
        items: adaptApprovals(queue),
        outlets: organization.outlets.map((outlet) => ({
          value: String(outlet.id),
          label: outlet.name,
        })),
      }
    },

    async dayContext(item) {
      if (!item.employeeId || !item.workDate)
        return adaptDayContext([], null, item.suggestedOutcome)
      const query = new URLSearchParams({
        employee_id: item.employeeId,
        from: item.workDate,
        to: item.workDate,
      })
      const payload = await apiRequest<{ attendance: EffectiveDayApi[] }>(
        `/management/attendance/effective?${query.toString()}`
      )
      return adaptDayContext(
        payload.attendance,
        item.workDate,
        item.suggestedOutcome
      )
    },

    async decide(item, decision, reason) {
      const body = { decision, reason: reason.trim() || undefined }
      const payload = JSON.stringify({ id: item.id, ...body })
      const key = idempotencyKey(decisionAttempt, payload)
      decisionAttempt = { payload, key }
      try {
        await apiRequest(`/management/approvals/${item.id}/decision`, {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body,
        })
        decisionAttempt = null
      } catch (caught) {
        // A 422 means the payload never landed; a new attempt may use a new key.
        if (caught instanceof ApiError && caught.status === 422)
          decisionAttempt = null
        throw caught
      }
    },

    async finalize(item, outcome, reason, reviewedBasis) {
      if (!item.employeeId || !item.workDate)
        throw new Error("Kasus ini tidak memiliki tanggal kerja.")
      await apiRequest("/management/attendance/finalizations", {
        method: "POST",
        body: {
          employee_id: Number(item.employeeId),
          work_date: item.workDate,
          outcome,
          reason,
          reviewed_basis: reviewedBasis ?? undefined,
        },
      })
    },

    async reverse(item, decisionId, reason) {
      const body = { decision_id: decisionId, reason }
      const payload = JSON.stringify({ id: item.id, ...body })
      const key = idempotencyKey(reversalAttempt, payload)
      reversalAttempt = { payload, key }
      try {
        await apiRequest(`/management/approvals/${item.id}/reversal`, {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body,
        })
        reversalAttempt = null
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 422)
          reversalAttempt = null
        throw caught
      }
    },

    async discover() {
      return apiRequest<DiscoverResult>(
        "/management/attendance/reviews/discover",
        { method: "POST", body: discoverWindow() }
      )
    },
  }
}

/** The API's message for a mutation, preferring a field error when present. */
export function mutationMessage(
  caught: unknown,
  fields: readonly string[],
  fallback: string
): string {
  if (!(caught instanceof ApiError)) return fallback
  for (const field of fields) {
    const message = caught.errors?.[field]?.[0]
    if (message) return message
  }
  return caught.message || fallback
}

export function isForbidden(caught: unknown): boolean {
  return caught instanceof ApiError && caught.status === 403
}

export type { ApprovalApiRow, ApprovalsPayload }
