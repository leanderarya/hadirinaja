/**
 * Pure rule helpers shared by the Outlet DEV preview and the production page.
 * No fixture data lives here: every function takes the change history in.
 */
import { distanceMeters, MIN_GEOFENCE_METERS } from "@/lib/geofence"
import { policyDefaults, policyFieldMap } from "@/lib/policy-editor"
import type {
  ChangeStatus,
  FullPolicyChange,
  Outlet,
  OutletPolicyFieldKey,
  OutletPolicyOverrides,
  OutletPolicyRules,
  Overrides,
  PolicyChange,
  RuleKey,
  Rules,
  Scope,
} from "./-types"

export const RADIUS_MIN = MIN_GEOFENCE_METERS
export const RADIUS_MAX = 500
export const RADIUS_STEP = 5

export const LATE_TOLERANCE_OPTIONS = [0, 5, 10, 15, 30]

export const RULE_KEYS: RuleKey[] = [
  "radiusMeters",
  "photoRequired",
  "forgotCheckoutHours",
  "attendanceMode",
  "lateToleranceMinutes",
]

export const RULE_LABELS: Record<RuleKey, string> = {
  radiusMeters: "Radius absen",
  photoRequired: "Foto wajib",
  forgotCheckoutHours: "Absen keluar otomatis",
  attendanceMode: "Cara absen",
  lateToleranceMinutes: "Toleransi terlambat",
}

/**
 * The backend default policy (`SchedulingDefaults::attendancePolicy`), used when
 * the tenant has no organization policy version yet.
 */
export const ORGANIZATION_DEFAULTS: Rules = {
  radiusMeters: 100,
  photoRequired: false,
  forgotCheckoutHours: 16,
  attendanceMode: "personal",
  lateToleranceMinutes: 5,
}

export const FULL_POLICY_DEFAULTS: OutletPolicyRules = {
  radiusMeters: policyDefaults.personal_location_validation.radius_meters,
  maxAccuracyMeters:
    policyDefaults.personal_location_validation.max_accuracy_meters ?? 50,
  latitude: policyDefaults.personal_location_validation.latitude ?? null,
  longitude: policyDefaults.personal_location_validation.longitude ?? null,
  lateToleranceMinutes: policyDefaults.late_tolerance_minutes,
  attendanceMode: policyDefaults.attendance_mode,
  photoRequired: policyDefaults.require_personal_photo ?? false,
  forgotCheckoutHours:
    policyDefaults.auto_checkout_hours === undefined
      ? 16
      : policyDefaults.auto_checkout_hours,
  earlyMinutes: policyDefaults.check_in_window.early_minutes,
  lateMinutes: policyDefaults.check_in_window.late_minutes,
  retroactiveRequestLimitDays: policyDefaults.retroactive_request_limit_days,
  minimumNoticeHours: policyDefaults.operational_review.minimum_notice_hours,
}

export const FULL_POLICY_FIELD_KEYS: OutletPolicyFieldKey[] = [
  "radiusMeters",
  "lateToleranceMinutes",
  "attendanceMode",
  "photoRequired",
  "forgotCheckoutHours",
  "earlyMinutes",
  "lateMinutes",
  "maxAccuracyMeters",
  "retroactiveRequestLimitDays",
  "minimumNoticeHours",
]

export const ADVANCED_RULE_KEYS: OutletPolicyFieldKey[] = [
  "earlyMinutes",
  "lateMinutes",
  "maxAccuracyMeters",
  "retroactiveRequestLimitDays",
  "minimumNoticeHours",
]

export const MODE_RULE_KEYS: OutletPolicyFieldKey[] = [
  "attendanceMode",
  "photoRequired",
  "forgotCheckoutHours",
]

export const FULL_RULE_LABELS: Record<OutletPolicyFieldKey, string> = {
  radiusMeters: "Radius absen",
  lateToleranceMinutes: "Toleransi terlambat",
  attendanceMode: "Cara absen",
  photoRequired: "Foto wajib",
  forgotCheckoutHours: "Absen keluar otomatis",
  earlyMinutes: "Masuk sebelum jadwal",
  lateMinutes: "Batas masuk setelah jadwal",
  maxAccuracyMeters: "Batas akurasi GPS",
  retroactiveRequestLimitDays: "Batas pengajuan mundur",
  minimumNoticeHours: "Pemberitahuan perubahan jadwal",
}

