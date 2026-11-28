import {
  getActivityEvents,
  type PreviewActivityEvent,
} from "@/components/backoffice/preview-store"
import {
  ACTIVITY,
  OUTLETS,
  ROLE_SUMMARY,
  SUPERVISOR_OUTLET_IDS,
} from "./-fixture"
import type {
  ActivityDetailEntry,
  ActivityKind,
  AuditEntry,
  LainnyaData,
  LainnyaDataSource,
} from "./-types"

function previewActivitySourceId(id: string) {
  let hash = 0
  for (const character of id) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  }
  return 1_000_000 + (hash % 2_000_000_000)
}

function emailActivityKind(event: PreviewActivityEvent): ActivityKind {
  return event.type === "owner-correction" ? "koreksi" : "karyawan"
}

function toAuditEntry(event: PreviewActivityEvent): AuditEntry {
  const sourceId = previewActivitySourceId(event.id)
  const outlet = OUTLETS.find(({ name }) => name === event.outletName)
  const actor =
    event.type === "employee-email-changed"
      ? event.employeeName
      : event.actorName
  const summary =
    event.type === "owner-correction"
      ? `${actor} mengoreksi presensi ${event.employeeName}${event.date ? ` · ${event.date}` : ""}`
      : event.type === "email-link-created"
        ? `${actor} membuat tautan ubah email untuk ${event.employeeName}`
        : event.type === "email-link-revoked"
          ? `${actor} mencabut tautan ubah email untuk ${event.employeeName}`
          : `${event.employeeName} mengubah email masuk`
  return {
    source_type: "management_change",
    source_id: sourceId,
    occurred_at: event.occurredAt,
    actor_user_id: null,
    actor_name: actor,
    employee_id: Number(event.employeeId.replace(/\D/g, "")) || null,
    employee_name: event.employeeName,
    outlet_id: outlet?.id ?? null,
    outlet_name: event.outletName,
    action:
      event.type === "owner-correction"
        ? "attendance_session.corrected"
        : event.type === "email-link-created"
          ? "email_change_link.created"
          : event.type === "email-link-revoked"
            ? "email_change_link.revoked"
            : "user.email_changed",
    summary,
    reason: event.reason ?? null,
    resource_type:
      event.type === "owner-correction" ? "attendance_session" : "user",
    resource_id: sourceId,
    changes: event.changes ?? [],
    details: null,
    kind: emailActivityKind(event),
  }
}

/** Every fixture + preview-store activity row, newest first. */
export function previewEntries(): AuditEntry[] {
  return [...getActivityEvents().map(toAuditEntry), ...ACTIVITY].sort(
    (left, right) => right.occurred_at.localeCompare(left.occurred_at)
  )
}

export function previewSupervisorEntries(): AuditEntry[] {
  return previewEntries().filter(
    (entry) =>
      entry.outlet_id !== null &&
      SUPERVISOR_OUTLET_IDS.includes(entry.outlet_id)
  )
}

/** Outlet names in the preview supervisor's scope, for the caption. */
export function previewScopeCaption(): string {
  return `Outlet yang dapat Anda akses: ${OUTLETS.filter(({ id }) =>
    SUPERVISOR_OUTLET_IDS.includes(id)
  )
    .map(({ name }) => name)
    .join(", ")} · hanya baca`
}

function previewData(readOnly: boolean): LainnyaData {
  return {
    entries: readOnly ? previewSupervisorEntries() : previewEntries(),
    activityCount: (readOnly ? previewSupervisorEntries() : previewEntries())
      .length,
    roleSummary: ROLE_SUMMARY,
    outlets: OUTLETS.map(({ id, name }) => ({ id, name })),
    kioskEnabled: false,
    kiosks: [],
    readOnly,
    scopeCaption: readOnly ? previewScopeCaption() : null,
  }
}

/**
 * Preview implementation of the data-source boundary: fixtures plus the shared
 * preview-store, no network. Kiosk mutations are unavailable in the preview,
 * which is fine because the fixture tenant is V1.0 (kiosk disabled).
 */
export function createPreviewLainnyaSource(
  options: { readOnly?: boolean } = {}
): LainnyaDataSource {
  const readOnly = options.readOnly ?? false
  return {
    async load() {
      return previewData(readOnly)
    },
    async loadDetail(entry): Promise<ActivityDetailEntry> {
      return { ...entry, details: null }
    },
    async listKiosks() {
      return []
    },
    async issuePairingCode() {
      throw new Error("Kiosk tidak tersedia pada pratinjau.")
    },
    async revokeKiosk() {
      throw new Error("Kiosk tidak tersedia pada pratinjau.")
    },
  }
}
