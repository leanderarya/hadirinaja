import { Info } from "lucide-react"
import { useEffect, useState } from "react"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { type Coordinates, validCoordinates } from "@/lib/geofence"
import { RadiusMap } from "./-map"
import { PointEditor, samePoint } from "./-point-editor"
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
import type { Outlet, OutletPolicyFieldKey } from "./-types"

const SLIDER_VISUAL_MAX = 500
const SLIDER_STEP = 5

function coordinatesOfOutlet(outlet: Outlet | null): Coordinates | null {
  if (
    !outlet ||
    typeof outlet.latitude !== "number" ||
    typeof outlet.longitude !== "number" ||
    !validCoordinates({ latitude: outlet.latitude, longitude: outlet.longitude })
  ) {
    return null
  }
  return { latitude: outlet.latitude, longitude: outlet.longitude }
}

export function SectionLocation({
  editing,
  error,
  hasRadiusOverride,
  isOrg,
  onCancel,
  onDirtyChange,
  onEdit,
  onReload,
  onRevertField,
  onSave,
  orgRadiusMeters,
  outlet,
  pending,
  radiusMeters,
  readOnly,
}: {
  editing: boolean
  error: SectionSaveError
  hasRadiusOverride: boolean
  isOrg: boolean
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
  onEdit: () => void
  onReload: () => void
  onRevertField: (key: OutletPolicyFieldKey) => void
  onSave: (patch: { radiusMeters?: number; point?: Coordinates }) => void
  orgRadiusMeters: number
  outlet: Outlet | null
  pending: boolean
  radiusMeters: number
  readOnly: boolean
}) {
  const { min, max } = policyFieldBounds("radiusMeters")
  const currentPoint = isOrg ? null : coordinatesOfOutlet(outlet)
  const currentLat = currentPoint?.latitude ?? null
  const currentLng = currentPoint?.longitude ?? null

  const [radiusInput, setRadiusInput] = useState(String(radiusMeters))
  const [radiusError, setRadiusError] = useState("")
  const [pointDraft, setPointDraft] = useState<Coordinates | null>(currentPoint)

  useEffect(() => {
    if (!editing) {
      setRadiusInput(String(radiusMeters))
      setRadiusError("")
      setPointDraft(
        currentLat !== null && currentLng !== null
          ? { latitude: currentLat, longitude: currentLng }
          : null
      )
    }
  }, [editing, radiusMeters, currentLat, currentLng])

  const parsedRadius = Number(radiusInput)
  const radiusChanged =
    editing &&
    (radiusInput.trim() !== String(radiusMeters) ||
      (Number.isFinite(parsedRadius) && parsedRadius !== radiusMeters))
  const pointChanged =
    editing && !isOrg && !samePoint(currentPoint, pointDraft)
  const dirty = radiusChanged || pointChanged

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  function submit() {
    const validation = validatePolicyNumberInput("radiusMeters", radiusInput)
    if (validation) {
      setRadiusError(validation)
      return
    }
    setRadiusError("")
    if (!dirty) {
      onCancel()
      return
    }
    onSave({
      ...(radiusChanged ? { radiusMeters: Number(radiusInput) } : {}),
      ...(pointChanged && pointDraft ? { point: pointDraft } : {}),
    })
  }

  const summaryText = isOrg
    ? `Radius ${radiusMeters} m`
    : `Radius ${radiusMeters} m · ${currentPoint ? "Titik sudah diatur" : "Titik belum diatur"}`

  const actionLabel = !isOrg && !currentPoint ? "Atur titik" : "Ubah"

  const previewRadius =
    Number.isFinite(parsedRadius) && parsedRadius >= min && parsedRadius <= max
      ? parsedRadius
      : radiusMeters

  const sliderValue = Math.min(
    SLIDER_VISUAL_MAX,
    Math.max(min, Number.isFinite(parsedRadius) ? parsedRadius : radiusMeters)
  )

  return (
    <SettingsSectionCard
      actionLabel={actionLabel}
      editing={editing}
      error={error}
      hasOverride={!isOrg && hasRadiusOverride}
      id="location"
      onCancel={onCancel}
      onEdit={onEdit}
      onReload={onReload}
      onSave={submit}
      pending={pending}
      readOnly={readOnly}
      summary={summaryText}
      title="Lokasi"
    >
      {editing ? (
        <div className="flex flex-col gap-4">
          {!isOrg && outlet && (
            <PointEditor
              current={currentPoint}
              hideCancel
              name={outlet.name}
              onCancel={() => setPointDraft(currentPoint)}
              onChange={(next) => setPointDraft(next)}
              point={pointDraft}
              radiusMeters={previewRadius}
            />
          )}

          <FieldGroup className="gap-3">
            <Field data-invalid={radiusError ? true : undefined}>
              <div className="flex flex-wrap items-center gap-1.5">
                <FieldLabel htmlFor="location-radius">
                  Radius dari titik lokasi (meter)
                </FieldLabel>
                <Tooltip>
                  <TooltipTrigger
                    aria-label="Info radius absen"
                    className="grid size-5 place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                    type="button"
                  >
                    <Info aria-hidden="true" className="size-3.5" />
                  </TooltipTrigger>
                  <TooltipContent data-backoffice-motion="" side="top">
                    Akurasi GPS ponsel ikut dihitung saat memeriksa radius absen.
                  </TooltipContent>
                </Tooltip>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  aria-describedby={
                    radiusError
                      ? "location-radius-error"
                      : "location-radius-hint"
                  }
                  aria-invalid={radiusError ? true : undefined}
                  className="w-28 text-right tabular-nums"
                  disabled={pending}
                  id="location-radius"
                  inputMode="numeric"
                  max={max}
                  min={min}
                  onChange={(event) => {
                    setRadiusInput(event.target.value)
                    if (radiusError) setRadiusError("")
                  }}
                  step={1}
                  type="number"
                  value={radiusInput}
                />
                <span className="text-caption">m</span>
              </div>
              <Slider
                aria-label="Geser radius absen"
                disabled={pending}
                max={SLIDER_VISUAL_MAX}
                min={min}
                onValueChange={(next) => {
                  const single = Array.isArray(next) ? next[0] : next
                  setRadiusInput(String(single))
                  if (radiusError) setRadiusError("")
                }}
                step={SLIDER_STEP}
                value={[sliderValue]}
              />
              <div className="flex justify-between text-caption tabular-nums">
                <span>{min} m</span>
                <span>{SLIDER_VISUAL_MAX} m</span>
              </div>
              <FieldDescription id="location-radius-hint">
                Batas {min}–{max} meter.
              </FieldDescription>
              {radiusError && (
                <FieldError id="location-radius-error">
                  {radiusError}
                </FieldError>
              )}
              <OutletFieldSource
                fieldLabel="Radius absen"
                hasOverride={hasRadiusOverride}
                isOrg={isOrg}
                onRevert={() => onRevertField("radiusMeters")}
                orgValueText={formatPolicyRuleValue(
                  "radiusMeters",
                  orgRadiusMeters
                )}
                pending={pending}
                readOnly={readOnly}
              />
            </Field>
          </FieldGroup>
        </div>
      ) : !isOrg && outlet ? (
        <RadiusMap outlet={outlet} radiusMeters={radiusMeters} />
      ) : null}
    </SettingsSectionCard>
  )
}
