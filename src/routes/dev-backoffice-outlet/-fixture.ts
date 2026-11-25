import type {
  ChangeStatus,
  Outlet,
  Overrides,
  PolicyChange,
  RuleKey,
  Rules,
  Scope,
} from "./-types"

/** Fixed clock for the offline preview: 26 Nov 2026, 10.00 WIB. */
export const NOW = new Date("2026-11-26T10:00:00+07:00")
export const TODAY = "2026-11-26"
export const TOMORROW = "2026-11-27"

/**
 * `usesSchedules=false`: this tenant has no work schedules, so lateness rules
 * are hidden (unused features don't appear).
 */
export const ORGANIZATION = { name: "Organisasi Contoh", usesSchedules: false }
export const CURRENT_ACTOR = "Pemilik Contoh"

export const RADIUS_MIN = 25
export const RADIUS_MAX = 500
export const RADIUS_STEP = 5

export const FORGOT_CHECKOUT_OPTIONS = [8, 12, 16, 24]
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

/** Deterministic spread of distances so the consequence preview has texture. */
function spread(count: number, near: number, far: number, seed: number) {
  return Array.from({ length: count }, (_, index) => {
    const t = ((index * 37 + seed * 11) % 100) / 100
    return Math.round(near + (far - near) * t * t)
  })
}

export const OUTLETS: Outlet[] = [
  {
    id: "utara",
    name: "Outlet Utara",
    address: "Jl. Contoh Raya No. 12, Semarang",
    latitude: -6.9667,
    longitude: 110.4167,
    employeeCount: 8,
    checkInDistances: [12, 18, 22, 31, 38, 44, 58, 71],
  },
  {
    id: "selatan",
    name: "Outlet Selatan",
    address: "Jl. Contoh Selatan No. 4, Semarang",
    latitude: -7.0051,
    longitude: 110.4381,
    employeeCount: 6,
    checkInDistances: spread(6, 10, 140, 2),
  },
  {
    id: "timur",
    name: "Outlet Timur",
    address: "Ruko Contoh Blok B-7, Demak",
    latitude: -6.8941,
    longitude: 110.6388,
    employeeCount: 5,
    checkInDistances: spread(5, 15, 120, 5),
  },
  {
    id: "barat",
    name: "Outlet Barat",
    address: "Pasar Contoh Los 3, Kendal",
    latitude: -6.9205,
    longitude: 110.2001,
    employeeCount: 3,
    checkInDistances: spread(3, 20, 90, 7),
  },
]

export const SUPERVISOR_OUTLET_IDS = ["utara"]

export const CHANGES: PolicyChange[] = [
  {
    id: "org-1",
    scope: "org",
    effectiveFrom: "2026-09-01",
    actor: "Pemilik Contoh",
    reason: "Aturan awal organisasi",
    values: {
      radiusMeters: 100,
      photoRequired: true,
      forgotCheckoutHours: 16,
      lateToleranceMinutes: 5,
    },
  },
  {
    id: "utara-1",
    scope: "utara",
    effectiveFrom: "2026-10-01",
    actor: "Pemilik Contoh",
    reason: "Outlet di dalam mal, sinyal GPS akurat",
    values: { radiusMeters: 50 },
  },
  {
    id: "timur-1",
    scope: "timur",
    effectiveFrom: "2026-09-15",
    actor: "Pemilik Contoh",
    reason: "Kamera ponsel karyawan lapangan sering rusak",
    values: { photoRequired: false },
  },
  {
    id: "timur-2",
    scope: "timur",
    effectiveFrom: "2026-11-02",
    actor: "Pemilik Contoh",
    reason: "Shift malam sampai pagi",
    values: { photoRequired: false, forgotCheckoutHours: 12 },
  },
]

export function outletName(id: Scope) {
  return id === "org"
    ? "Aturan organisasi"
    : (OUTLETS.find((outlet) => outlet.id === id)?.name ?? id)
}

function liveChanges(changes: PolicyChange[], scope: Scope) {
  return changes
    .filter((change) => change.scope === scope && !change.cancelled)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
}

/** The change in force on `date` for one scope (latest effectiveFrom ≤ date). */
export function changeOn(changes: PolicyChange[], scope: Scope, date = TODAY) {
  return liveChanges(changes, scope)
    .filter((change) => change.effectiveFrom <= date)
    .at(-1)
}

/** The next not-yet-effective change, if any. */
export function scheduledChange(changes: PolicyChange[], scope: Scope) {
  return liveChanges(changes, scope).find(
    (change) => change.effectiveFrom > TODAY
  )
}

export function orgRules(changes: PolicyChange[], date = TODAY): Rules {
  return changeOn(changes, "org", date)?.values as Rules
}

export function overridesOn(
  changes: PolicyChange[],
  outletId: string,
  date = TODAY
): Overrides {
  return { ...(changeOn(changes, outletId, date)?.values ?? {}) }
}

export function effectiveRules(
  changes: PolicyChange[],
  scope: Scope,
  date = TODAY
): Rules {
  const base = orgRules(changes, date)
  return scope === "org"
    ? base
    : { ...base, ...overridesOn(changes, scope, date) }
}

export function changeStatus(
  change: PolicyChange,
  changes: PolicyChange[]
): ChangeStatus {
  if (change.cancelled) return "cancelled"
  if (change.effectiveFrom > TODAY) return "scheduled"
  return changeOn(changes, change.scope)?.id === change.id
    ? "active"
    : "previous"
}

export function clampRadius(value: number) {
  if (!Number.isFinite(value)) return RADIUS_MIN
  const stepped = Math.round(value / RADIUS_STEP) * RADIUS_STEP
  return Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, stepped))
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
export function visibleRuleKeys(): RuleKey[] {
  return RULE_KEYS.filter(
    (key) => key !== "lateToleranceMinutes" || ORGANIZATION.usesSchedules
  )
}

/** Human summary of what a change sets compared with the previous values. */
export function changeSummary(values: Overrides, previous: Rules) {
  const parts = visibleRuleKeys()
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
export function whenLabel(date: string) {
  return date === TOMORROW ? "besok" : formatShortDate(date)
}

export function sameOverrides(a: Overrides, b: Overrides) {
  return RULE_KEYS.every((key) => a[key] === b[key])
}
