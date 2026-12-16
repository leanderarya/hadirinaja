/** States the DEV preview can simulate; production derives states from the API. */
export type Simulation =
  | "berisi"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"

/** Legacy subset of rules shared with the offline DEV preview. */
export type Rules = {
  radiusMeters: number
  photoRequired: boolean
  forgotCheckoutHours: number | null
  attendanceMode: "personal" | "kiosk" | "hybrid"
  lateToleranceMinutes: number
  /** Effective geofence point; absent when the policy has no coordinate. */
  latitude?: number | null
  longitude?: number | null
}

/** Rule values that carry a dedicated override toggle (point handled apart). */
export type RuleKey = Exclude<keyof Rules, "latitude" | "longitude">

export type Overrides = Partial<Rules>

/** Full attendance rule set managed on the unified Outlet settings page. */
export type OutletPolicyRules = Rules & {
  earlyMinutes: number
  lateMinutes: number
  maxAccuracyMeters: number
  retroactiveRequestLimitDays: number
  minimumNoticeHours: number
}

/**
 * Rule keys that can follow "Semua outlet" or hold an outlet-specific value
 * (location coordinates are managed per outlet as a pair).
 */
export type OutletPolicyFieldKey = Exclude<
  keyof OutletPolicyRules,
  "latitude" | "longitude"
>

export type OutletPolicyOverrides = Partial<OutletPolicyRules>

export type SectionId = "info" | "location" | "hours" | "mode" | "advanced"

export type Outlet = {
  id: string
  name: string
  archivedAt?: string | null
  address: string
  businessUnitId?: number
  /** Outlet point; null when the API has no coordinate for it. */
  latitude: number | null
  longitude: number | null
  employeeCount: number
  /** Farthest check-in distance (m) per employee over the last 30 days. */
  checkInDistances: number[]
}

/** "org" for Semua outlet default, otherwise an Outlet id. */
export type Scope = "org" | string

export type PolicyChange = {
  id: string
  scope: Scope
  /** Local date (YYYY-MM-DD) the change starts to apply. */
  effectiveFrom: string
  actor: string
  reason: string
  /** Organization: full rules. Outlet: complete override set for that date. */
  values: Overrides
  cancelled?: boolean
}

export type FullPolicyChange = {
  id: string
  scope: Scope
  /** Local date (YYYY-MM-DD) the change starts to apply. */
  effectiveFrom: string
  actor: string
  reason: string
  /** Organization: full rules. Outlet: complete override set for that date. */
  values: OutletPolicyOverrides
  cancelled?: boolean
}

export type ChangeStatus = "scheduled" | "active" | "previous" | "cancelled"
