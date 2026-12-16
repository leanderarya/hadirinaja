import { useEffect, useState } from "react"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  formatPolicyRuleValue,
  policyFieldBounds,
  validatePolicyNumberInput,
} from "./-rules"
import {
  OutletFieldSource,
  type SectionSaveError,
  SettingsSectionCard,
} from "./-section-shell"
import type { OutletPolicyFieldKey } from "./-types"

export function SectionHours({
  editing,
  error,
  hasOverride,
  isOrg,
  lateToleranceMinutes,
  onCancel,
  onDirtyChange,
  onEdit,
  onReload,
  onRevertField,
  onSave,
  orgLateToleranceMinutes,
  pending,
  readOnly,
}: {
  editing: boolean
  error: SectionSaveError
  hasOverride: boolean
  isOrg: boolean
  lateToleranceMinutes: number
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
  onEdit: () => void
  onReload: () => void
  onRevertField: (key: OutletPolicyFieldKey) => void
  onSave: (patch: { lateToleranceMinutes: number }) => void
  orgLateToleranceMinutes: number
  pending: boolean
  readOnly: boolean
}) {
  const { min, max } = policyFieldBounds("lateToleranceMinutes")
  const [input, setInput] = useState(String(lateToleranceMinutes))
  const [fieldError, setFieldError] = useState("")

  useEffect(() => {
    if (!editing) {
      setInput(String(lateToleranceMinutes))
      setFieldError("")
    }
  }, [editing, lateToleranceMinutes])

  const dirty = editing && input.trim() !== String(lateToleranceMinutes)

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  function submit() {
    const validation = validatePolicyNumberInput("lateToleranceMinutes", input)
    if (validation) {
      setFieldError(validation)
      return
    }
    setFieldError("")
    if (!dirty) {
      onCancel()
      return
    }
    onSave({ lateToleranceMinutes: Number(input) })
  }

  const summaryText =
    lateToleranceMinutes === 0
      ? "Tanpa toleransi terlambat"
      : `Toleransi ${lateToleranceMinutes} menit`

  return (
    <SettingsSectionCard
      editing={editing}
      error={error}
      hasOverride={!isOrg && hasOverride}
      id="hours"
      onCancel={onCancel}
      onEdit={onEdit}
      onReload={onReload}
      onSave={submit}
      pending={pending}
      readOnly={readOnly}
      summary={summaryText}
      title="Jam absen"
    >
      {editing ? (
        <FieldGroup className="gap-3">
          <Field data-invalid={fieldError ? true : undefined}>
            <FieldLabel htmlFor="hours-late-tolerance">
              Toleransi terlambat (menit)
            </FieldLabel>
            <div className="flex items-center gap-2">
              <Input
                aria-describedby={
                  fieldError
                    ? "hours-late-tolerance-error"
                    : "hours-late-tolerance-hint"
                }
                aria-invalid={fieldError ? true : undefined}
                className="w-28 text-right tabular-nums"
                disabled={pending}
                id="hours-late-tolerance"
                inputMode="numeric"
                max={max}
                min={min}
                onChange={(event) => {
                  setInput(event.target.value)
                  if (fieldError) setFieldError("")
                }}
                step={1}
                type="number"
                value={input}
              />
              <span className="text-caption">menit</span>
            </div>
            <FieldDescription id="hours-late-tolerance-hint">
              Batas waktu sebelum masuk dicatat terlambat ({min}–{max} menit).
            </FieldDescription>
            {fieldError && (
              <FieldError id="hours-late-tolerance-error">
                {fieldError}
              </FieldError>
            )}
            <OutletFieldSource
              fieldLabel="Toleransi terlambat"
              hasOverride={hasOverride}
              isOrg={isOrg}
              onRevert={() => onRevertField("lateToleranceMinutes")}
              orgValueText={formatPolicyRuleValue(
                "lateToleranceMinutes",
                orgLateToleranceMinutes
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
