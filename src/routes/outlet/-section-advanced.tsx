import { ChevronDown, Pencil } from "lucide-react"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import {
  ADVANCED_RULE_KEYS,
  countOverridesInKeys,
  formatPolicyRuleValue,
  FULL_RULE_LABELS,
  policyFieldBounds,
  validatePolicyNumberInput,
} from "./-rules"
import {
  OutletFieldSource,
  SectionErrorAlert,
  SectionFormFooter,
  type SectionSaveError,
} from "./-section-shell"
import type {
  OutletPolicyFieldKey,
  OutletPolicyOverrides,
  OutletPolicyRules,
} from "./-types"

type AdvancedKey =
  | "earlyMinutes"
  | "lateMinutes"
  | "maxAccuracyMeters"
  | "retroactiveRequestLimitDays"
  | "minimumNoticeHours"

const ADVANCED_META: Array<{
  key: AdvancedKey
  id: string
  unit: string
  hint: string
}> = [
  {
    key: "earlyMinutes",
    id: "adv-early-minutes",
    unit: "menit",
    hint: "Berapa menit sebelum jam mulai karyawan boleh absen masuk",
  },
  {
    key: "lateMinutes",
    id: "adv-late-minutes",
    unit: "menit",
    hint: "Batas menit setelah jam mulai karyawan masih boleh absen masuk",
  },
  {
    key: "maxAccuracyMeters",
    id: "adv-max-accuracy",
    unit: "meter",
    hint: "Batas akurasi GPS ponsel agar absen diterima",
  },
  {
    key: "retroactiveRequestLimitDays",
    id: "adv-retroactive-days",
    unit: "hari",
    hint: "Batas hari ke belakang untuk pengajuan koreksi atau izin",
  },
  {
    key: "minimumNoticeHours",
    id: "adv-notice-hours",
    unit: "jam",
    hint: "Batas jam pemberitahuan sebelum perubahan jadwal berlaku",
  },
]

