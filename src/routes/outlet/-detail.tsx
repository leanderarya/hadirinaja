import { Archive, Building2, Lock, MapPin, Trash2 } from "lucide-react"
import { StatusBadge } from "@/components/backoffice/status-badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import type { Coordinates } from "@/lib/geofence"
import type { OutletDeletionPreview } from "./-api"
import {
  hasCustomRuleOverrides,
  scheduledChange,
  whenLabel,
} from "./-rules"
import { SectionAdvanced } from "./-section-advanced"
import { SectionHistory } from "./-section-history"
import { SectionHours } from "./-section-hours"
import { SectionInfo } from "./-section-info"
import { SectionLocation } from "./-section-location"
import { SectionMode } from "./-section-mode"
import type { SectionSaveError } from "./-section-shell"
import type {
  FullPolicyChange,
  Outlet,
  OutletPolicyFieldKey,
  OutletPolicyOverrides,
  OutletPolicyRules,
  Scope,
  SectionId,
} from "./-types"

// Re-export legacy detail symbols used by the frozen DEV preview route.
export { baseValues, type DetailActions, OutletDetail } from "./-legacy-detail"

export type SettingsDetailError = {
  section: SectionId
  message: string
  isConflict?: boolean
} | null

export type SettingsDetailActions = {
  onStartEdit: (section: SectionId) => void
  onCancelEdit: () => void
  onDirtyChange: (dirty: boolean) => void
  onSaveInfo: (input: { name: string; address: string }) => void
  onSavePolicy: (
    section: Exclude<SectionId, "info">,
    patch: Partial<OutletPolicyRules> & { point?: Coordinates }
  ) => void
  onRevertField: (section: SectionId, key: OutletPolicyFieldKey) => void
  onReload: () => void
  onCancelScheduled?: (change: FullPolicyChange) => void
  onArchive: () => void
  onRestore: () => void
  onRetryArchivePreview?: () => void
  onMoveEmployees?: () => void
}

