import { useEffect, useState } from "react"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import {
  countOverridesInKeys,
  formatPolicyRuleValue,
  MODE_RULE_KEYS,
} from "./-rules"
import {
  OutletFieldSource,
  type SectionSaveError,
  SettingsSectionCard,
} from "./-section-shell"
import type {
  OutletPolicyFieldKey,
  OutletPolicyOverrides,
  OutletPolicyRules,
} from "./-types"

const AUTO_CHECKOUT_OPTIONS = [8, 10, 12, 14, 16] as const

export function SectionMode({
  availableAttendanceModes,
  editing,
  effective,
  error,
  onCancel,
  onDirtyChange,
  onEdit,
  onReload,
  onRevertField,
  onSave,
  orgValues,
  overrides,
  isOrg,
  pending,
  readOnly,
  systemPhotoRequired,
}: {
  availableAttendanceModes: Array<"personal" | "kiosk" | "hybrid">
  editing: boolean
  effective: Pick<
    OutletPolicyRules,
    "attendanceMode" | "photoRequired" | "forgotCheckoutHours"
  >
  error: SectionSaveError
  isOrg: boolean
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
  onEdit: () => void
  onReload: () => void
  onRevertField: (key: OutletPolicyFieldKey) => void
  onSave: (
    patch: Partial<
      Pick<
        OutletPolicyRules,
        "attendanceMode" | "photoRequired" | "forgotCheckoutHours"
      >
    >
  ) => void
  orgValues: Pick<
    OutletPolicyRules,
    "attendanceMode" | "photoRequired" | "forgotCheckoutHours"
  >
  overrides: OutletPolicyOverrides
  pending: boolean
  readOnly: boolean
  systemPhotoRequired: boolean
}) {
  const [attendanceMode, setAttendanceMode] = useState(effective.attendanceMode)
  const [photoRequired, setPhotoRequired] = useState(effective.photoRequired)
  const [forgotCheckoutHours, setForgotCheckoutHours] = useState<number | null>(
    effective.forgotCheckoutHours
  )

  useEffect(() => {
    if (!editing) {
      setAttendanceMode(effective.attendanceMode)
      setPhotoRequired(effective.photoRequired)
      setForgotCheckoutHours(effective.forgotCheckoutHours)
    }
  }, [
    editing,
    effective.attendanceMode,
    effective.photoRequired,
    effective.forgotCheckoutHours,
  ])

  const modeChanged = attendanceMode !== effective.attendanceMode
  const photoChanged =
    !systemPhotoRequired && photoRequired !== effective.photoRequired
  const checkoutChanged = forgotCheckoutHours !== effective.forgotCheckoutHours
  const dirty = editing && (modeChanged || photoChanged || checkoutChanged)

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  function submit() {
    if (!dirty) {
      onCancel()
      return
    }
    onSave({
      ...(modeChanged ? { attendanceMode } : {}),
      ...(photoChanged ? { photoRequired } : {}),
      ...(checkoutChanged ? { forgotCheckoutHours } : {}),
    })
  }

  const summaryParts = [
    formatPolicyRuleValue("attendanceMode", effective.attendanceMode),
    systemPhotoRequired
      ? "Foto wajib (sistem)"
      : effective.photoRequired
        ? "Foto wajib"
        : "Foto tidak wajib",
    effective.forgotCheckoutHours === null
      ? "Keluar otomatis mati"
      : `Keluar otomatis ${effective.forgotCheckoutHours} jam`,
  ]

  return (
    <SettingsSectionCard
      editing={editing}
      error={error}
      hasOverride={!isOrg && countOverridesInKeys(overrides, MODE_RULE_KEYS) > 0}
      id="mode"
      onCancel={onCancel}
      onEdit={onEdit}
      onReload={onReload}
      onSave={submit}
      pending={pending}
      readOnly={readOnly}
      summary={summaryParts.join(" · ")}
      title="Cara absen"
    >
      {editing ? (
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="mode-attendance-mode">Cara absen</FieldLabel>
            <NativeSelect
              disabled={pending}
              id="mode-attendance-mode"
              onChange={(event) =>
                setAttendanceMode(
                  event.target.value as OutletPolicyRules["attendanceMode"]
                )
              }
              value={attendanceMode}
            >
              <NativeSelectOption value="personal">
                Dari HP karyawan
              </NativeSelectOption>
              {(["kiosk", "hybrid"] as const).map((mode) => (
                <NativeSelectOption
                  disabled={!availableAttendanceModes.includes(mode)}
                  key={mode}
                  value={mode}
                >
                  {mode === "kiosk" ? "Kiosk di outlet" : "Campuran"}
                  {availableAttendanceModes.includes(mode)
                    ? ""
                    : " · Belum tersedia"}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <OutletFieldSource
              fieldLabel="Cara absen"
              hasOverride={"attendanceMode" in overrides}
              isOrg={isOrg}
              onRevert={() => onRevertField("attendanceMode")}
              orgValueText={formatPolicyRuleValue(
                "attendanceMode",
                orgValues.attendanceMode
              )}
              pending={pending}
              readOnly={readOnly}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="mode-photo-required">Foto wajib</FieldLabel>
            <div className="flex items-center gap-3">
              <Switch
                checked={systemPhotoRequired || photoRequired}
                disabled={pending || systemPhotoRequired}
                id="mode-photo-required"
                onCheckedChange={(checked) => setPhotoRequired(checked)}
              />
              <span className="text-body text-foreground">
                {systemPhotoRequired
                  ? "Wajib · Diwajibkan sistem"
                  : photoRequired
                    ? "Wajib saat absen"
                    : "Tidak wajib"}
              </span>
            </div>
            {systemPhotoRequired ? (
              <FieldDescription>
                Diwajibkan sistem untuk semua organisasi.
              </FieldDescription>
            ) : (
              <OutletFieldSource
                fieldLabel="Foto wajib"
                hasOverride={"photoRequired" in overrides}
                isOrg={isOrg}
                onRevert={() => onRevertField("photoRequired")}
                orgValueText={formatPolicyRuleValue(
                  "photoRequired",
                  orgValues.photoRequired
                )}
                pending={pending}
                readOnly={readOnly}
              />
            )}
          </Field>

          <Field>
            <FieldLabel htmlFor="mode-auto-checkout">
              Absen keluar otomatis
            </FieldLabel>
            <NativeSelect
              disabled={pending}
              id="mode-auto-checkout"
              onChange={(event) =>
                setForgotCheckoutHours(
                  event.target.value === "off"
                    ? null
                    : Number(event.target.value)
                )
              }
              value={
                forgotCheckoutHours === null
                  ? "off"
                  : String(forgotCheckoutHours)
              }
            >
              {AUTO_CHECKOUT_OPTIONS.map((hours) => (
                <NativeSelectOption key={hours} value={String(hours)}>
                  {hours} jam
                </NativeSelectOption>
              ))}
              <NativeSelectOption value="off">Mati</NativeSelectOption>
            </NativeSelect>
            <OutletFieldSource
              fieldLabel="Absen keluar otomatis"
              hasOverride={"forgotCheckoutHours" in overrides}
              isOrg={isOrg}
              onRevert={() => onRevertField("forgotCheckoutHours")}
              orgValueText={formatPolicyRuleValue(
                "forgotCheckoutHours",
                orgValues.forgotCheckoutHours
              )}
              pending={pending}
              readOnly={readOnly}
            />
          </Field>
        </FieldGroup>
      ) : null}
    </SettingsSectionCard>
  )
}
