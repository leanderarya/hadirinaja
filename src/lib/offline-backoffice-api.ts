/**
 * Offline API fixture for the backoffice review preview.
 *
 * Serves the three GET endpoints the reports overview asks for, straight from
 * clearly-labelled sample data. It exists so the management UI can be reviewed
 * without a running API or an authenticated session. It never writes, and it
 * only answers requests under `/api/v1`; everything else falls through to the
 * real fetch.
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

export function offlineBackofficePreviewUrl(path: string) {
  return `/api/v1${path}`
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

    if (!path.startsWith("/api/v1/")) return previousFetch(input, init)

    const mode = getMode()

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

    return Promise.resolve(
      respond({ message: `Pratinjau offline belum menyediakan ${path}.` }, 404)
    )
  }) as typeof fetch

  globalThis.fetch = stub

  return () => {
    if (globalThis.fetch === stub) globalThis.fetch = previousFetch
  }
}
