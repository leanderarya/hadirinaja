/**
 * Offline API fixture for the backoffice review preview.
 *
 * Serves the GET endpoints the reports overview, the planner and the approvals
 * queue ask for, straight from clearly-labelled sample data. It exists so the
 * management UI can be reviewed without a running API or an authenticated
 * session. Nothing under `/api/v1` or `/sanctum` ever reaches the network:
 * reads get fixtures, the approvals page's automatic review discovery gets a
 * local no-op, and every other write is refused locally, so opening a preview
 * cannot create records. Other URLs (Vite assets) fall through to real fetch.
 */

export type OfflinePreviewMode = "filled" | "empty" | "loading" | "failed"

type JsonBody = Record<string, unknown>
type MinimalResponse = {
  ok: boolean
  status: number
  json: () => Promise<unknown>
}

const membership = {
  id: 1,
  tenant: { id: 1, name: "Organisasi contoh" },
  roles: ["owner"],
}

const session = {
  user: { id: 1, name: "Akun contoh", email: "contoh@example.test" },
  memberships: [membership],
  active_membership: membership,
}

const filters = {
  business_units: [{ id: 1, name: "Unit contoh" }],
  outlets: [
    {
      id: 11,
      name: "Outlet contoh utara",
      business_unit_id: 1,
      business_unit_name: "Unit contoh",
    },
    {
      id: 12,
      name: "Outlet contoh selatan",
      business_unit_id: 1,
      business_unit_name: "Unit contoh",
    },
  ],
  maximum_days: 31,
}

const provenance = {
  active_tenant: { name: "Organisasi contoh" },
  generated_at: "2026-11-24T01:30:00Z",
  reporting_semantics: "Pratinjau offline dengan data contoh.",
  values: "Pratinjau offline dengan data contoh.",
}

const filledDashboard: JsonBody = {
  metrics: {
    unique_employees: 18,
    scheduled_employee_workdays: 120,
    recorded_attendance_employee_workdays: 96,
    recorded_attendance_unique_employees: 17,
    employee_workdays: 120,
    attendance_sessions: 104,
    pending_review_requests: 3,
    employee_workdays_with_unresolved_review: 2,
    potential_absence_employee_workdays: 6,
    known_effective_duration_seconds: 745200,
    active_attendance_sessions: 2,
    completed_attendance_sessions: 102,
    known_actual_duration_seconds: 738000,
  },
  outcomes: {
    present: 96,
    exceptional_attendance: 2,
    leave: 8,
    sick: 3,
    permission: 2,
    no_recorded_outcome: 4,
    potential_absence: 6,
    confirmed_absence_pending_finalization: 1,
  },
  approval_requests: {
    total_requests: 9,
    by_type_and_status: [
      { type: "attendance_correction", status: "pending", requests: 2 },
      { type: "attendance_review", status: "pending", requests: 1 },
      { type: "leave", status: "approved", requests: 4 },
      { type: "overtime", status: "rejected", requests: 2 },
    ],
  },
  provenance,
}

const emptyDashboard: JsonBody = {
  metrics: {
    unique_employees: 0,
    scheduled_employee_workdays: 0,
    recorded_attendance_employee_workdays: 0,
    recorded_attendance_unique_employees: 0,
    employee_workdays: 0,
    attendance_sessions: 0,
    pending_review_requests: 0,
    employee_workdays_with_unresolved_review: 0,
    potential_absence_employee_workdays: 0,
    known_effective_duration_seconds: 0,
    active_attendance_sessions: 0,
    completed_attendance_sessions: 0,
    known_actual_duration_seconds: 0,
  },
  outcomes: {},
  approval_requests: { total_requests: 0, by_type_and_status: [] },
  provenance,
}

