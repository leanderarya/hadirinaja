import { Building2, ChevronDown, Info, MapPin } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  changeStatus,
  changeSummary,
  clampRadius,
  effectiveRules,
  FORGOT_CHECKOUT_OPTIONS,
  formatDate,
  formatRule,
  formatShortDate,
  LATE_TOLERANCE_OPTIONS,
  ORGANIZATION,
  orgRules,
  outsideCount,
  overridesOn,
  RADIUS_MAX,
  RADIUS_MIN,
  RADIUS_STEP,
  RULE_LABELS,
  scheduledChange,
  TOMORROW,
  whenLabel,
} from "./-fixture"
import { RadiusMap } from "./-map"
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
  onCancelScheduled: (change: PolicyChange) => void
}

export function OutletDetail({
  actions,
  changes,
  draft,
  outlet,
  outlets,
  pending,
  readOnly,
  scope,
}: {
  actions: DetailActions
  changes: PolicyChange[]
  /** Organization: full rules. Outlet: override set (absent key = inherited). */
  draft: Overrides
  outlet: Outlet | null
  outlets: Outlet[]
  pending: boolean
  readOnly: boolean
  scope: Scope
}) {
  const isOrg = scope === "org"
  const org = orgRules(changes)
  const base = baseValues(changes, scope)
  const values: Rules = isOrg
    ? (draft as Rules)
    : ({ ...org, ...draft } as Rules)
  const dirty = !sameValues(base, draft)
  const scheduled = scheduledChange(changes, scope)
  const currentOverrides = isOrg ? {} : overridesOn(changes, scope)
  const custom = Object.keys(currentOverrides).length > 0

  function setRule<K extends RuleKey>(key: K, value: Rules[K]) {
    actions.onDraftChange({ ...draft, [key]: value })
  }
  function toggleOverride(key: RuleKey) {
    const next = { ...draft }
    if (key in next) delete next[key]
    else next[key] = org[key] as never
    actions.onDraftChange(next)
  }

  const inherited = (key: RuleKey) => !isOrg && !(key in draft)
  const editable = (key: RuleKey) => !readOnly && !inherited(key)
  /** Shared anatomy props: value text, inheritance caption, toggle button. */
  const field = (key: RuleKey) => ({
    rule: key,
    value: formatRule(key, values[key]),
    source: isOrg
      ? undefined
      : inherited(key)
        ? ("inherited" as const)
        : ("custom" as const),
    onToggle: readOnly || isOrg ? undefined : () => toggleOverride(key),
  })

  const inheritingRadius = isOrg
    ? outlets.filter(
        (item) => !("radiusMeters" in overridesOn(changes, item.id))
      )
    : []
  const outside = isOrg
    ? inheritingRadius.reduce(
        (sum, item) => sum + outsideCount(item, values.radiusMeters),
        0
      )
    : outlet
      ? outsideCount(outlet, values.radiusMeters)
      : 0
  const activeRadius = effectiveRules(changes, scope).radiusMeters

  const radiusField = (
    <RuleField
      {...field("radiusMeters")}
      htmlFor={editable("radiusMeters") ? "outlet-radius" : undefined}
      info={<GpsInfo />}
      label={RULE_LABELS.radiusMeters}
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
              title={isOrg ? "Aturan organisasi" : outlet?.name}
            >
              {isOrg ? "Aturan organisasi" : outlet?.name}
            </h2>
            {!isOrg && (
              <Badge
                className="shrink-0"
                data-testid="rule-source"
                variant={custom ? "info" : "neutral"}
              >
                {custom ? "Aturan khusus outlet" : "Aturan organisasi"}
              </Badge>
            )}
            {scheduled && (
              <Badge
                className="shrink-0"
                data-testid="scheduled-badge"
                variant="warning"
              >
                Perubahan terjadwal {whenLabel(scheduled.effectiveFrom)}
              </Badge>
            )}
          </div>
          <p className="truncate text-caption">
            {isOrg
              ? orgMeta(changes, outlets)
              : `${outlet?.address} · ${outlet?.employeeCount} karyawan`}
          </p>
        </div>
      </header>

      <div
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 transition-opacity duration-120 ease-out starting:opacity-0 motion-reduce:transition-none"
        key={scope}
      >
        {!isOrg && outlet && (
          <DetailSection id="lokasi" title="Lokasi">
            <div className="grid grid-cols-[minmax(0,1fr)_232px] gap-4">
              <div className="min-w-0">
                <RadiusMap outlet={outlet} radiusMeters={values.radiusMeters} />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                {radiusField}
                {scheduled &&
                  activeRadius !== values.radiusMeters &&
                  !dirty && (
                    <p className="text-caption" data-testid="radius-now">
                      Saat ini {activeRadius} m · {values.radiusMeters} m mulai{" "}
                      {whenLabel(scheduled.effectiveFrom)}
                    </p>
                  )}
              </div>
            </div>
            <Consequence outside={outside} radius={values.radiusMeters} />
          </DetailSection>
        )}

        <DetailSection id="aturan" title="Aturan presensi">
          <div className="flex flex-col divide-y divide-border rounded-[8px] border border-border">
            {isOrg && (
              <div className="flex flex-col gap-2 px-4 py-3">
                {radiusField}
                {inheritingRadius.length > 0 && (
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
                {...field("photoRequired")}
                label={RULE_LABELS.photoRequired}
              >
                {editable("photoRequired") && (
                  <label className="flex items-center gap-2 text-label">
                    <Switch
                      aria-label={RULE_LABELS.photoRequired}
                      checked={values.photoRequired}
                      onCheckedChange={(checked) =>
                        setRule("photoRequired", checked)
                      }
                    />
                    {formatRule("photoRequired", values.photoRequired)}
                  </label>
                )}
              </RuleField>
            </RuleRow>
            <RuleRow>
              <RuleField
                {...field("forgotCheckoutHours")}
                label={RULE_LABELS.forgotCheckoutHours}
              >
                {editable("forgotCheckoutHours") && (
                  <NativeSelect
                    aria-label={RULE_LABELS.forgotCheckoutHours}
                    className="w-32"
                    onChange={(event) =>
                      setRule("forgotCheckoutHours", Number(event.target.value))
                    }
                    value={values.forgotCheckoutHours}
                  >
                    {FORGOT_CHECKOUT_OPTIONS.map((hours) => (
                      <NativeSelectOption key={hours} value={hours}>
                        {hours} jam
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </RuleField>
            </RuleRow>
            {ORGANIZATION.usesSchedules && (
              <RuleRow>
                <RuleField
                  {...field("lateToleranceMinutes")}
                  label={RULE_LABELS.lateToleranceMinutes}
                >
                  {editable("lateToleranceMinutes") && (
                    <NativeSelect
                      aria-label={RULE_LABELS.lateToleranceMinutes}
                      className="w-32"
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
        />
      </div>

      {dirty && !readOnly && (
        <SaveBar
          key={scope}
          onDiscard={actions.onDiscard}
          onSchedule={actions.onSchedule}
          pending={pending}
          scheduled={scheduled}
        />
      )}
    </Card>
  )
}

function orgMeta(changes: PolicyChange[], outlets: Outlet[]) {
  const custom = outlets.filter(
    (item) => Object.keys(overridesOn(changes, item.id)).length > 0
  ).length
  return custom > 0
    ? `Berlaku di semua outlet · ${custom} outlet punya aturan khusus`
    : "Berlaku di semua outlet"
}

/** Values a draft starts from: the latest live change, scheduled or active. */
export function baseValues(changes: PolicyChange[], scope: Scope): Overrides {
  const scheduled = scheduledChange(changes, scope)
  if (scheduled) return { ...scheduled.values }
  return scope === "org"
    ? { ...orgRules(changes) }
    : overridesOn(changes, scope)
}

function sameValues(a: Overrides, b: Overrides) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<RuleKey>
  for (const key of keys) if (a[key] !== b[key]) return false
  return true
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
      <TooltipContent data-outlet-motion="" side="top">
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

/**
 * One anatomy for every rule: label (+ info) and the toggle on the first line,
 * then the value as text, or its control once the rule is set for this outlet,
 * then the inheritance caption.
 */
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
const STATUS_VARIANT: Record<
  ChangeStatus,
  "warning" | "success" | "neutral" | "outline"
> = {
  scheduled: "warning",
  active: "success",
  previous: "neutral",
  cancelled: "outline",
}

function History({
  actions,
  changes,
  readOnly,
  scope,
}: {
  actions: DetailActions
  changes: PolicyChange[]
  readOnly: boolean
  scope: Scope
}) {
  const [open, setOpen] = useState(false)
  const items = changes
    .filter((change) => change.scope === scope)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  return (
    <section
      aria-labelledby="detail-riwayat"
      className="flex flex-col gap-2"
      data-detail-section="riwayat"
    >
      <h3 className="text-overline" id="detail-riwayat">
        <button
          aria-controls="outlet-history"
          aria-expanded={open}
          className="inline-flex items-center gap-1 rounded-sm uppercase focus-visible:outline-2 focus-visible:outline-primary"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          Riwayat perubahan · {items.length}
          <ChevronDown
            aria-hidden="true"
            className={`size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      {open && (
        <ol
          className="flex flex-col divide-y divide-border rounded-[8px] border border-border"
          id="outlet-history"
        >
          {items.length === 0 && (
            <li className="px-4 py-3 text-caption">
              Belum ada perubahan. Outlet ini mengikuti aturan organisasi.
            </li>
          )}
          {items.map((change) => {
            const status = changeStatus(change, changes)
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
                    <Badge variant={STATUS_VARIANT[status]}>
                      {STATUS_LABEL[status]}
                    </Badge>
                    <span className="text-label">
                      berlaku {formatDate(change.effectiveFrom)}
                    </span>
                  </span>
                  <span className="text-[12px] leading-4">
                    {changeSummary(change.values, previous)}
                  </span>
                  <span className="truncate text-caption">
                    {change.actor} · {change.reason}
                  </span>
                </div>
                {status === "scheduled" && !readOnly && (
                  <Button
                    onClick={() => actions.onCancelScheduled(change)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Batalkan perubahan
                  </Button>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

function SaveBar({
  onDiscard,
  onSchedule,
  pending,
  scheduled,
}: {
  onDiscard: () => void
  onSchedule: (input: { effectiveFrom: string; reason: string }) => void
  pending: boolean
  scheduled: PolicyChange | undefined
}) {
  const [when, setWhen] = useState<"tomorrow" | "date">("tomorrow")
  const [date, setDate] = useState(TOMORROW)
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const effectiveFrom = when === "tomorrow" ? TOMORROW : date

  function submit() {
    if (!reason.trim()) {
      setError("Isi alasan perubahan.")
      return
    }
    if (effectiveFrom < TOMORROW) {
      setError("Pilih tanggal mulai besok atau setelahnya.")
      return
    }
    setError("")
    onSchedule({ effectiveFrom, reason: reason.trim() })
  }

  return (
    <div
      aria-label="Perubahan belum disimpan"
      className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-5 py-3 transition-[opacity,translate] duration-160 ease-out starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none"
      role="region"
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
              Besok, {formatShortDate(TOMORROW)}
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
              min={TOMORROW}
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
      <div className="flex items-center gap-2">
        <p
          className={`flex-1 text-caption ${error ? "text-destructive" : ""}`}
          role={error ? "alert" : undefined}
        >
          {error ||
            (scheduled && scheduled.effectiveFrom === effectiveFrom
              ? `Menggantikan perubahan terjadwal ${whenLabel(effectiveFrom)}.`
              : `Aturan saat ini tetap berlaku sampai ${formatDate(effectiveFrom)}.`)}
        </p>
        <Button onClick={onDiscard} size="sm" type="button" variant="ghost">
          Buang
        </Button>
        <Button disabled={pending} onClick={submit} size="sm" type="button">
          {pending && <Spinner data-icon="inline-start" />}
          Jadwalkan perubahan
        </Button>
      </div>
    </div>
  )
}

function DetailSection({
  children,
  id,
  title,
}: {
  children: ReactNode
  id: string
  title: string
}) {
  return (
    <section
      aria-labelledby={`detail-${id}`}
      className="flex flex-col gap-2"
      data-detail-section={id}
    >
      <h3 className="text-overline" id={`detail-${id}`}>
        {title}
      </h3>
      {children}
    </section>
  )
}