export function OutletSettingsDetail({
  actions,
  archived,
  archivePending,
  archivePreview,
  availableAttendanceModes = ["personal"],
  businessUnitName,
  changes,
  editingSection,
  effective,
  orgValues,
  outlet,
  overrides,
  pending,
  previewError,
  previewLoading,
  readOnly,
  saveError,
  scope,
  systemPhotoRequired = false,
  today,
  tomorrow,
}: {
  actions: SettingsDetailActions
  archived: boolean
  archivePending: boolean
  archivePreview?: OutletDeletionPreview | null
  availableAttendanceModes?: Array<"personal" | "kiosk" | "hybrid">
  businessUnitName?: string
  changes: FullPolicyChange[]
  editingSection: SectionId | null
  effective: OutletPolicyRules
  orgValues: OutletPolicyRules
  outlet: Outlet | null
  overrides: OutletPolicyOverrides
  pending: boolean
  previewError?: boolean
  previewLoading?: boolean
  readOnly: boolean
  saveError: SettingsDetailError
  scope: Scope
  systemPhotoRequired?: boolean
  today: string
  tomorrow: string
}) {
  const isOrg = scope === "org"
  const hasCustom = !isOrg && hasCustomRuleOverrides(overrides)
  const scheduled = scheduledChange(changes, scope, today)

  function errorFor(section: SectionId): SectionSaveError {
    if (!saveError || saveError.section !== section) return null
    return { message: saveError.message, isConflict: saveError.isConflict }
  }

  return (
    <Card className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 motion-reduce:transition-none nexus:motion-reduce:transition-none">
      <header
        className="flex min-h-14 shrink-0 items-center gap-3 border-b border-border px-5 py-3"
        data-testid="detail-header"
      >
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
        >
          {isOrg ? (
            <Building2 className="size-4" />
          ) : (
            <MapPin className="size-4" />
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2
              className="min-w-0 truncate text-subtitle"
              title={isOrg ? "Semua outlet" : (outlet?.name ?? "")}
            >
              {isOrg ? "Semua outlet" : outlet?.name}
            </h2>
            {!isOrg && !hasCustom && (
              <StatusBadge
                className="shrink-0"
                data-testid="rule-source"
                tone="neutral"
              >
                Ikut semua outlet
              </StatusBadge>
            )}
            {scheduled && (
              <StatusBadge
                className="shrink-0"
                data-testid="scheduled-badge"
                tone="warning"
              >
                Perubahan terjadwal{" "}
                {whenLabel(scheduled.effectiveFrom, tomorrow)}
              </StatusBadge>
            )}
          </div>
          <p className="text-caption">
            {isOrg
              ? "Berlaku untuk outlet yang tidak punya aturan khusus."
              : [
                  `${outlet?.employeeCount ?? 0} karyawan`,
                  businessUnitName || null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5" key={scope}>
        <div className="flex flex-col gap-4">
          {!isOrg && outlet && (
          <SectionInfo
            businessUnitName={businessUnitName}
            editing={editingSection === "info"}
            error={errorFor("info")}
            onCancel={actions.onCancelEdit}
            onDirtyChange={actions.onDirtyChange}
            onEdit={() => actions.onStartEdit("info")}
            onReload={actions.onReload}
            onSave={actions.onSaveInfo}
            outlet={outlet}
            pending={pending}
            readOnly={readOnly}
          />
        )}

        <SectionLocation
          editing={editingSection === "location"}
          error={errorFor("location")}
          hasRadiusOverride={"radiusMeters" in overrides}
          isOrg={isOrg}
          onCancel={actions.onCancelEdit}
          onDirtyChange={actions.onDirtyChange}
          onEdit={() => actions.onStartEdit("location")}
          onReload={actions.onReload}
          onRevertField={(key) => actions.onRevertField("location", key)}
          onSave={(patch) => actions.onSavePolicy("location", patch)}
          orgRadiusMeters={orgValues.radiusMeters}
          outlet={outlet}
          pending={pending}
          radiusMeters={effective.radiusMeters}
          readOnly={readOnly}
        />

        <SectionHours
          editing={editingSection === "hours"}
          error={errorFor("hours")}
          hasOverride={"lateToleranceMinutes" in overrides}
          isOrg={isOrg}
          lateToleranceMinutes={effective.lateToleranceMinutes}
          onCancel={actions.onCancelEdit}
          onDirtyChange={actions.onDirtyChange}
          onEdit={() => actions.onStartEdit("hours")}
          onReload={actions.onReload}
          onRevertField={(key) => actions.onRevertField("hours", key)}
          onSave={(patch) => actions.onSavePolicy("hours", patch)}
          orgLateToleranceMinutes={orgValues.lateToleranceMinutes}
          pending={pending}
          readOnly={readOnly}
        />

        <SectionMode
          availableAttendanceModes={availableAttendanceModes}
          editing={editingSection === "mode"}
          effective={{
            attendanceMode: effective.attendanceMode,
            photoRequired: effective.photoRequired,
            forgotCheckoutHours: effective.forgotCheckoutHours,
          }}
          error={errorFor("mode")}
          isOrg={isOrg}
          onCancel={actions.onCancelEdit}
          onDirtyChange={actions.onDirtyChange}
          onEdit={() => actions.onStartEdit("mode")}
          onReload={actions.onReload}
          onRevertField={(key) => actions.onRevertField("mode", key)}
          onSave={(patch) => actions.onSavePolicy("mode", patch)}
          orgValues={{
            attendanceMode: orgValues.attendanceMode,
            photoRequired: orgValues.photoRequired,
            forgotCheckoutHours: orgValues.forgotCheckoutHours,
          }}
          overrides={overrides}
          pending={pending}
          readOnly={readOnly}
          systemPhotoRequired={systemPhotoRequired}
        />

        <SectionAdvanced
          editing={editingSection === "advanced"}
          effective={{
            earlyMinutes: effective.earlyMinutes,
            lateMinutes: effective.lateMinutes,
            maxAccuracyMeters: effective.maxAccuracyMeters,
            retroactiveRequestLimitDays: effective.retroactiveRequestLimitDays,
            minimumNoticeHours: effective.minimumNoticeHours,
          }}
          error={errorFor("advanced")}
          isOrg={isOrg}
          onCancel={actions.onCancelEdit}
          onDirtyChange={actions.onDirtyChange}
          onEdit={() => actions.onStartEdit("advanced")}
          onReload={actions.onReload}
          onRevertField={(key) => actions.onRevertField("advanced", key)}
          onSave={(patch) => actions.onSavePolicy("advanced", patch)}
          orgValues={{
            earlyMinutes: orgValues.earlyMinutes,
            lateMinutes: orgValues.lateMinutes,
            maxAccuracyMeters: orgValues.maxAccuracyMeters,
            retroactiveRequestLimitDays: orgValues.retroactiveRequestLimitDays,
            minimumNoticeHours: orgValues.minimumNoticeHours,
          }}
          overrides={overrides}
          pending={pending}
          readOnly={readOnly}
        />

          <SectionHistory
            changes={changes}
            onCancelScheduled={actions.onCancelScheduled}
            readOnly={readOnly}
            scope={scope}
            today={today}
          />

          {archived ? (
            <div className="mt-2 border-t border-border pt-4">
              <Button
                className="min-h-11 w-full sm:min-h-9 md:w-auto"
                disabled={archivePending}
                onClick={actions.onRestore}
                type="button"
                variant="outline"
              >
                <Archive aria-hidden="true" data-icon="inline-start" />
                Pulihkan outlet
              </Button>
            </div>
          ) : !readOnly && !isOrg ? (
            <div className="mt-2 border-t border-border pt-4">
              {previewError ? (
                <Button
                  onClick={() => actions.onRetryArchivePreview?.()}
                  type="button"
                  variant="link"
                >
                  Coba lagi
                </Button>
              ) : archivePreview?.can_proceed === false ? (
                <section
                  aria-labelledby="archive-blocked-title"
                  className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4"
                >
                  <div className="flex items-center gap-2">
                    <Lock
                      aria-hidden="true"
                      className="size-4 text-muted-foreground"
                    />
                    <h3 className="text-label" id="archive-blocked-title">
                      Belum bisa diarsipkan
                    </h3>
                  </div>
                  {archivePreview.active_employees.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <p className="text-body">
                        {archivePreview.active_employees.length} karyawan masih
                        ditempatkan di outlet ini:
                      </p>
                      <p
                        className="text-body"
                        data-testid="blocked-employee-summary"
                      >
                        {archivePreview.active_employees
                          .slice(0, 3)
                          .map((employee) => employee.name)
                          .join(", ")}
                        {archivePreview.active_employees.length > 3
                          ? `, dan ${archivePreview.active_employees.length - 3} lainnya`
                          : ""}
                        .
                      </p>
                    </div>
                  )}
                  {archivePreview.active_sessions > 0 && (
                    <p className="text-body">
                      Ada karyawan yang sedang bekerja di outlet ini. Tunggu
                      sampai absen keluar.
                    </p>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    {archivePreview.active_employees.length > 0 && (
                      <Button
                        className="min-h-11"
                        onClick={actions.onMoveEmployees}
                        type="button"
                        variant="outline"
                      >
                        Pindahkan semua karyawan…
                      </Button>
                    )}
                    {archivePreview.active_employees.length > 0 && (
                      <a
                        className="inline-flex min-h-11 items-center rounded-md px-3 text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                        href={`/karyawan?outlet=${archivePreview.outlet.id}`}
                      >
                        Lihat karyawan →
                      </a>
                    )}
                  </div>
                </section>
              ) : (
                <Button
                  className="min-h-11 w-full text-destructive sm:min-h-9 md:w-auto"
                  disabled={previewLoading || archivePending}
                  onClick={actions.onArchive}
                  type="button"
                  variant="outline"
                >
                  {previewLoading ? (
                    "Memeriksa riwayat…"
                  ) : archivePreview?.mode === "delete" ? (
                    <>
                      <Trash2 aria-hidden="true" data-icon="inline-start" />
                      Hapus outlet
                    </>
                  ) : (
                    <>
                      <Archive aria-hidden="true" data-icon="inline-start" />
                      Arsipkan outlet
                    </>
                  )}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  )
}
