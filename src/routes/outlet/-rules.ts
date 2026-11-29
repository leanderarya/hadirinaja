/**
 * Pure rule helpers shared by the Outlet DEV preview and the production page.
 * No fixture data lives here: every function takes the change history in.
 */
import type {
  ChangeStatus,
  Outlet,
  Overrides,
  PolicyChange,
  RuleKey,
  Rules,
  Scope,
} from "./-types"

export const RADIUS_MIN = 25
export const RADIUS_MAX = 500
export const RADIUS_STEP = 5

export const LATE_TOLERANCE_OPTIONS = [0, 5, 10, 15, 30]

export const RULE_KEYS: RuleKey[] = [
  "radiusMeters",
  "photoRequired",
  "forgotCheckoutHours",
  "lateToleranceMinutes",
]

export const RULE_LABELS: Record<RuleKey, string> = {
  radiusMeters: "Radius absen",
  photoRequired: "Foto wajib",
  forgotCheckoutHours: "Batas lupa absen keluar",
  lateToleranceMinutes: "Toleransi terlambat",
}

/**
 * The backend default policy (`SchedulingDefaults::attendancePolicy`), used when
 * the tenant has no organization policy version yet. `forgotCheckoutHours` has
 * no API field: the checkout limit is read-only text, so 16 is the copy value.
 */
export const ORGANIZATION_DEFAULTS: Rules = {
  radiusMeters: 100,
  photoRequired: true,
  forgotCheckoutHours: 16,
  lateToleranceMinutes: 5,
}

export function clampRadius(value: number) {
  if (!Number.isFinite(value)) return RADIUS_MIN
  const stepped = Math.round(value / RADIUS_STEP) * RADIUS_STEP
  return Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, stepped))
}

function liveChanges(changes: PolicyChange[], scope: Scope) {
  return changes
    .filter((change) => change.scope === scope && !change.cancelled)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
}

/** The change in force on `date` for one scope (latest effectiveFrom ≤ date). */
export function changeOn(changes: PolicyChange[], scope: Scope, date: string) {
  return liveChanges(changes, scope)
    .filter((change) => change.effectiveFrom <= date)
    .at(-1)
}

/** The next not-yet-effective change, if any. */
export function scheduledChange(
  changes: PolicyChange[],
  scope: Scope,
  today: string
) {
  return liveChanges(changes, scope).find(
    (change) => change.effectiveFrom > today
  )
}

/** Organization rules on `date`, falling back to the backend defaults. */
export function orgRules(changes: PolicyChange[], date: string): Rules {
  return {
    ...ORGANIZATION_DEFAULTS,
    ...(changeOn(changes, "org", date)?.values as Rules | undefined),
  }
}

export function overridesOn(
  changes: PolicyChange[],
  outletId: string,
  date: string
): Overrides {
  return { ...(changeOn(changes, outletId, date)?.values ?? {}) }
}

export function effectiveRules(
  changes: PolicyChange[],
  scope: Scope,
  date: string
): Rules {
  const base = orgRules(changes, date)
  return scope === "org"
    ? base
    : { ...base, ...overridesOn(changes, scope, date) }
}

export function changeStatus(
  change: PolicyChange,
  changes: PolicyChange[],
  today: string
): ChangeStatus {
  if (change.cancelled) return "cancelled"
  if (change.effectiveFrom > today) return "scheduled"
  return changeOn(changes, change.scope, today)?.id === change.id
    ? "active"
    : "previous"
}

export function outsideCount(outlet: Outlet, radiusMeters: number) {
  return outlet.checkInDistances.filter((distance) => distance > radiusMeters)
    .length
}

export function formatRule(key: RuleKey, value: Rules[RuleKey]) {
  if (key === "radiusMeters") return `${value} m`
  if (key === "photoRequired") return value ? "Wajib" : "Tidak wajib"
  if (key === "forgotCheckoutHours") return `${value} jam`
  return value === 0 ? "Tanpa toleransi" : `${value} menit`
}

/** "Radius 50 m · Foto wajib" summary used in list rows. */
export function ruleSummary(rules: Rules) {
  return `Radius ${rules.radiusMeters} m · ${rules.photoRequired ? "Foto wajib" : "Tanpa foto"}`
}

/** Rule keys shown for this tenant; lateness needs schedules. */
export function visibleRuleKeys(usesSchedules: boolean): RuleKey[] {
  return RULE_KEYS.filter(
    (key) => key !== "lateToleranceMinutes" || usesSchedules
  )
}

/** Human summary of what a change sets compared with the previous values. */
export function changeSummary(
  values: Overrides,
  previous: Rules,
  usesSchedules: boolean
) {
  const parts = visibleRuleKeys(usesSchedules)
    .filter((key) => key in values && values[key] !== previous[key])
    .map(
      (key) =>
        `${RULE_LABELS[key]} ${formatRule(key, previous[key])} → ${formatRule(key, values[key] as Rules[RuleKey])}`
    )
  return parts.length > 0 ? parts.join(" · ") : "Kembali mengikuti organisasi"
}

export function formatDate(date: string) {
  return new Date(`${date}T00:00:00+07:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  })
}

export function formatShortDate(date: string) {
  return new Date(`${date}T00:00:00+07:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  })
}

/** "besok" for tomorrow, otherwise "27 Nov". */
export function whenLabel(date: string, tomorrow: string) {
  return date === tomorrow ? "besok" : formatShortDate(date)
}

export function sameOverrides(a: Overrides, b: Overrides) {
  return RULE_KEYS.every((key) => a[key] === b[key])
}
