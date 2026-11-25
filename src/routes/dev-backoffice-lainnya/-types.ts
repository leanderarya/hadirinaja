export type Simulation =
  | "berisi"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"

export type Tab = "kiosk" | "riwayat"

/** Mirrors `KioskDevice` in src/lib/api.ts (GET /management/kiosks). */
export type KioskDevice = {
  id: number
  name: string
  outlet_id: number
  outlet_name: string
  paired_at: string
  credential_expires_at: string | null
  last_seen_at: string | null
  revoked_at: string | null
}

export type KioskStatus = "active" | "expired" | "revoked"

/** Mirrors POST /management/kiosks/pairing-codes (KioskPairingService). */
export type PairingCode = {
  pairing_code: string
  expires_at: string
}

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
export type ActivityKind =
  | "persetujuan"
  | "koreksi"
  | "kiosk"
  | "outlet"
  | "karyawan"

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
