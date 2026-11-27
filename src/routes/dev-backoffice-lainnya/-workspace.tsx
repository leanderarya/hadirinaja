import { useMemo, useSyncExternalStore } from "react"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  getActivityEvents,
  type PreviewActivityEvent,
  subscribe as subscribePreviewStore,
} from "@/components/backoffice/preview-store"
import { ActivityPanel } from "./-activity"
import { EntryCards } from "./-entries"
import { ACTIVITY, OUTLETS, SUPERVISOR_OUTLET_IDS } from "./-fixture"
import type { AuditEntry, Simulation } from "./-types"

export function LainnyaWorkspace({
  simulation,
  onRetry,
}: {
  simulation: Simulation
  onRetry: () => void
}) {
  const readOnly = simulation === "tidak-berwenang"
  const empty = simulation === "kosong"
  const previewEvents = useSyncExternalStore(
    subscribePreviewStore,
    getActivityEvents,
    getActivityEvents
  )
  const allActivity = useMemo(
    () =>
      [...previewEvents.map(toAuditEntry), ...ACTIVITY].sort((left, right) =>
        right.occurred_at.localeCompare(left.occurred_at)
      ),
    [previewEvents]
  )

  const activity = empty
    ? []
    : readOnly
      ? allActivity.filter(
          (entry) =>
            entry.outlet_id !== null &&
            SUPERVISOR_OUTLET_IDS.includes(entry.outlet_id)
        )
      : allActivity
  const scopeCaption = readOnly
    ? `Outlet yang dapat Anda akses: ${OUTLETS.filter(({ id }) =>
        SUPERVISOR_OUTLET_IDS.includes(id)
      )
        .map(({ name }) => name)
        .join(", ")} · hanya baca`
    : null
  const known = simulation !== "memuat" && simulation !== "gagal"

  return (
    <main className="flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 overflow-hidden p-5">
      <PageHeader
        className="shrink-0 md:min-h-8 md:items-center"
        title="Lainnya"
      />

      <EntryCards
        activityCount={known ? activity.length : null}
        loading={simulation === "memuat"}
        readOnly={readOnly}
      />

      <section
        aria-labelledby="lainnya-panel-title"
        className="min-h-0 flex-1"
        id="lainnya-panel"
      >
        <ActivityPanel
          entries={activity}
          onRetry={onRetry}
          scopeCaption={scopeCaption}
          simulation={simulation}
        />
      </section>
    </main>
  )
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
    kind: event.type === "owner-correction" ? "koreksi" : "karyawan",
  }
}

function previewActivitySourceId(id: string) {
  let hash = 0
  for (const character of id) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  }
  return 1_000_000 + (hash % 2_000_000_000)
}