export type NumericPolicyFieldKey =
  | "radiusMeters"
  | "lateToleranceMinutes"
  | "earlyMinutes"
  | "lateMinutes"
  | "maxAccuracyMeters"
  | "retroactiveRequestLimitDays"
  | "minimumNoticeHours"

const POLICY_FIELD_MAP = {
  radiusMeters: policyFieldMap["personal_location_validation.radius_meters"],
  lateToleranceMinutes: policyFieldMap.late_tolerance_minutes,
  earlyMinutes: policyFieldMap["check_in_window.early_minutes"],
  lateMinutes: policyFieldMap["check_in_window.late_minutes"],
  maxAccuracyMeters:
    policyFieldMap["personal_location_validation.max_accuracy_meters"],
  retroactiveRequestLimitDays: policyFieldMap.retroactive_request_limit_days,
  minimumNoticeHours: policyFieldMap["operational_review.minimum_notice_hours"],
} as const

export function policyFieldBounds(key: NumericPolicyFieldKey) {
  const field = POLICY_FIELD_MAP[key]
  return { min: field.min, max: field.max, label: field.label }
}

export function validatePolicyNumberInput(
  key: NumericPolicyFieldKey,
  rawValue: string
): string {
  const { min, max } = policyFieldBounds(key)
  const trimmed = rawValue.trim()
  if (trimmed === "") return `Isi bilangan bulat ${min}–${max}.`
  const parsed = Number(trimmed)
  if (
    !Number.isFinite(parsed) ||
    !Number.isInteger(parsed) ||
    parsed < min ||
    parsed > max
  ) {
    return `Isi bilangan bulat ${min}–${max}.`
  }
  return ""
}

export function formatPolicyRuleValue<K extends OutletPolicyFieldKey>(
  key: K,
  value: OutletPolicyRules[K]
): string {
  if (key === "radiusMeters" || key === "maxAccuracyMeters")
    return `${value} m`
  if (key === "photoRequired") return value ? "Wajib" : "Tidak wajib"
  if (key === "forgotCheckoutHours")
    return value === null ? "Mati" : `${value} jam`
  if (key === "attendanceMode")
    return value === "personal"
      ? "Dari HP karyawan"
      : value === "kiosk"
        ? "Kiosk di outlet"
        : "Campuran"
  if (key === "lateToleranceMinutes")
    return value === 0 ? "Tanpa toleransi" : `${value} menit`
  if (key === "earlyMinutes" || key === "lateMinutes") return `${value} menit`
  if (key === "retroactiveRequestLimitDays") return `${value} hari`
  return `${value} jam`
}

export function hasCustomRuleOverrides(
  overrides: OutletPolicyOverrides | null | undefined
): boolean {
  if (!overrides) return false
  return FULL_POLICY_FIELD_KEYS.some((key) => key in overrides)
}

export function countOverridesInKeys(
  overrides: OutletPolicyOverrides | null | undefined,
  keys: readonly OutletPolicyFieldKey[]
): number {
  if (!overrides) return 0
  return keys.filter((key) => key in overrides).length
}

export function clampRadius(value: number) {
  if (!Number.isFinite(value)) return RADIUS_MIN
  const stepped = Math.round(value / RADIUS_STEP) * RADIUS_STEP
  return Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, stepped))
}

