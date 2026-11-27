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

/** Plain-language grouping of audit sources for the "Jenis" filter. */
/**
 * Product rule: approving an employee request is not the same as an Owner
 * correction, so each gets its own kind.
 */
export type ActivityKind = "persetujuan" | "koreksi" | "outlet" | "karyawan"

/** Before/after pair for one changed field. Shape is [BELUM PASTI]. */
export type ActivityChange = { field: string; before: string; after: string }

/**
 * Mirrors `AuditEntry` in src/routes/reports.audit.tsx. `changes` stands in
 * for the untyped `details` of GET /reports/audit/{source}/{entry}.
 */
export type AuditEntry = {
  source_type: AuditSource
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
  /**
   * UI grouping derived from source + action, not a backend field. The real
   * mapping is [BELUM PASTI].
   */
  kind: ActivityKind
}
