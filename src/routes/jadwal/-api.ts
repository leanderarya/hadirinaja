import { apiRequest } from "@/lib/api"
import type {
  CalendarData,
  HolidayListItem,
  MinStaffMap,
  PlannerEntry,
  PlannerWeek,
  SchedulingContext,
  SchedulingHealth,
  ShiftTemplate,
  ShiftVersion,
} from "./-types"

const BASE = "/management/scheduling"

export function fetchSchedulingContext(signal?: AbortSignal) {
  return apiRequest<SchedulingContext>(`${BASE}/context`, { signal })
}

export function fetchSchedulingHealth(signal?: AbortSignal) {
  return apiRequest<SchedulingHealth>(`${BASE}/health`, { signal })
}

export function fetchPlannerWeek(
  outletId: number,
  weekStart: string,
  signal?: AbortSignal
) {
  return apiRequest<PlannerWeek>(
    `${BASE}/planner/outlets/${outletId}/weeks/${weekStart}`,
    { signal }
  )
}

export function savePlannerDraft(
  outletId: number,
  weekStart: string,
  body: { expected_version: number; reason: string; entries: PlannerEntry[] },
  idempotencyKey: string
) {
  return apiRequest<PlannerWeek>(
    `${BASE}/planner/outlets/${outletId}/weeks/${weekStart}/draft`,
    {
      method: "PUT",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}

export function copyPlannerWeek(
  outletId: number,
  weekStart: string,
  body: {
    source_week_start: string
    source_revision_id: number
    expected_version: number
    reason: string
  },
  idempotencyKey: string
) {
  return apiRequest<PlannerWeek>(
    `${BASE}/planner/outlets/${outletId}/weeks/${weekStart}/copy`,
    {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}

export function publishPlannerWeek(
  outletId: number,
  weekStart: string,
  body: {
    expected_version: number
    expected_published_revision_id: number | null
    reason: string
    activate_cutover?: boolean
    warnings_checksum?: string
  },
  idempotencyKey: string
) {
  return apiRequest<PlannerWeek>(
    `${BASE}/planner/outlets/${outletId}/weeks/${weekStart}/publish`,
    {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}

export function fetchShifts(includeArchived = true, signal?: AbortSignal) {
  const query = includeArchived ? "?include_archived=1" : ""
  return apiRequest<{ shift_templates: ShiftTemplate[] }>(
    `${BASE}/shifts${query}`,
    { signal }
  )
}

export function createShift(
  body: {
    name: string
    start_time: string
    end_time: string
    crosses_midnight: boolean
    effective_from: string
    reason: string
  },
  idempotencyKey: string
) {
  return apiRequest<{ shift_template: ShiftTemplate }>(`${BASE}/shifts`, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
  })
}

export function renameShift(
  templateId: number,
  body: { name: string; reason: string },
  idempotencyKey: string
) {
  return apiRequest<{ shift_template?: ShiftTemplate }>(
    `${BASE}/shifts/${templateId}`,
    {
      method: "PUT",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}

export function reviseShift(
  templateId: number,
  body: {
    start_time: string
    end_time: string
    crosses_midnight: boolean
    effective_from: string
    reason: string
  },
  idempotencyKey: string
) {
  return apiRequest<{ version: ShiftVersion }>(
    `${BASE}/shifts/${templateId}/versions`,
    {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}

export function archiveShift(
  templateId: number,
  body: { reason: string },
  idempotencyKey: string
) {
  return apiRequest<{ shift_template?: ShiftTemplate }>(
    `${BASE}/shifts/${templateId}/archive`,
    {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}

export function fetchCalendar(
  outletId: number,
  startDate: string,
  days = 7,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    outlet_id: String(outletId),
    start_date: startDate,
    days: String(days),
  })
  return apiRequest<CalendarData>(`${BASE}/calendar?${params.toString()}`, {
    signal,
  })
}

export function fetchHolidays(from: string, to: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ from, to })
  return apiRequest<{ holidays: HolidayListItem[] }>(
    `${BASE}/holidays?${params.toString()}`,
    { signal }
  )
}

export function saveCalendarVersion(
  body: {
    outlet_id: number
    effective_from: string
    timezone: string
    operating_weekdays: number[]
    reason: string
  },
  idempotencyKey: string
) {
  return apiRequest(`${BASE}/calendar/versions`, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
  })
}

export function saveCalendarException(
  body: {
    outlet_id: number
    calendar_date: string
    status: "open" | "closed"
    holiday_reference_id: number | null
    reason: string
  },
  idempotencyKey: string
) {
  return apiRequest(`${BASE}/calendar/exceptions`, {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
  })
}

export function createHoliday(
  body: {
    holiday_date: string
    name: string
    region: string | null
  },
  idempotencyKey: string
) {
  return apiRequest<{ holiday_reference: HolidayListItem }>(
    `${BASE}/holidays`,
    {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}

export function updateMinStaff(
  outletId: number,
  body: { min_staff: MinStaffMap | null; reason: string },
  idempotencyKey: string
) {
  return apiRequest<{ outlet_id: number; min_staff: MinStaffMap | null }>(
    `${BASE}/outlets/${outletId}/min-staff`,
    {
      method: "PUT",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    }
  )
}
