import { Archive, Building2, Info, Lock, MapPin, Trash2 } from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { DetailSection } from "@/components/backoffice/detail-section"
import { DirtySaveBar } from "@/components/backoffice/dirty-save-bar"
import {
  StatusBadge,
  type StatusTone,
} from "@/components/backoffice/status-badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { type Coordinates, validCoordinates } from "@/lib/geofence"
import type { OutletDeletionPreview } from "./-api"
import { RadiusMap } from "./-map"
import { PointEditor } from "./-point-editor"
import {
  changeStatus,
  changeSummary,
  clampRadius,
  effectiveRules,
  formatDate,
  formatRule,
  formatShortDate,
  LATE_TOLERANCE_OPTIONS,
  orgRules,
  outsideCount,
  overridesOn,
  RADIUS_MAX,
  RADIUS_MIN,
  RADIUS_STEP,
  RULE_LABELS,
  scheduledChange,
  whenLabel,
} from "./-rules"
import type {
  ChangeStatus,
  Outlet,
  Overrides,
  PolicyChange,
  RuleKey,
  Rules,
  Scope,
} from "./-types"

export type DetailActions = {
  onDraftChange: (next: Overrides) => void
  onSchedule: (input: { effectiveFrom: string; reason: string }) => void
  onDiscard: () => void
  /**
   * Omitted by the production page: there is no cancel endpoint, so a scheduled
   * change is shown read-only in Riwayat instead of offering "Batalkan".
   */
  onCancelScheduled?: (change: PolicyChange) => void
  onAddressChange: (value: string) => void
  onSaveAddress: () => void
  onDiscardAddress: () => void
  onArchive: () => void
  onRestore: () => void
  archivePreview?: OutletDeletionPreview | null
  previewLoading?: boolean
  previewError?: boolean
  onRetryArchivePreview?: () => void
  onMoveEmployees?: () => void
  archivePending: boolean
  archived: boolean
}

