import {
  type AuthSession,
  apiRequest,
  type KioskDevice,
  type OrganizationSummary,
} from "@/lib/api"
import { activityLabel } from "@/lib/backoffice/activity-labels"
import { parseInstant } from "@/lib/instant"
import type {
  ActivityChange,
  ActivityContext,
  ActivityDetailEntry,
  ActivityKind,
  AuditEntry,
  KioskRow,
  LainnyaData,
  LainnyaDataSource,
  RoleSummary,
} from "@/routes/dev-backoffice-lainnya/-types"

type ApiAuditChange = {
  field: string
  before: string | null
  after: string | null
}

type ApiAuditEntry = {
  source_type: string
  source_id: number
  occurred_at: string
  actor_user_id: number | null
  actor_name: string | null
  employee_id: number | null
  employee_name: string | null
  outlet_id: number | null
  outlet_name: string | null
  action: string
  summary: string
  reason: string | null
  resource_type: string | null
  resource_id: number | null
  changes?: ApiAuditChange[]
  context?: ActivityContext | null
  details?: Record<string, unknown>
}

type ApiAuditPage = {
  data: ApiAuditEntry[]
  pagination: { total: number }
}

type ApiAuditDetail = { entry: ApiAuditEntry }

type ApiAccess = {
  members: Array<{ roles: string[] }>
  employees: Array<{ id: number }>
}

/**
 * Maps the backend `source_type`/`action` pair to the product's activity kind.
 * Pure so it is unit tested on its own.
 */
export function activityKindFor(
  sourceType: string,
  action: string
): ActivityKind {
  switch (sourceType) {
    case "approval_request":
    case "approval_decision":
    case "attendance_finalization":
      return "persetujuan"
    case "schedule_change":
      return "outlet"
    case "employee_assignment":
      return "karyawan"
    case "attendance_event":
      return "presensi"
    case "management_change":
      return action.includes("correct") ? "koreksi" : "karyawan"
    default:
      return "lainnya"
  }
}

function normalizeChangeValue(value: string | null): string {
  return value === null || value === "" ? "—" : value
}

export function mapAuditEntry(row: ApiAuditEntry): AuditEntry {
  const changes: ActivityChange[] = (row.changes ?? []).map((change) => ({
    field: change.field,
    before: normalizeChangeValue(change.before),
    after: normalizeChangeValue(change.after),
  }))
  return {
    source_type: row.source_type,
    source_id: row.source_id,
    occurred_at: row.occurred_at,
    actor_user_id: row.actor_user_id,
    actor_name: row.actor_name,
    employee_id: row.employee_id,
    employee_name: row.employee_name,
    outlet_id: row.outlet_id,
    outlet_name: row.outlet_name,
    action: row.action,
    summary: activityLabel(row),
    reason: row.reason,
    resource_type: row.resource_type,
    resource_id: row.resource_id,
    changes,
    context: row.context ?? null,
    details: row.details ?? null,
    kind: activityKindFor(row.source_type, row.action),
  }
}

/** Owner, supervisor and employee-profile counts for the access card. */
export function summarizeRoles(access: ApiAccess): RoleSummary {
  let owner = 0
  let supervisor = 0
  for (const member of access.members) {
    if (member.roles.includes("owner")) owner += 1
    if (member.roles.includes("supervisor")) supervisor += 1
  }
  return { owner, supervisor, employee: access.employees.length }
}

export function mapKioskRow(device: KioskDevice): KioskRow {
  return {
    id: device.id,
    name: device.name,
    outletId: device.outlet_id,
    outletName: device.outlet_name,
    pairedAt: device.paired_at,
    lastSeenAt: device.last_seen_at,
    expiresAt: device.credential_expires_at,
    revokedAt: device.revoked_at,
  }
}

/** WIB (Asia/Jakarta, UTC+7) calendar date, YYYY-MM-DD. */
export function wibDate(iso: string | Date): string {
  const time = typeof iso === "string" ? parseInstant(iso) : iso.getTime()
  return new Date(time + 7 * 3_600_000).toISOString().slice(0, 10)
}

/** The seven WIB days ending today, inclusive. */
export function sevenDayRange(now = new Date()): { from: string; to: string } {
  const to = wibDate(now)
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - 6 * 86_400_000)
    .toISOString()
    .slice(0, 10)
  return { from, to }
}

function query(range: { from: string; to: string }, extra?: string): string {
  const params = new URLSearchParams({
    from: range.from,
    to: range.to,
    per_page: "50",
    page: "1",
  })
  return `${params.toString()}${extra ? `&${extra}` : ""}`
}

/**
 * Production data source for the Lainnya page. Reads through the shared
 * `apiRequest` so CSRF, 401/419 and `ApiError` behave exactly like the rest of
 * the app.
 */
export function createLainnyaApiSource(
  session: AuthSession,
  options?: { now?: () => Date }
): LainnyaDataSource {
  const now = options?.now ?? (() => new Date())
  const roles = session.active_membership?.roles ?? []
  const readOnly = !roles.includes("owner")
  const kioskEnabled = session.features.kiosk_enabled
  const range = () => sevenDayRange(now())

  return {
    async load(): Promise<LainnyaData> {
      const span = range()
      const [audit, access, organization, kioskPayload] = await Promise.all([
        apiRequest<ApiAuditPage>(`/management/reports/audit?${query(span)}`),
        apiRequest<ApiAccess>("/management/access"),
        apiRequest<OrganizationSummary>("/management/organization"),
        kioskEnabled
          ? apiRequest<{ kiosks: KioskDevice[] }>("/management/kiosks")
          : Promise.resolve({ kiosks: [] as KioskDevice[] }),
      ])

      const outlets = organization.outlets.map((outlet) => ({
        id: outlet.id,
        name: outlet.name,
      }))
      const entries = audit.data.map(mapAuditEntry)

      return {
        entries,
        activityCount: audit.pagination.total,
        roleSummary: summarizeRoles(access),
        outlets,
        kioskEnabled,
        kiosks: kioskPayload.kiosks.map(mapKioskRow),
        readOnly,
        scopeCaption: readOnly
          ? `Outlet yang dapat Anda akses: ${
              outlets.map((outlet) => outlet.name).join(", ") ||
              "sesuai izin akun Anda"
            } · hanya baca`
          : null,
      }
    },

    async loadDetail(entry: AuditEntry): Promise<ActivityDetailEntry> {
      const span = range()
      const response = await apiRequest<ApiAuditDetail>(
        `/management/reports/audit/${entry.source_type}/${entry.source_id}?${query(span)}`
      )
      return mapAuditEntry(response.entry) as ActivityDetailEntry
    },

    async listKiosks(): Promise<KioskRow[]> {
      const payload = await apiRequest<{ kiosks: KioskDevice[] }>(
        "/management/kiosks"
      )
      return payload.kiosks.map(mapKioskRow)
    },

    async issuePairingCode(input: {
      outletId: number
      name: string
    }): Promise<{ code: string; expiresAt: string }> {
      const result = await apiRequest<{
        pairing_code: string
        expires_at: string
      }>("/management/kiosks/pairing-codes", {
        method: "POST",
        body: { outlet_id: input.outletId, name: input.name },
      })
      return { code: result.pairing_code, expiresAt: result.expires_at }
    },

    async revokeKiosk(id: number): Promise<void> {
      await apiRequest(`/management/kiosks/${id}/revoke`, { method: "POST" })
    },
  }
}