function liveChanges<T extends { scope: Scope; cancelled?: boolean; effectiveFrom: string }>(
  changes: T[],
  scope: Scope
) {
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
export function scheduledChange<
  T extends { scope: Scope; cancelled?: boolean; effectiveFrom: string },
>(changes: T[], scope: Scope, today: string) {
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

export function fullChangeOn(
  changes: FullPolicyChange[],
  scope: Scope,
  date: string
) {
  return liveChanges(changes, scope)
    .filter((change) => change.effectiveFrom <= date)
    .at(-1)
}

export function fullOrgRules(
  changes: FullPolicyChange[],
  date: string
): OutletPolicyRules {
  return {
    ...FULL_POLICY_DEFAULTS,
    ...(fullChangeOn(changes, "org", date)?.values as
      | Partial<OutletPolicyRules>
      | undefined),
  }
}

export function fullOverridesOn(
  changes: FullPolicyChange[],
  outletId: string,
  date: string
): OutletPolicyOverrides {
  return { ...(fullChangeOn(changes, outletId, date)?.values ?? {}) }
}

export function fullEffectiveRules(
  changes: FullPolicyChange[],
  scope: Scope,
  date: string
): OutletPolicyRules {
  const base = fullOrgRules(changes, date)
  return scope === "org"
    ? base
    : { ...base, ...fullOverridesOn(changes, scope, date) }
}

export function changeStatus<
  T extends {
    id: string
    scope: Scope
    cancelled?: boolean
    effectiveFrom: string
  },
>(change: T, changes: T[], today: string): ChangeStatus {
  if (change.cancelled) return "cancelled"
  if (change.effectiveFrom > today) return "scheduled"
  const active = liveChanges(changes, change.scope)
    .filter((item) => item.effectiveFrom <= today)
    .at(-1)
  return active?.id === change.id ? "active" : "previous"
}

export function outsideCount(outlet: Outlet, radiusMeters: number) {
  return outlet.checkInDistances.filter((distance) => distance > radiusMeters)
    .length
}

export function formatRule(key: RuleKey, value: Rules[RuleKey]) {
  if (key === "radiusMeters") return `${value} m`
  if (key === "photoRequired") return value ? "Wajib" : "Tidak wajib"
  if (key === "forgotCheckoutHours")
    return value === null ? "Mati" : `${value} jam`
  if (key === "attendanceMode")
    return value === "personal"
      ? "Dari HP karyawan"
      : value === "kiosk"
        ? "Kiosk di outlet"
        : "Campuran"
  return value === 0 ? "Tanpa toleransi" : `${value} menit`
}

/** "Radius 50 m · Foto wajib" summary used in list rows. */
export function ruleSummary(rules: Rules) {
  return `Radius ${rules.radiusMeters} m · ${rules.photoRequired ? "Foto wajib" : "Foto tidak wajib"} · ${rules.forgotCheckoutHours === null ? "Tutup mati" : `Tutup ${rules.forgotCheckoutHours} j`}`
}

/** Concise one-line list summary for the unified Outlet settings page. */
export function settingsRowSummary(rules: Pick<
  OutletPolicyRules,
  "radiusMeters" | "lateToleranceMinutes" | "attendanceMode"
>) {
  const tolerance =
    rules.lateToleranceMinutes === 0
      ? "Tanpa toleransi"
      : `Toleransi ${rules.lateToleranceMinutes} mnt`
  return `Radius ${rules.radiusMeters} m · ${tolerance} · ${formatPolicyRuleValue("attendanceMode", rules.attendanceMode)}`
}

/** Rule keys shown for this tenant; lateness needs schedules. */
export function visibleRuleKeys(usesSchedules: boolean): RuleKey[] {
  return RULE_KEYS.filter(
    (key) => key !== "lateToleranceMinutes" || usesSchedules
  )
}

/** Plain-Indonesian description of a moved outlet point, or null. */
function pointSummary(
  values: { latitude?: number | null; longitude?: number | null },
  previous: { latitude?: number | null; longitude?: number | null }
): string | null {
  const latitude = values.latitude
  const longitude = values.longitude
  if (typeof latitude !== "number" || typeof longitude !== "number") return null
  const previousLat = previous.latitude
  const previousLng = previous.longitude
  if (typeof previousLat !== "number" || typeof previousLng !== "number")
    return "Titik outlet ditetapkan"
  const moved = distanceMeters(
    { latitude: previousLat, longitude: previousLng },
    { latitude, longitude }
  )
  if (moved < 1) return null
  return `Titik outlet dipindah ±${Math.round(moved)} m`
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
  const point = pointSummary(values, previous)
  if (point) parts.push(point)
  return parts.length > 0 ? parts.join(" · ") : "Kembali mengikuti organisasi"
}

/** Full-field summary of what a version sets compared with the previous values. */
export function fullChangeSummary(
  values: OutletPolicyOverrides,
  previous: OutletPolicyRules,
  scope: Scope = "outlet"
): string {
  const parts = FULL_POLICY_FIELD_KEYS.filter(
    (key) => key in values && values[key] !== previous[key]
  ).map(
    (key) =>
      `${FULL_RULE_LABELS[key]} ${formatPolicyRuleValue(key, previous[key])} → ${formatPolicyRuleValue(key, values[key] as never)}`
  )
  const point = pointSummary(values, previous)
  if (point) parts.push(point)
  if (parts.length > 0) return parts.join(" · ")
  return scope === "org"
    ? settingsRowSummary(previous)
    : "Kembali ikut semua outlet"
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