export function SectionAdvanced({
  editing,
  effective,
  error,
  isOrg,
  onCancel,
  onDirtyChange,
  onEdit,
  onReload,
  onRevertField,
  onSave,
  orgValues,
  overrides,
  pending,
  readOnly,
}: {
  editing: boolean
  effective: Pick<OutletPolicyRules, AdvancedKey>
  error: SectionSaveError
  isOrg: boolean
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
  onEdit: () => void
  onReload: () => void
  onRevertField: (key: OutletPolicyFieldKey) => void
  onSave: (patch: Partial<Pick<OutletPolicyRules, AdvancedKey>>) => void
  orgValues: Pick<OutletPolicyRules, AdvancedKey>
  overrides: OutletPolicyOverrides
  pending: boolean
  readOnly: boolean
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Record<AdvancedKey, string>>(() => ({
    earlyMinutes: String(effective.earlyMinutes),
    lateMinutes: String(effective.lateMinutes),
    maxAccuracyMeters: String(effective.maxAccuracyMeters),
    retroactiveRequestLimitDays: String(effective.retroactiveRequestLimitDays),
    minimumNoticeHours: String(effective.minimumNoticeHours),
  }))
  const [errors, setErrors] = useState<Partial<Record<AdvancedKey, string>>>({})

  useEffect(() => {
    if (editing) setOpen(true)
  }, [editing])

  useEffect(() => {
    if (!editing) {
      setDraft({
        earlyMinutes: String(effective.earlyMinutes),
        lateMinutes: String(effective.lateMinutes),
        maxAccuracyMeters: String(effective.maxAccuracyMeters),
        retroactiveRequestLimitDays: String(
          effective.retroactiveRequestLimitDays
        ),
        minimumNoticeHours: String(effective.minimumNoticeHours),
      })
      setErrors({})
    }
  }, [
    editing,
    effective.earlyMinutes,
    effective.lateMinutes,
    effective.maxAccuracyMeters,
    effective.retroactiveRequestLimitDays,
    effective.minimumNoticeHours,
  ])

  const dirty =
    editing &&
    ADVANCED_META.some(
      ({ key }) => draft[key].trim() !== String(effective[key])
    )

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  function submit() {
    const nextErrors: Partial<Record<AdvancedKey, string>> = {}
    for (const { key } of ADVANCED_META) {
      const msg = validatePolicyNumberInput(key, draft[key])
      if (msg) nextErrors[key] = msg
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (!dirty) {
      onCancel()
      return
    }

    const patch: Partial<Pick<OutletPolicyRules, AdvancedKey>> = {}
    for (const { key } of ADVANCED_META) {
      if (draft[key].trim() !== String(effective[key])) {
        patch[key] = Number(draft[key])
      }
    }
    onSave(patch)
  }

  const customCount = isOrg
    ? 0
    : countOverridesInKeys(overrides, ADVANCED_RULE_KEYS)
  const summaryText = isOrg
    ? `Masuk ${effective.earlyMinutes} mnt sebelum · Batas ${effective.lateMinutes} mnt · GPS maks. ${effective.maxAccuracyMeters} m`
    : customCount === 0
      ? "Ikut semua outlet"
      : `${customCount} nilai khusus outlet`

  return (
    <Collapsible className="shrink-0" onOpenChange={setOpen} open={open || editing}>
      <Card
        aria-labelledby="section-heading-advanced"
        className={cn(
          "shrink-0 gap-0 py-0 nexus:gap-0",
          editing && "border-primary/50"
        )}
        data-settings-section="advanced"
        role="region"
      >
        <CardHeader className="py-4">
          <CardTitle>
            <h3 id="section-heading-advanced">
              <CollapsibleTrigger
                className="flex w-full flex-wrap items-center gap-1.5 rounded-sm text-left text-lead text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                disabled={editing}
                type="button"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span>Pengaturan lanjutan</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out motion-reduce:transition-none",
                      (open || editing) && "rotate-180"
                    )}
                  />
                </span>
                {!editing && !isOrg && customCount > 0 && (
                  <Badge data-testid="section-override-advanced" variant="info">
                    Khusus
                  </Badge>
                )}
              </CollapsibleTrigger>
            </h3>
          </CardTitle>
          {!editing && (
            <CardDescription className="text-body text-muted-foreground">
              {summaryText}
            </CardDescription>
          )}
          {!editing && !readOnly && (
            <CardAction>
              <Button
                aria-label="Ubah Pengaturan lanjutan"
                className="min-h-11 sm:min-h-8"
                disabled={pending}
                onClick={() => {
                  setOpen(true)
                  onEdit()
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                <Pencil aria-hidden="true" data-icon="inline-start" />
                Ubah
              </Button>
            </CardAction>
          )}
        </CardHeader>

        <CollapsibleContent>
          {editing ? (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
            >
              <CardContent className="flex flex-col gap-4 border-t border-border py-4">
                <FieldGroup className="gap-4">
                  {ADVANCED_META.map(({ key, id, unit, hint }) => {
                    const { min, max } = policyFieldBounds(key)
                    const fieldError = errors[key]
                    return (
                      <Field
                        data-invalid={fieldError ? true : undefined}
                        key={key}
                      >
                        <FieldLabel htmlFor={id}>
                          {FULL_RULE_LABELS[key]} ({unit})
                        </FieldLabel>
                        <div className="flex items-center gap-2">
                          <Input
                            aria-describedby={
                              fieldError ? `${id}-error` : `${id}-hint`
                            }
                            aria-invalid={fieldError ? true : undefined}
                            className="w-28 text-right tabular-nums"
                            disabled={pending}
                            id={id}
                            inputMode="numeric"
                            max={max}
                            min={min}
                            onChange={(event) => {
                              const value = event.target.value
                              setDraft((curr) => ({ ...curr, [key]: value }))
                              if (errors[key])
                                setErrors((curr) => ({
                                  ...curr,
                                  [key]: undefined,
                                }))
                            }}
                            step={1}
                            type="number"
                            value={draft[key]}
                          />
                          <span className="text-caption">{unit}</span>
                        </div>
                        <FieldDescription id={`${id}-hint`}>
                          {hint} ({min}–{max} {unit}).
                        </FieldDescription>
                        {fieldError && (
                          <FieldError id={`${id}-error`}>
                            {fieldError}
                          </FieldError>
                        )}
                        <OutletFieldSource
                          fieldLabel={FULL_RULE_LABELS[key]}
                          hasOverride={key in overrides}
                          isOrg={isOrg}
                          onRevert={() => onRevertField(key)}
                          orgValueText={formatPolicyRuleValue(
                            key,
                            orgValues[key]
                          )}
                          pending={pending}
                          readOnly={readOnly}
                        />
                      </Field>
                    )
                  })}
                </FieldGroup>
                <SectionErrorAlert error={error} onReload={onReload} />
              </CardContent>
              <SectionFormFooter onCancel={onCancel} pending={pending} />
            </form>
          ) : (
            <CardContent className="flex flex-col divide-y divide-border border-t border-border py-2">
              {ADVANCED_META.map(({ key }) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  key={key}
                >
                  <span className="flex flex-wrap items-center gap-1.5 text-label text-muted-foreground">
                    <span>{FULL_RULE_LABELS[key]}</span>
                    {!isOrg && key in overrides && (
                      <Badge variant="info">Khusus</Badge>
                    )}
                  </span>
                  <span
                    className="text-body font-medium text-foreground tabular-nums"
                    data-testid={`value-${key}`}
                  >
                    {formatPolicyRuleValue(key, effective[key])}
                  </span>
                </div>
              ))}
              {error && (
                <div className="pt-3">
                  <SectionErrorAlert error={error} onReload={onReload} />
                </div>
              )}
            </CardContent>
          )}
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