const sampleEmployees = [
  { id: 901, name: "Karyawan Contoh A" },
  { id: 902, name: "Karyawan Contoh B" },
  { id: 903, name: "Karyawan Contoh C" },
  { id: 904, name: "Karyawan Contoh D" },
]
const sampleShifts = [
  {
    id: 91,
    version_id: 9101,
    name: "Pagi contoh",
    start: "07:30:00",
    end: "15:30:00",
    crosses_midnight: false,
    target: 2,
    weekdays: [1, 2, 3, 4],
  },
  {
    id: 92,
    version_id: 9201,
    name: "Sore contoh",
    start: "14:00:00",
    end: "22:00:00",
    crosses_midnight: false,
    target: 1,
    weekdays: [1, 2, 3, 4],
  },
  {
    id: 93,
    version_id: 9301,
    name: "Weekend contoh",
    start: "10:00:00",
    end: "20:00:00",
    crosses_midnight: false,
    target: 3,
    weekdays: [5, 6, 7],
  },
]
const sampleDates = Array.from({ length: 7 }, (_, index) => {
  const date = new Date("2026-11-23T12:00:00Z")
  date.setUTCDate(date.getUTCDate() + index)
  return date.toISOString().slice(0, 10)
})
const sampleEntries = sampleDates.flatMap((work_date, index) => {
  if (index === 2 || index === 6) return []
  const shiftId = index < 4 ? (index % 2 ? 9201 : 9101) : 9301
  return [
    {
      employee_id: 901,
      work_date,
      status: "work",
      shift_template_version_id: shiftId,
    },
    ...(index % 3 === 0
      ? [
          {
            employee_id: 902,
            work_date,
            status: "work",
            shift_template_version_id: shiftId,
          },
        ]
      : []),
  ]
})
const samplePlannerWeek: JsonBody = {
  version: 1,
  week_start: "2026-11-23",
  draft: {
    revision_id: 1,
    entries: sampleEntries,
    staffing: null,
    publication_warnings: [],
  },
  published: null,
  outlet: { id: 901, name: "Outlet Contoh", weekly_planner_start_on: null },
  employees: sampleEmployees,
  published_weeks: [],
}

export function offlineBackofficePreviewUrl(path: string) {
  return `/api/v1${path}`
}

/* Approvals fixtures: synthetic people and outlets only. */
const approvalsOrganization = {
  tenant: { id: 1, name: "Organisasi contoh" },
  roles: ["owner"],
  business_units: [{ id: 1, name: "Unit contoh" }],
  outlets: [
    { id: 11, name: "Outlet contoh utara", business_unit_id: 1 },
    { id: 12, name: "Outlet contoh selatan", business_unit_id: 1 },
  ],
  employee_count: 4,
}

const approvalsEmployees = [
  { id: 201, name: "Karyawan Contoh A" },
  { id: 202, name: "Karyawan Contoh B" },
  { id: 203, name: "Karyawan Contoh C" },
  { id: 204, name: "Karyawan Contoh D" },
]

function approvalItem(
  id: number,
  overrides: JsonBody & { type: string; employee: { id: number; name: string } }
): JsonBody {
  return {
    id,
    status: "pending",
    reversed: false,
    outlet: { id: 11, name: "Outlet contoh utara" },
    requester_user_id: null,
    work_date: null,
    starts_on: null,
    ends_on: null,
    reason: null,
    details: {},
    classification: null,
    correction: null,
    can_decide: true,
    eligibility_reason: null,
    decision_history: [],
    ...overrides,
  }
}

const sampleApprovals: JsonBody[] = [
  approvalItem(9001, {
    type: "attendance_correction",
    employee: approvalsEmployees[0],
    work_date: "2026-11-23",
    reason: "Lupa absen pulang (contoh).",
    correction: {
      original_values: { check_out_at: null },
      proposed_values: { check_out_at: "2026-11-23T10:05:00Z" },
    },
  }),
  approvalItem(9002, {
    type: "leave",
    employee: approvalsEmployees[1],
    starts_on: "2026-11-26",
    ends_on: "2026-11-27",
    reason: "Cuti keluarga (contoh).",
    details: { category: "annual" },
  }),
  approvalItem(9003, {
    type: "overtime",
    employee: approvalsEmployees[2],
    work_date: "2026-11-22",
    reason: "Stok opname (contoh).",
    details: { minutes: 90 },
  }),
  approvalItem(9004, {
    type: "attendance_review",
    employee: approvalsEmployees[3],
    work_date: "2026-11-21",
    classification: "missing_check_out",
  }),
]

const OFFLINE_WRITE_REFUSED = {
  message: "Pratinjau offline: perubahan tidak dikirim.",
}

/**
 * Replaces `fetch` with an offline stub until the returned restore runs.
 * `getMode` is read per request, so the caller can switch states without
 * reinstalling the stub. Restoring only unwinds the stub this call installed.
 */
