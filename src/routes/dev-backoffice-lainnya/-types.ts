export type Simulation =
  | "berisi"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"

/** Audit sources from backend AuditTrailQueryService::SOURCES. */
export type AuditSource =
  | "attendance_event"
  | "approval_request"
  | "approval_decision"
  | "attendance_finalization"
  | "schedule_change"
  | "employee_assignment"
  | "management_change"
  | "report_export"

/**
 * Product rule: approving an employee request is not the same as an Owner
 * correction, so each gets its own kind. `presensi` is the recorded
 * check-in/check-out trail; `lainnya` is a fallback for exports and anything
 * the backend adds later.
 */
export type ActivityKind =
  | "persetujuan"
  | "koreksi"
  | "outlet"
  | "karyawan"
  | "presensi"
  | "lainnya"

/** Before/after pair for one changed field. */
export type ActivityChange = { field: string; before: string; after: string }

/**
 * Structured facts about the source row, additive to the audit API. Used to
 * build human labels instead of printing raw enum values.
 */
export type ActivityContext = Record<string, string | number | null | undefined>

/**
 * UI model for one audit row. Mirrors `AuditEntry` from the old
 * src/routes/reports.audit.tsx plus the `changes` array the list now returns.
 * `details` is only present on the detail response.
 */
export type AuditEntry = {
  source_type: AuditSource | string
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
  changes: ActivityChange[]
  /** Structured source facts from the audit API; absent on older payloads. */
  context?: ActivityContext | null
  /** Free-form detail map; only the detail endpoint returns it. */
  details?: Record<string, unknown> | null
  /**
   * UI grouping derived from source + action, not a backend field.
   */
  kind: ActivityKind
}

/** Role counts for the "Akses & peran" card, from GET /management/access. */
export type RoleSummary = {
  owner: number
  supervisor: number
  employee: number
}

/** One kiosk device row for the disabled-by-default kiosk card. */
export type KioskRow = {
  id: number
  name: string
  outletId: number
  outletName: string
  pairedAt: string
  lastSeenAt: string | null
  expiresAt: string | null
  revokedAt: string | null
}

/** The view model both the preview and production page render. */
export type LainnyaData = {
  entries: AuditEntry[]
  activityCount: number
  roleSummary: RoleSummary
  outlets: Array<{ id: number; name: string }>
  kioskEnabled: boolean
  kiosks: KioskRow[]
  readOnly: boolean
  scopeCaption: string | null
}

export type ActivityDetailEntry = AuditEntry & {
  details: Record<string, unknown> | null
}

/**
 * The data-source boundary for the page. `createPreviewLainnyaSource` wraps the
 * fixtures and preview-store; `createLainnyaApiSource` calls the real API.
 */
export interface LainnyaDataSource {
  load(): Promise<LainnyaData>
  loadDetail(entry: AuditEntry): Promise<ActivityDetailEntry>
  listKiosks(): Promise<KioskRow[]>
  issuePairingCode(input: {
    outletId: number
    name: string
  }): Promise<{ code: string; expiresAt: string }>
  revokeKiosk(id: number): Promise<void>
}