export function OutletDetail({
  actions,
  addressDraft,
  addressError,
  addressPending,
  changes,
  draft,
  outlet,
  outlets,
  pending,
  readOnly,
  scheduleError,
  scope,
  today,
  tomorrow,
  availableAttendanceModes = ["personal"],
  systemPhotoRequired = false,
}: {
  availableAttendanceModes?: Array<"personal" | "kiosk" | "hybrid">
  systemPhotoRequired?: boolean
  actions: DetailActions
  addressDraft: string
  /** API message for the address save (422), shown under the textarea. */
  addressError?: string
  addressPending?: boolean
  changes: PolicyChange[]
  /** Organization: full rules. Outlet: override set (absent key = inherited). */
  draft: Overrides
  outlet: Outlet | null
  outlets: Outlet[]
  pending: boolean
  readOnly: boolean
  /** API message for the schedule submit (422). */
  scheduleError?: string
  scope: Scope
  today: string
  tomorrow: string
}) {
  const isOrg = scope === "org"
  const org = orgRules(changes, today)
  const base = baseValues(changes, scope, today)
  const values: Rules = isOrg
    ? (draft as Rules)
    : ({ ...org, ...draft } as Rules)
  const dirty = !sameValues(base, draft)
  const scheduled = scheduledChange(changes, scope, today)
  const currentOverrides = isOrg ? {} : overridesOn(changes, scope, today)
  const custom = Object.keys(currentOverrides).length > 0
  const addressDirty = Boolean(outlet && addressDraft !== outlet.address)
  const [editingPoint, setEditingPoint] = useState(false)
  // Leave point edit once the draft is scheduled or discarded (dirty → clean),
  // so a stale "Titik bergeser" note never outlives the save.
  const wasDirty = useRef(dirty)
  useEffect(() => {
    if (wasDirty.current && !dirty) setEditingPoint(false)
    wasDirty.current = dirty
  }, [dirty])

  const currentRules = effectiveRules(changes, scope, today)
  /** In-force point: the API already resolves an outlet's point from policy. */
  const currentPoint =
    coordinatesOf(outlet) ?? (isOrg ? coordinatesOf(currentRules) : null)
  /** Draft point wins; otherwise the outlet keeps its resolved point. */
  const draftPoint =
    coordinatesOf(draft) ?? (isOrg ? null : coordinatesOf(outlet))

  function setRule<K extends RuleKey>(key: K, value: Rules[K]) {
    actions.onDraftChange({ ...draft, [key]: value })
  }
  function setPoint(next: Coordinates) {
    actions.onDraftChange({
      ...draft,
      latitude: next.latitude,
      longitude: next.longitude,
    })
  }
  function cancelPointEdit() {
    setEditingPoint(false)
    // Drop only the point keys so a radius change in the draft survives.
    if (!("latitude" in draft) && !("longitude" in draft)) return
    const next = { ...draft }
    delete next.latitude
    delete next.longitude
    actions.onDraftChange(next)
  }
  function toggleOverride(key: RuleKey) {
    const next = { ...draft }
    if (key in next) delete next[key]
    else next[key] = org[key] as never
    actions.onDraftChange(next)
  }

  const inherited = (key: RuleKey) => !isOrg && !(key in draft)
  const editable = (key: RuleKey) => !readOnly && !inherited(key)

  const inheritingRadius = isOrg
    ? outlets.filter(
        (item) => !("radiusMeters" in overridesOn(changes, item.id, today))
      )
    : []
  /** Recent check-in distances are absent until B1 exposes them. */
  const computable = isOrg
    ? inheritingRadius.some((item) => item.checkInDistances.length > 0)
    : Boolean(outlet && outlet.checkInDistances.length > 0)
  const outside = isOrg
    ? inheritingRadius.reduce(
        (sum, item) => sum + outsideCount(item, values.radiusMeters),
        0
      )
    : outlet
      ? outsideCount(outlet, values.radiusMeters)
      : 0
  const activeRadius = effectiveRules(changes, scope, today).radiusMeters

  const radiusField = (
    <RuleField
      htmlFor={editable("radiusMeters") ? "outlet-radius" : undefined}
      info={<GpsInfo />}
      label={RULE_LABELS.radiusMeters}
      onToggle={
        readOnly || isOrg ? undefined : () => toggleOverride("radiusMeters")
      }
      rule="radiusMeters"
      source={
        isOrg ? undefined : inherited("radiusMeters") ? "inherited" : "custom"
      }
      value={formatRule("radiusMeters", values.radiusMeters)}
    >
      {editable("radiusMeters") && (
        <RadiusControl
          onChange={(value) => setRule("radiusMeters", value)}
          value={values.radiusMeters}
        />
      )}
    </RuleField>
  )

  return (
    <Card className="flex h-full min-h-0 flex-col gap-0 overflow-hidden py-0 nexus:gap-0 motion-reduce:transition-none nexus:motion-reduce:transition-none">
      <header
        className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-5"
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
          <div className="flex min-w-0 items-center gap-2">
            <h2
              className="min-w-0 truncate text-subtitle"
              title={isOrg ? "Aturan organisasi" : (outlet?.name ?? "")}
            >
              {isOrg ? "Aturan organisasi" : outlet?.name}
            </h2>
            {!isOrg && (
              <StatusBadge
                className="shrink-0"
                data-testid="rule-source"
                tone={custom ? "info" : "neutral"}
              >
                {custom ? "Aturan khusus outlet" : "Aturan organisasi"}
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
          <p className="truncate text-caption">
            {isOrg
              ? orgMeta(changes, outlets, today)
              : `${outlet?.employeeCount ?? 0} karyawan`}
          </p>
        </div>
      </header>

      <div
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 transition-opacity duration-120 ease-out starting:opacity-0 motion-reduce:transition-none"
        key={scope}
      >
        {!isOrg && outlet && (
          <DetailSection
            action={
              !readOnly && !editingPoint ? (
                <Button
                  onClick={() => setEditingPoint(true)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <MapPin aria-hidden="true" data-icon="inline-start" />
                  Ubah titik
                </Button>
              ) : undefined
            }
            id="lokasi"
            title="Lokasi"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_232px]">
              <div className="min-w-0">
                {editingPoint ? (
                  <PointEditor
                    current={currentPoint}
                    name={outlet.name}
                    onCancel={cancelPointEdit}
                    onChange={setPoint}
                    point={draftPoint}
                    radiusMeters={values.radiusMeters}
                  />
                ) : (
                  <RadiusMap
                    outlet={{
                      ...outlet,
                      latitude: draftPoint?.latitude ?? outlet.latitude,
                      longitude: draftPoint?.longitude ?? outlet.longitude,
                    }}
                    radiusMeters={values.radiusMeters}
                  />
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                {radiusField}
                {scheduled &&
                  activeRadius !== values.radiusMeters &&
                  !dirty && (
                    <p className="text-caption" data-testid="radius-now">
                      Saat ini {activeRadius} m · {values.radiusMeters} m mulai{" "}
                      {whenLabel(scheduled.effectiveFrom, tomorrow)}
                    </p>
                  )}
              </div>
            </div>
            <div className="flex flex-col gap-1">
              {readOnly ? (
                <p className="text-label">Alamat</p>
              ) : (
                <label className="text-label" htmlFor="outlet-address">
                  Alamat (opsional)
                </label>
              )}
              {readOnly ? (
                <p
                  className="text-body whitespace-pre-line"
                  id="outlet-address"
                >
                  {addressDraft.trim() || "Belum diisi"}
                </p>
              ) : (
                <>
                  <Textarea
                    aria-describedby={
                      addressError ? "outlet-address-error" : undefined
                    }
                    aria-invalid={addressError ? true : undefined}
                    disabled={addressPending}
                    id="outlet-address"
                    maxLength={500}
                    onChange={(event) =>
                      actions.onAddressChange(event.target.value)
                    }
                    rows={3}
                    value={addressDraft}
                  />
                  <p className="text-caption">
                    {addressDraft.length}/500 karakter
                  </p>
                </>
              )}
              {addressError && (
                <p
                  className="text-caption text-destructive"
                  id="outlet-address-error"
                  role="alert"
                >
                  {addressError}
                </p>
              )}
              {addressDirty && !readOnly && (
                <div className="flex justify-end gap-2">
                  <Button
                    disabled={addressPending}
                    onClick={actions.onDiscardAddress}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Buang
                  </Button>
                  <Button
                    disabled={addressPending}
                    onClick={actions.onSaveAddress}
                    size="sm"
                    type="button"
                  >
                    {addressPending ? "Menyimpan…" : "Simpan alamat"}
                  </Button>
                </div>
              )}
            </div>
            {computable ? (
              <Consequence outside={outside} radius={values.radiusMeters} />
            ) : (
              <p className="text-caption" data-testid="radius-consequence">
                Jumlah karyawan di luar radius baru belum dapat dihitung.
              </p>
            )}
          </DetailSection>
        )}

        <DetailSection id="aturan" title="Aturan presensi">
          <div className="flex flex-col divide-y divide-border rounded-[8px] border border-border">
            {isOrg && (
              <div className="flex flex-col gap-2 px-4 py-3">
                {radiusField}
                {computable && (
                  <Consequence
                    outlets={inheritingRadius.length}
                    outside={outside}
                    radius={values.radiusMeters}
                  />
                )}
              </div>
            )}
            <RuleRow>
              <RuleField
                htmlFor={
                  editable("attendanceMode")
                    ? "outlet-attendance-mode"
                    : undefined
                }
                label="Cara absen"
                onToggle={
                  !readOnly && !isOrg
                    ? () => toggleOverride("attendanceMode")
                    : undefined
                }
                rule="attendanceMode"
                source={
                  isOrg
                    ? undefined
                    : inherited("attendanceMode")
                      ? "inherited"
                      : "custom"
                }
                value={formatRule("attendanceMode", values.attendanceMode)}
              >
                {editable("attendanceMode") && (
                  <NativeSelect
                    aria-label="Cara absen"
                    id="outlet-attendance-mode"
                    onChange={(event) =>
                      setRule(
                        "attendanceMode",
                        event.target.value as Rules["attendanceMode"]
                      )
                    }
                    value={values.attendanceMode}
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
                )}
              </RuleField>
            </RuleRow>
            <RuleRow>
              <RuleField
                htmlFor={
                  !readOnly &&
                  (editable("photoRequired") || systemPhotoRequired)
                    ? "outlet-photo-required"
                    : undefined
                }
                label="Foto saat absen"
                onToggle={
                  !readOnly && !isOrg && !systemPhotoRequired
                    ? () => toggleOverride("photoRequired")
                    : undefined
                }
                rule="photoRequired"
                source={
                  isOrg
                    ? undefined
                    : inherited("photoRequired")
                      ? "inherited"
                      : "custom"
                }
                value={
                  systemPhotoRequired
                    ? "Wajib · Diwajibkan sistem"
                    : formatRule("photoRequired", values.photoRequired)
                }
              >
                {!readOnly &&
                  (editable("photoRequired") || systemPhotoRequired) && (
                    <span className="flex items-center gap-2">
                      <Switch
                        checked={systemPhotoRequired || values.photoRequired}
                        disabled={systemPhotoRequired}
                        id="outlet-photo-required"
                        onCheckedChange={(checked) =>
                          setRule("photoRequired", checked)
                        }
                        size="sm"
                      />
                      {systemPhotoRequired && (
                        <span className="text-caption">Diwajibkan sistem</span>
                      )}
                    </span>
                  )}
              </RuleField>
            </RuleRow>
            <RuleRow>
              <RuleField
                htmlFor={
                  editable("forgotCheckoutHours")
                    ? "outlet-auto-checkout"
                    : undefined
                }
                label="Absen keluar otomatis"
                onToggle={
                  !readOnly && !isOrg
                    ? () => toggleOverride("forgotCheckoutHours")
                    : undefined
                }
                rule="forgotCheckoutHours"
                source={
                  isOrg
                    ? undefined
                    : inherited("forgotCheckoutHours")
                      ? "inherited"
                      : "custom"
                }
                value={formatRule(
                  "forgotCheckoutHours",
                  values.forgotCheckoutHours
                )}
              >
                {editable("forgotCheckoutHours") && (
                  <NativeSelect
                    aria-label="Absen keluar otomatis"
                    id="outlet-auto-checkout"
                    onChange={(event) =>
                      setRule(
                        "forgotCheckoutHours",
                        event.target.value === "off"
                          ? null
                          : Number(event.target.value)
                      )
                    }
                    value={
                      values.forgotCheckoutHours === null
                        ? "off"
                        : String(values.forgotCheckoutHours)
                    }
                  >
                    {[8, 10, 12, 14, 16].map((hours) => (
                      <NativeSelectOption key={hours} value={String(hours)}>
                        {hours} jam
                      </NativeSelectOption>
                    ))}
                    <NativeSelectOption value="off">Mati</NativeSelectOption>
                  </NativeSelect>
                )}
              </RuleField>
            </RuleRow>
            {ORGANIZATION_USES_SCHEDULES && (
              <RuleRow>
                <RuleField
                  htmlFor={
                    editable("lateToleranceMinutes")
                      ? "outlet-late-tolerance"
                      : undefined
                  }
                  label={RULE_LABELS.lateToleranceMinutes}
                  onToggle={
                    readOnly || isOrg
                      ? undefined
                      : () => toggleOverride("lateToleranceMinutes")
                  }
                  rule="lateToleranceMinutes"
                  source={
                    isOrg
                      ? undefined
                      : inherited("lateToleranceMinutes")
                        ? "inherited"
                        : "custom"
                  }
                  value={formatRule(
                    "lateToleranceMinutes",
                    values.lateToleranceMinutes
                  )}
                >
                  {editable("lateToleranceMinutes") && (
                    <NativeSelect
                      aria-label={RULE_LABELS.lateToleranceMinutes}
                      className="w-32"
                      id="outlet-late-tolerance"
                      onChange={(event) =>
                        setRule(
                          "lateToleranceMinutes",
                          Number(event.target.value)
                        )
                      }
                      value={values.lateToleranceMinutes}
                    >
                      {LATE_TOLERANCE_OPTIONS.map((minutes) => (
                        <NativeSelectOption key={minutes} value={minutes}>
                          {formatRule("lateToleranceMinutes", minutes)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </RuleField>
              </RuleRow>
            )}
          </div>
        </DetailSection>

        <History
          actions={actions}
          changes={changes}
          readOnly={readOnly}
          scope={scope}
          today={today}
        />
      </div>

      {actions.archived ? (
        <div className="border-t border-border p-4">
          <Button
            className="w-full md:w-auto"
            disabled={actions.archivePending}
            onClick={actions.onRestore}
            type="button"
            variant="outline"
          >
            <Archive aria-hidden="true" data-icon="inline-start" />
            Pulihkan outlet
          </Button>
        </div>
      ) : !readOnly && !isOrg ? (
        <div className="border-t border-border p-4">
          {actions.previewError ? (
            <Button
              onClick={() => actions.onRetryArchivePreview?.()}
              type="button"
              variant="link"
            >
              Coba lagi
            </Button>
          ) : actions.archivePreview?.can_proceed === false ? (
            <section
              className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4"
              aria-labelledby="archive-blocked-title"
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
              {actions.archivePreview.active_employees.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-body">
                    {actions.archivePreview.active_employees.length} karyawan
                    masih ditempatkan di outlet ini:
                  </p>
                  <p
                    className="text-body"
                    data-testid="blocked-employee-summary"
                  >
                    {actions.archivePreview.active_employees
                      .slice(0, 3)
                      .map((employee) => employee.name)
                      .join(", ")}
                    {actions.archivePreview.active_employees.length > 3
                      ? `, dan ${actions.archivePreview.active_employees.length - 3} lainnya`
                      : ""}
                    .
                  </p>
                </div>
              )}
              {actions.archivePreview.active_sessions > 0 && (
                <p className="text-body">
                  Ada karyawan yang sedang bekerja di outlet ini. Tunggu sampai
                  absen keluar.
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                {actions.archivePreview.active_employees.length > 0 && (
                  <Button
                    className="min-h-11"
                    onClick={actions.onMoveEmployees}
                    type="button"
                    variant="outline"
                  >
                    Pindahkan semua karyawan…
                  </Button>
                )}
                {actions.archivePreview.active_employees.length > 0 && (
                  <a
                    className="inline-flex min-h-11 items-center rounded-md px-3 text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                    href={`/karyawan?outlet=${actions.archivePreview.outlet.id}`}
                  >
                    Lihat karyawan →
                  </a>
                )}
              </div>
            </section>
          ) : (
            <Button
              className="w-full text-destructive md:w-auto"
              disabled={actions.previewLoading || actions.archivePending}
              onClick={actions.onArchive}
              type="button"
              variant="outline"
            >
              {actions.previewLoading ? (
                "Memeriksa riwayat…"
              ) : actions.archivePreview?.mode === "delete" ? (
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

      {dirty && !readOnly && (
        <SaveBar
          apiError={scheduleError}
          // Distinct from the body's `key={scope}`: sibling keys must not collide,
          // or React leaves the previous scope's body orphaned in the DOM.
          key={`save-${scope}`}
          onDiscard={actions.onDiscard}
          onSchedule={actions.onSchedule}
          pending={pending}
          scheduled={scheduled}
          tomorrow={tomorrow}
        />
      )}
    </Card>
  )
}

/** Cepat Kopi has no work schedules; lateness is an unused feature. */
const ORGANIZATION_USES_SCHEDULES = false

function orgMeta(changes: PolicyChange[], outlets: Outlet[], today: string) {
  const custom = outlets.filter(
    (item) => Object.keys(overridesOn(changes, item.id, today)).length > 0
  ).length
  return custom > 0
    ? `Berlaku di semua outlet · ${custom} outlet punya aturan khusus`
    : "Berlaku di semua outlet"
}

/** Values a draft starts from: the latest live change, scheduled or active. */
export function baseValues(
  changes: PolicyChange[],
  scope: Scope,
  today: string
): Overrides {
  const scheduled = scheduledChange(changes, scope, today)
  if (scheduled) return { ...scheduled.values }
  return scope === "org"
    ? { ...orgRules(changes, today) }
    : overridesOn(changes, scope, today)
}

function sameValues(a: Overrides, b: Overrides) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<
    keyof Overrides
  >
  for (const key of keys) if (a[key] !== b[key]) return false
  return true
}

/** The geofence point of a rule set, or null when it has no usable coordinate. */
export function coordinatesOf(
  rules: Overrides | Rules | null
): Coordinates | null {
  if (
    typeof rules?.latitude !== "number" ||
    typeof rules?.longitude !== "number" ||
    !validCoordinates({ latitude: rules.latitude, longitude: rules.longitude })
  )
    return null
  return { latitude: rules.latitude, longitude: rules.longitude }
}

function GpsInfo() {
  return (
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
  )
}

function RadiusControl({
  onChange,
  value,
}: {
  onChange: (value: number) => void
  value: number
}) {
  const [text, setText] = useState(String(value))
  const [hint, setHint] = useState("")
  useEffect(() => setText(String(value)), [value])

  function commit(raw: string) {
    const clamped = clampRadius(Number(raw))
    setHint(
      Number(raw) < RADIUS_MIN
        ? `Minimal ${RADIUS_MIN} m.`
        : Number(raw) > RADIUS_MAX
          ? `Maksimal ${RADIUS_MAX} m.`
          : ""
    )
    setText(String(clamped))
    onChange(clamped)
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-1.5">
        <Input
          className="h-8 w-20 text-right text-[12px] tabular-nums"
          id="outlet-radius"
          inputMode="numeric"
          max={RADIUS_MAX}
          min={RADIUS_MIN}
          onBlur={(event) => commit(event.target.value)}
          onChange={(event) => {
            setText(event.target.value)
            const next = Number(event.target.value)
            if (next >= RADIUS_MIN && next <= RADIUS_MAX) {
              setHint("")
              onChange(next)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit(event.currentTarget.value)
          }}
          step={RADIUS_STEP}
          type="number"
          value={text}
        />
        <span className="text-caption">m</span>
      </span>
      <Slider
        aria-label="Geser radius absen"
        max={RADIUS_MAX}
        min={RADIUS_MIN}
        onValueChange={(next) => {
          const single = Array.isArray(next) ? next[0] : next
          setHint("")
          onChange(single)
        }}
        step={RADIUS_STEP}
        value={[value]}
      />
      <span className="flex justify-between text-caption tabular-nums">
        <span>{RADIUS_MIN} m</span>
        <span>{RADIUS_MAX} m</span>
      </span>
      {hint && (
        <p className="text-caption text-warning-strong" role="status">
          {hint}
        </p>
      )}
    </div>
  )
}

/** "3 karyawan di luar 40 m · 30 hari terakhir": number first, one line. */
export function consequenceText(
  outside: number,
  radius: number,
  outlets?: number
) {
  return [
    `${outside} karyawan di luar ${radius} m`,
    outlets === undefined ? null : `${outlets} outlet`,
    "30 hari terakhir",
  ]
    .filter(Boolean)
    .join(" · ")
}

function Consequence({
  outlets,
  outside,
  radius,
}: {
  outlets?: number
  outside: number
  radius: number
}) {
  return (
    <p
      aria-live="polite"
      className={`truncate rounded-[8px] px-3 py-2 text-[12px] leading-4 tabular-nums ${outside > 0 ? "bg-warning-soft text-warning-strong" : "bg-muted text-muted-foreground"}`}
      data-testid="radius-consequence"
      data-tone={outside > 0 ? "warning" : "neutral"}
    >
      {consequenceText(outside, radius, outlets)}
    </p>
  )
}

function RuleField({
  children,
  htmlFor,
  info,
  label,
  onToggle,
  rule,
  source,
  value,
}: {
  children?: ReactNode
  htmlFor?: string
  info?: ReactNode
  label: string
  onToggle?: () => void
  rule: RuleKey
  source?: "inherited" | "custom"
  value: string
}) {
  const LabelTag = htmlFor ? "label" : "span"
  return (
    <div className="flex flex-col gap-1" data-rule={rule}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1">
          <LabelTag className="text-label whitespace-nowrap" htmlFor={htmlFor}>
            {label}
          </LabelTag>
          {info}
        </span>
        {onToggle && (
          <Button
            aria-label={`${source === "inherited" ? "Atur khusus" : "Ikuti organisasi"} untuk ${label}`}
            aria-pressed={source === "custom"}
            className="shrink-0"
            onClick={onToggle}
            size="xs"
            type="button"
            variant="outline"
          >
            {source === "inherited" ? "Atur khusus" : "Ikuti organisasi"}
          </Button>
        )}
      </div>
      {children || (
        <span
          className="text-body font-medium text-foreground"
          data-testid={`value-${rule}`}
        >
          {value}
        </span>
      )}
      {source && (
        <span className="text-caption" data-testid={`inherit-${rule}`}>
          {source === "inherited"
            ? "Mengikuti organisasi"
            : "Khusus outlet ini"}
        </span>
      )}
    </div>
  )
}

function RuleRow({ children }: { children: ReactNode }) {
  return <div className="px-4 py-3">{children}</div>
}

const STATUS_LABEL: Record<ChangeStatus, string> = {
  scheduled: "Terjadwal",
  active: "Berlaku",
  previous: "Sebelumnya",
  cancelled: "Dibatalkan",
}
const STATUS_TONE: Record<ChangeStatus, StatusTone> = {
  scheduled: "warning",
  active: "success",
  previous: "neutral",
  cancelled: "muted",
}

function History({
  actions,
  changes,
  readOnly,
  scope,
  today,
}: {
  actions: DetailActions
  changes: PolicyChange[]
  readOnly: boolean
  scope: Scope
  today: string
}) {
  const items = changes
    .filter((change) => change.scope === scope)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  return (
    <DetailSection
      collapsible
      contentId="outlet-history"
      id="riwayat"
      title={`Riwayat perubahan · ${items.length}`}
    >
      <HistoryList
        actions={actions}
        changes={changes}
        items={items}
        readOnly={readOnly}
        scope={scope}
        today={today}
      />
    </DetailSection>
  )
}

/** Rendered only while Riwayat is open: building rows resolves past rules. */
function HistoryList({
  actions,
  changes,
  items,
  readOnly,
  scope,
  today,
}: {
  actions: DetailActions
  changes: PolicyChange[]
  items: PolicyChange[]
  readOnly: boolean
  scope: Scope
  today: string
}) {
  return (
    <ol className="flex flex-col divide-y divide-border rounded-[8px] border border-border">
      {items.length === 0 && (
        <li className="px-4 py-3 text-caption">
          {scope === "org"
            ? "Belum ada perubahan aturan organisasi."
            : "Belum ada perubahan. Outlet ini mengikuti aturan organisasi."}
        </li>
      )}
      {items.map((change) => {
        const status = changeStatus(change, changes, today)
        const previous = effectiveRules(
          changes.filter((item) => item.id !== change.id),
          scope,
          change.effectiveFrom
        )
        return (
          <li
            className="flex items-start gap-3 px-4 py-3"
            data-change-status={status}
            key={change.id}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <StatusBadge tone={STATUS_TONE[status]}>
                  {STATUS_LABEL[status]}
                </StatusBadge>
                <span className="text-label">
                  berlaku {formatDate(change.effectiveFrom)}
                </span>
              </span>
              <span className="text-[12px] leading-4">
                {changeSummary(
                  change.values,
                  previous,
                  ORGANIZATION_USES_SCHEDULES
                )}
              </span>
              <span className="truncate text-caption">
                {change.actor}
                {change.reason ? ` · ${change.reason}` : ""}
              </span>
            </div>
            {status === "scheduled" &&
              !readOnly &&
              (actions.onCancelScheduled ? (
                <Button
                  onClick={() => actions.onCancelScheduled?.(change)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Batalkan perubahan
                </Button>
              ) : (
                <span className="shrink-0 text-caption">
                  Tidak dapat dibatalkan
                </span>
              ))}
          </li>
        )
      })}
    </ol>
  )
}

function SaveBar({
  apiError,
  onDiscard,
  onSchedule,
  pending,
  scheduled,
  tomorrow,
}: {
  apiError?: string
  onDiscard: () => void
  onSchedule: (input: { effectiveFrom: string; reason: string }) => void
  pending: boolean
  scheduled: PolicyChange | undefined
  tomorrow: string
}) {
  const [when, setWhen] = useState<"tomorrow" | "date">("tomorrow")
  const [date, setDate] = useState(tomorrow)
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const effectiveFrom = when === "tomorrow" ? tomorrow : date

  function submit() {
    if (!reason.trim()) {
      setError("Isi alasan perubahan.")
      return
    }
    if (effectiveFrom < tomorrow) {
      setError("Pilih tanggal mulai besok atau setelahnya.")
      return
    }
    setError("")
    onSchedule({ effectiveFrom, reason: reason.trim() })
  }

  return (
    <DirtySaveBar
      error={error || apiError || undefined}
      message={
        scheduled && scheduled.effectiveFrom === effectiveFrom
          ? `Menggantikan perubahan terjadwal ${whenLabel(effectiveFrom, tomorrow)}.`
          : `Aturan saat ini tetap berlaku sampai ${formatDate(effectiveFrom)}.`
      }
      onDiscard={onDiscard}
      onPrimary={submit}
      pending={pending}
      primaryLabel="Jadwalkan perubahan"
    >
      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-caption" htmlFor="outlet-effective">
            Berlaku mulai
          </label>
          <NativeSelect
            className="w-36"
            id="outlet-effective"
            onChange={(event) =>
              setWhen(event.target.value as "tomorrow" | "date")
            }
            value={when}
          >
            <NativeSelectOption value="tomorrow">
              Besok, {formatShortDate(tomorrow)}
            </NativeSelectOption>
            <NativeSelectOption value="date">Pilih tanggal</NativeSelectOption>
          </NativeSelect>
        </div>
        {when === "date" ? (
          <div className="flex flex-col gap-1">
            <label className="text-caption" htmlFor="outlet-effective-date">
              Tanggal
            </label>
            <Input
              className="h-8 w-36 text-[12px]"
              id="outlet-effective-date"
              min={tomorrow}
              onChange={(event) => setDate(event.target.value)}
              type="date"
              value={date}
            />
          </div>
        ) : (
          <span />
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <label className="text-caption" htmlFor="outlet-reason">
            Alasan
          </label>
          <Input
            aria-invalid={error === "Isi alasan perubahan." || undefined}
            className="h-8 text-[12px]"
            id="outlet-reason"
            onChange={(event) => {
              setReason(event.target.value)
              if (error) setError("")
            }}
            placeholder="Contoh: sinyal GPS di dalam mal lemah"
            value={reason}
          />
        </div>
      </div>
    </DirtySaveBar>
  )
}