export function installOfflineBackofficeApi(
  getMode: () => OfflinePreviewMode
): () => void {
  const previousFetch = globalThis.fetch

  const respond = (body: unknown, status = 200): Response => {
    const ok = status >= 200 && status < 300
    const minimal: MinimalResponse = {
      ok,
      status,
      json: async () => body,
    }
    return minimal as unknown as Response
  }

  const stub = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url
    const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0]
    const method = (
      init?.method ??
      (typeof input === "object" && "method" in input ? input.method : "GET")
    ).toUpperCase()

    // The CSRF handshake precedes every write; answer it locally too.
    if (path === "/sanctum/csrf-cookie")
      return Promise.resolve(respond(null, 204))
    if (!path.startsWith("/api/v1/")) return previousFetch(input, init)

    const mode = getMode()
    const failed = () =>
      Promise.resolve(
        respond(
          { message: "Pratinjau offline: permintaan sengaja digagalkan." },
          500
        )
      )

    if (method !== "GET") {
      // Approvals discovers review cases on load; a local no-op keeps the page
      // working without creating anything.
      if (path === "/api/v1/management/attendance/reviews/discover")
        return Promise.resolve(respond({ discovered: 0 }))
      return Promise.resolve(respond(OFFLINE_WRITE_REFUSED, 403))
    }

    if (path === "/api/v1/management/organization")
      return Promise.resolve(respond(approvalsOrganization))
    if (path === "/api/v1/management/employees")
      return Promise.resolve(respond({ employees: approvalsEmployees }))
    if (path === "/api/v1/management/approvals") {
      if (mode === "failed") return failed()
      if (mode === "loading") return new Promise<Response>(() => {})
      const requests = mode === "empty" ? [] : sampleApprovals
      return Promise.resolve(
        respond({ pending_count: requests.length, requests })
      )
    }
    if (path === "/api/v1/management/attendance/effective")
      return Promise.resolve(respond({ attendance: [] }))
    if (path === "/api/v1/management/correction-evidence/retention")
      return Promise.resolve(respond({ days: 30 }))

    if (path === "/api/v1/auth/me") return Promise.resolve(respond(session))
    if (path === "/api/v1/management/reports/filters")
      return Promise.resolve(respond(filters))
    if (path.startsWith("/api/v1/management/reports/dashboard")) {
      if (mode === "failed")
        return Promise.resolve(
          respond(
            { message: "Pratinjau offline: permintaan sengaja digagalkan." },
            500
          )
        )
      if (mode === "loading") return new Promise<Response>(() => {})
      return Promise.resolve(
        respond(mode === "empty" ? emptyDashboard : filledDashboard)
      )
    }
    if (
      /^\/api\/v1\/management\/scheduling\/outlets\/\d+\/shift-pattern$/.test(
        path
      )
    ) {
      if (mode === "failed")
        return Promise.resolve(
          respond(
            { message: "Pratinjau offline: permintaan sengaja digagalkan." },
            500
          )
        )
      if (mode === "loading") return new Promise<Response>(() => {})
      return Promise.resolve(respond({ shifts: sampleShifts }))
    }
    const plannerMatch = path.match(
      /^\/api\/v1\/management\/scheduling\/planner\/outlets\/(\d+)\/weeks\/(\d{4}-\d{2}-\d{2})$/
    )
    if (plannerMatch && Number(plannerMatch[1]) === 901) {
      if (mode === "failed")
        return Promise.resolve(
          respond(
            { message: "Pratinjau offline: permintaan sengaja digagalkan." },
            500
          )
        )
      if (mode === "loading") return new Promise<Response>(() => {})
      const weekStart = plannerMatch[2]
      const weekDates = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(`${weekStart}T12:00:00Z`)
        date.setUTCDate(date.getUTCDate() + index)
        return date.toISOString().slice(0, 10)
      })
      const entries = sampleEntries.map((entry) => ({
        ...entry,
        work_date:
          weekDates[
            (new Date(`${entry.work_date}T12:00:00Z`).getTime() -
              new Date("2026-11-23T12:00:00Z").getTime()) /
              86_400_000
          ],
      }))
      return Promise.resolve(
        respond({
          ...samplePlannerWeek,
          week_start: weekStart,
          draft: {
            ...(samplePlannerWeek.draft as JsonBody),
            entries: mode === "empty" ? [] : entries,
          },
        })
      )
    }

    return Promise.resolve(
      respond({ message: `Pratinjau offline belum menyediakan ${path}.` }, 404)
    )
  }) as typeof fetch

  globalThis.fetch = stub

  return () => {
    if (globalThis.fetch === stub) globalThis.fetch = previousFetch
  }
}
