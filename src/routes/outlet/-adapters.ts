/**
 * Pure mapping between the management API shapes and the Outlet view models.
 * Every shape conversion in the page lives here so components stay declarative.
 *
 * API sources:
 * - GET /management/organization — outlets[] with effective geodata today (WIB)
 * - GET /management/scheduling/policies[?outlet_id] — effective rules + history
 * - GET /management/access — member directory (actor names, best effort)
 */
import type { Coordinates } from "@/lib/geofence"
import type { PolicyConfiguration, PolicyResponse } from "@/lib/policy-editor"
import { effectivePolicyLeaf, policyDefaults } from "@/lib/policy-editor"
import type {
  MemberApiModel,
  OrganizationApiResponse,
  OutletApiModel,
  PolicyConfigurationView,
} from "./-api"
import {
  FULL_POLICY_DEFAULTS,
  ORGANIZATION_DEFAULTS,
} from "./-rules"
import type {
  FullPolicyChange,
  Outlet,
  OutletPolicyFieldKey,
  OutletPolicyOverrides,
  OutletPolicyRules,
  Overrides,
  PolicyChange,
  Rules,
  Scope,
} from "./-types"

/** The checkout limit fallback value. */
export const FORGOT_CHECKOUT_HOURS = ORGANIZATION_DEFAULTS.forgotCheckoutHours

/** One outlet row of the organization payload, mapped to the list model. */
export function toOutletView(outlet: OutletApiModel): Outlet {
  return {
    id: String(outlet.id),
    name: outlet.name,
    archivedAt: outlet.archived_at,
    address: outlet.address ?? "",
    businessUnitId: outlet.business_unit_id,
    latitude: outlet.latitude,
    longitude: outlet.longitude,
    employeeCount: outlet.employee_count,
    // Recent check-in locations need B1 (not merged), so the consequence
    // sentence stays hidden rather than being guessed.
    checkInDistances: [],
  }
}

export type OutletView = {
  outlets: Outlet[]
  tenantName: string
  businessUnits: Array<{ id: number; name: string }>
}

export function toOutletViews(
  organization: OrganizationApiResponse
): OutletView {
  return {
    outlets: organization.outlets.map(toOutletView),
    tenantName: organization.tenant.name,
    businessUnits: organization.business_units,
  }
}

/** WIB string as sent by the API, normalized to a number or null. */
function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

/**
 * Rules in force inside one policy version's configuration. `photo` comes from
 * `require_personal_photo` and `auto_checkout_hours` exist in policy JSON.
 */
export function rulesFromConfiguration(
  configuration: PolicyConfiguration | null | undefined
): Rules {
  if (!configuration) return { ...ORGANIZATION_DEFAULTS }
  const location = configuration.personal_location_validation ?? {}
  const photo = (configuration as PolicyConfigurationView)
    .require_personal_photo
  return {
    radiusMeters:
      numberOrNull(location.radius_meters) ??
      ORGANIZATION_DEFAULTS.radiusMeters,
    photoRequired: photo === true,
    forgotCheckoutHours:
      typeof configuration.auto_checkout_hours === "number"
        ? configuration.auto_checkout_hours
        : configuration.auto_checkout_hours === null
          ? null
          : FORGOT_CHECKOUT_HOURS,
    attendanceMode: configuration.attendance_mode ?? "personal",
    lateToleranceMinutes:
      numberOrNull(configuration.late_tolerance_minutes) ??
      ORGANIZATION_DEFAULTS.lateToleranceMinutes,
    latitude: numberOrNull(location.latitude),
    longitude: numberOrNull(location.longitude),
  }
}

/** Full 11-field rule set from one policy configuration, with policyDefaults fallbacks. */
export function fullRulesFromConfiguration(
  configuration: PolicyConfiguration | null | undefined
): OutletPolicyRules {
  if (!configuration) return { ...FULL_POLICY_DEFAULTS }
  const location = configuration.personal_location_validation ?? {}
  const checkIn = configuration.check_in_window ?? {}
  const review = configuration.operational_review ?? {}
  const photo = (configuration as PolicyConfigurationView)
    .require_personal_photo
  const maxAccuracy = effectivePolicyLeaf(
    configuration,
    "personal_location_validation.max_accuracy_meters"
  )
  return {
    radiusMeters:
      numberOrNull(location.radius_meters) ?? FULL_POLICY_DEFAULTS.radiusMeters,
    maxAccuracyMeters:
      numberOrNull(maxAccuracy) ?? FULL_POLICY_DEFAULTS.maxAccuracyMeters,
    latitude: numberOrNull(location.latitude),
    longitude: numberOrNull(location.longitude),
    lateToleranceMinutes:
      numberOrNull(configuration.late_tolerance_minutes) ??
      FULL_POLICY_DEFAULTS.lateToleranceMinutes,
    attendanceMode:
      configuration.attendance_mode ?? FULL_POLICY_DEFAULTS.attendanceMode,
    photoRequired: photo === true,
    forgotCheckoutHours:
      typeof configuration.auto_checkout_hours === "number"
        ? configuration.auto_checkout_hours
        : configuration.auto_checkout_hours === null
          ? null
          : FULL_POLICY_DEFAULTS.forgotCheckoutHours,
    earlyMinutes:
      numberOrNull(checkIn.early_minutes) ?? FULL_POLICY_DEFAULTS.earlyMinutes,
    lateMinutes:
      numberOrNull(checkIn.late_minutes) ?? FULL_POLICY_DEFAULTS.lateMinutes,
    retroactiveRequestLimitDays:
      numberOrNull(configuration.retroactive_request_limit_days) ??
      FULL_POLICY_DEFAULTS.retroactiveRequestLimitDays,
    minimumNoticeHours:
      numberOrNull(review.minimum_notice_hours) ??
      FULL_POLICY_DEFAULTS.minimumNoticeHours,
  }
}

/** The subset of rules an outlet version can override (legacy preview shape). */
export function overridesFromVersion(
  overrides: Record<string, unknown> | null | undefined
): Overrides {
  if (!overrides || Array.isArray(overrides)) return {}
  const value: Overrides = {}
  const location = overrides.personal_location_validation
  if (location && typeof location === "object" && !Array.isArray(location)) {
    const radius = numberOrNull(
      (location as Record<string, unknown>).radius_meters
    )
    if (radius !== null) value.radiusMeters = radius
    const latitude = numberOrNull(
      (location as Record<string, unknown>).latitude
    )
    const longitude = numberOrNull(
      (location as Record<string, unknown>).longitude
    )
    if (latitude !== null) value.latitude = latitude
    if (longitude !== null) value.longitude = longitude
  }
  const tolerance = numberOrNull(overrides.late_tolerance_minutes)
  if (tolerance !== null) value.lateToleranceMinutes = tolerance
  if (typeof overrides.require_personal_photo === "boolean")
    value.photoRequired = overrides.require_personal_photo
  if (
    overrides.auto_checkout_hours === null ||
    typeof overrides.auto_checkout_hours === "number"
  )
    value.forgotCheckoutHours = overrides.auto_checkout_hours
  if (
    overrides.attendance_mode === "personal" ||
    overrides.attendance_mode === "kiosk" ||
    overrides.attendance_mode === "hybrid"
  )
    value.attendanceMode = overrides.attendance_mode
  return value
}

/** All 11 override fields an outlet version can carry. */
export function fullOverridesFromVersion(
  overrides: Record<string, unknown> | null | undefined
): OutletPolicyOverrides {
  if (!overrides || Array.isArray(overrides)) return {}
  const value: OutletPolicyOverrides = { ...overridesFromVersion(overrides) }
  const location = overrides.personal_location_validation
  if (location && typeof location === "object" && !Array.isArray(location)) {
    const maxAccuracy = numberOrNull(
      (location as Record<string, unknown>).max_accuracy_meters
    )
    if (maxAccuracy !== null) value.maxAccuracyMeters = maxAccuracy
  }
  const checkIn = overrides.check_in_window
  if (checkIn && typeof checkIn === "object" && !Array.isArray(checkIn)) {
    const early = numberOrNull((checkIn as Record<string, unknown>).early_minutes)
    const late = numberOrNull((checkIn as Record<string, unknown>).late_minutes)
    if (early !== null) value.earlyMinutes = early
    if (late !== null) value.lateMinutes = late
  }
  const retro = numberOrNull(overrides.retroactive_request_limit_days)
  if (retro !== null) value.retroactiveRequestLimitDays = retro
  const review = overrides.operational_review
  if (review && typeof review === "object" && !Array.isArray(review)) {
    const notice = numberOrNull(
      (review as Record<string, unknown>).minimum_notice_hours
    )
    if (notice !== null) value.minimumNoticeHours = notice
  }
  return value
}

/** Actor display name: directory name, then "Pengguna #id". */
export function actorName(
  actorUserId: number | null | undefined,
  directory: Map<number, string>
): string {
  if (actorUserId === null || actorUserId === undefined) return "Pengguna"
  return directory.get(actorUserId) ?? `Pengguna #${actorUserId}`
}

/**
 * The member directory keyed by global user id. `/management/access` returns
 * membership ids, so a name is only resolvable when the payload carries
 * `user_id`; otherwise the id fallback in `actorName` is used.
 */
export function memberDirectory(
  members: MemberApiModel[]
): Map<number, string> {
  const directory = new Map<number, string>()
  for (const member of members) {
    if (typeof member.user_id !== "number") continue
    directory.set(member.user_id, member.name)
  }
  return directory
}

// The seeded first version stores this reason in the DB; show it in current wording without rewriting stored data.
const LEGACY_REASON_LABELS: Record<string, string> = {
  "Kebijakan awal tenant.": "Aturan awal",
}

export function displayReason(reason: string | null | undefined): string {
  if (!reason) return ""
  return LEGACY_REASON_LABELS[reason] ?? reason
}

/** One tenant policy version as a change row for the organization scope. */
function tenantChange(
  version: NonNullable<PolicyResponse["history"]>["tenant_versions"][number],
  directory: Map<number, string>
): PolicyChange {
  const rules = rulesFromConfiguration(version.configuration)
  return {
    id: `org-${version.id}`,
    scope: "org",
    effectiveFrom: version.effective_from,
    actor: version.actor_name ?? actorName(version.actor_user_id, directory),
    reason: displayReason(version.reason),
    values: rules,
  }
}

/** One outlet policy version as a change row for that outlet. */
function outletChange(
  version: NonNullable<PolicyResponse["history"]>["outlet_versions"][number],
  scope: Scope,
  directory: Map<number, string>
): PolicyChange {
  return {
    id: `${scope}-${version.id}`,
    scope,
    effectiveFrom: version.effective_from,
    actor: version.actor_name ?? actorName(version.actor_user_id, directory),
    reason: displayReason(version.reason),
    values: overridesFromVersion(version.overrides),
  }
}

/** Every change row of one scope read, in no particular order. */
export function changesFromPolicy(
  policy: PolicyResponse | null,
  scope: Scope,
  directory: Map<number, string>
): PolicyChange[] {
  if (!policy?.history) return []
  if (scope === "org")
    return policy.history.tenant_versions.map((version) =>
      tenantChange(version, directory)
    )
  return policy.history.outlet_versions.map((version) =>
    outletChange(version, scope, directory)
  )
}

/** Organization rules in force today (defaults when no version exists). */
export function currentOrganizationRules(policy: PolicyResponse | null): Rules {
  return rulesFromConfiguration(
    policy?.effective.tenant_default ?? policy?.effective.configuration
  )
}

/** Full organization rules in force today (defaults when no version exists). */
export function currentFullOrganizationRules(
  policy: PolicyResponse | null
): OutletPolicyRules {
  return fullRulesFromConfiguration(
    policy?.effective.tenant_default ?? policy?.effective.configuration
  )
}

/**
 * Change rows for one scope, guaranteed to include the version in force today.
 * History is owner-only, so a Supervisor read falls back to a synthetic row
 * built from the effective values — real data, not a fixture.
 */
export function scopeChanges(
  policy: PolicyResponse | null,
  scope: Scope,
  directory: Map<number, string>,
  today: string
): PolicyChange[] {
  const rows = changesFromPolicy(policy, scope, directory)
  const active = rows
    .filter((row) => row.effectiveFrom <= today)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
    .at(-1)
  if (active) return rows
  const effectiveFrom = policy?.effective.effective_from ?? today
  return [
    ...rows,
    {
      id: `${scope}-effective`,
      scope,
      effectiveFrom,
      actor: "",
      reason: "",
      values:
        scope === "org"
          ? currentOrganizationRules(policy)
          : overridesFromVersion(policy?.effective.outlet_overrides),
    },
  ]
}

/** Full-field change rows for one scope (used by unified Outlet settings Riwayat). */
export function fullScopeChanges(
  policy: PolicyResponse | null,
  scope: Scope,
  directory: Map<number, string>,
  today: string
): FullPolicyChange[] {
  const rows: FullPolicyChange[] = !policy?.history
    ? []
    : scope === "org"
      ? policy.history.tenant_versions.map((version) => ({
          id: `org-${version.id}`,
          scope: "org",
          effectiveFrom: version.effective_from,
          actor:
            version.actor_name ?? actorName(version.actor_user_id, directory),
          reason: displayReason(version.reason),
          values: fullRulesFromConfiguration(version.configuration),
        }))
      : policy.history.outlet_versions.map((version) => ({
          id: `${scope}-${version.id}`,
          scope,
          effectiveFrom: version.effective_from,
          actor:
            version.actor_name ?? actorName(version.actor_user_id, directory),
          reason: displayReason(version.reason),
          values: fullOverridesFromVersion(version.overrides),
        }))

  const active = rows
    .filter((row) => row.effectiveFrom <= today)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
    .at(-1)
  if (active) return rows

  const effectiveFrom = policy?.effective.effective_from ?? today
  return [
    ...rows,
    {
      id: `${scope}-effective`,
      scope,
      effectiveFrom,
      actor: "",
      reason: "",
      values:
        scope === "org"
          ? currentFullOrganizationRules(policy)
          : fullOverridesFromVersion(policy?.effective.outlet_overrides),
    },
  ]
}

/**
 * Body for POST /management/scheduling/policies/tenant (legacy preview helper).
 */
export function organizationSubmission(
  policy: PolicyResponse | null,
  radiusMeters: number,
  rules?: Pick<
    Rules,
    "photoRequired" | "forgotCheckoutHours" | "attendanceMode"
  >
): PolicyConfigurationView {
  const source = (policy?.effective.tenant_default ??
    policyDefaults) as PolicyConfigurationView
  return {
    ...structuredClone(source),
    attendance_mode: rules?.attendanceMode ?? source.attendance_mode,
    require_personal_photo:
      rules?.photoRequired ?? source.require_personal_photo ?? false,
    auto_checkout_hours: rules
      ? rules.forgotCheckoutHours
      : (source.auto_checkout_hours ?? 16),
    personal_location_validation: {
      ...(source.personal_location_validation ?? {}),
      required: true,
      radius_meters: radiusMeters,
    },
  }
}

/**
 * Full-field body builder for POST /management/scheduling/policies/tenant.
 * Clones the active tenant configuration (preserving backend-only fields such as
 * planner_weekend_starts_on) and applies only the section's edited fields.
 */
export function fullOrganizationSubmission(
  policy: PolicyResponse | null,
  patch: Partial<OutletPolicyRules>
): PolicyConfigurationView {
  const source = (policy?.effective.tenant_default ??
    policyDefaults) as PolicyConfigurationView
  const next: PolicyConfigurationView = structuredClone(source)

  if (patch.lateToleranceMinutes !== undefined)
    next.late_tolerance_minutes = patch.lateToleranceMinutes
  if (patch.attendanceMode !== undefined)
    next.attendance_mode = patch.attendanceMode
  if (patch.photoRequired !== undefined)
    next.require_personal_photo = patch.photoRequired
  else if (next.require_personal_photo === undefined)
    next.require_personal_photo = false
  if (patch.forgotCheckoutHours !== undefined)
    next.auto_checkout_hours = patch.forgotCheckoutHours
  else if (next.auto_checkout_hours === undefined)
    next.auto_checkout_hours = 16
  if (patch.retroactiveRequestLimitDays !== undefined)
    next.retroactive_request_limit_days = patch.retroactiveRequestLimitDays

  next.check_in_window = {
    early_minutes:
      patch.earlyMinutes ??
      source.check_in_window?.early_minutes ??
      policyDefaults.check_in_window.early_minutes,
    late_minutes:
      patch.lateMinutes ??
      source.check_in_window?.late_minutes ??
      policyDefaults.check_in_window.late_minutes,
  }

  next.personal_location_validation = {
    ...(source.personal_location_validation ?? {}),
    required: true,
    radius_meters:
      patch.radiusMeters ??
      source.personal_location_validation?.radius_meters ??
      policyDefaults.personal_location_validation.radius_meters,
    ...(patch.maxAccuracyMeters !== undefined
      ? { max_accuracy_meters: patch.maxAccuracyMeters }
      : {}),
    ...(patch.latitude !== undefined ? { latitude: patch.latitude } : {}),
    ...(patch.longitude !== undefined ? { longitude: patch.longitude } : {}),
  }

  next.operational_review = {
    schedule_change_reason_required: true,
    minimum_notice_hours:
      patch.minimumNoticeHours ??
      source.operational_review?.minimum_notice_hours ??
      policyDefaults.operational_review.minimum_notice_hours,
  }

  return next
}

/**
 * Body for POST /management/scheduling/outlets/{outlet}/policy (legacy helper).
 */
export function outletSubmissionOverrides(
  policy: PolicyResponse | null,
  radiusMeters: number | null,
  point?: Coordinates | null,
  settings: {
    photoRequired?: boolean | "inherit"
    autoCheckoutHours?: number | null | "inherit"
    attendanceMode?: "personal" | "kiosk" | "hybrid" | "inherit"
  } = {}
): Record<string, unknown> {
  const raw = policy?.effective.outlet_overrides
  const overrides: Record<string, unknown> =
    raw && !Array.isArray(raw) ? structuredClone(raw) : {}
  if (settings.photoRequired === "inherit")
    delete overrides.require_personal_photo
  else if (settings.photoRequired !== undefined)
    overrides.require_personal_photo = settings.photoRequired
  if (settings.autoCheckoutHours === "inherit")
    delete overrides.auto_checkout_hours
  else if (settings.autoCheckoutHours !== undefined)
    overrides.auto_checkout_hours = settings.autoCheckoutHours
  if (settings.attendanceMode === "inherit") delete overrides.attendance_mode
  else if (settings.attendanceMode !== undefined)
    overrides.attendance_mode = settings.attendanceMode
  const location = overrides.personal_location_validation
  const next =
    location && typeof location === "object" && !Array.isArray(location)
      ? { ...(location as Record<string, unknown>) }
      : {}

  // V1 always validates location and the API accepts only `required: true`;
  // never echo back a legacy `false` the Owner cannot see or change.
  if ("required" in next && next.required !== true) delete next.required

  if (radiusMeters === null) delete next.radius_meters
  else next.radius_meters = radiusMeters

  if (point === null) {
    delete next.latitude
    delete next.longitude
  } else if (point) {
    next.latitude = point.latitude
    next.longitude = point.longitude
  }

  if (Object.keys(next).length) overrides.personal_location_validation = next
  else delete overrides.personal_location_validation
  return overrides
}

export type OutletPolicyPatch = {
  [K in OutletPolicyFieldKey]?: OutletPolicyRules[K] | "inherit"
} & {
  /** `undefined` preserves existing point override; `null` removes lat/lng; Coordinates sets them. */
  point?: Coordinates | null
}

function asMutableGroup(
  overrides: Record<string, unknown>,
  groupKey: string
): Record<string, unknown> {
  const current = overrides[groupKey]
  return current && typeof current === "object" && !Array.isArray(current)
    ? { ...(current as Record<string, unknown>) }
    : {}
}

function assignOrDeleteGroupLeaf(
  overrides: Record<string, unknown>,
  groupKey: string,
  leafKey: string,
  value: unknown | "inherit" | undefined
) {
  if (value === undefined) return
  const group = asMutableGroup(overrides, groupKey)
  if (value === "inherit") delete group[leafKey]
  else group[leafKey] = value
  if (Object.keys(group).length > 0) overrides[groupKey] = group
  else delete overrides[groupKey]
}

/**
 * Full-field body builder for POST /management/scheduling/outlets/{outlet}/policy.
 * Preserves existing unrelated overrides and removes empty parent groups cleanly
 * when fields are reverted to "Semua outlet" (`"inherit"`).
 */
export function fullOutletSubmissionOverrides(
  policy: PolicyResponse | null,
  patch: OutletPolicyPatch
): Record<string, unknown> {
  const raw = policy?.effective.outlet_overrides
  const overrides: Record<string, unknown> =
    raw && !Array.isArray(raw) ? structuredClone(raw) : {}

  // Never echo back a legacy `required !== true` that the API rejects.
  const initialLocation = overrides.personal_location_validation
  if (
    initialLocation &&
    typeof initialLocation === "object" &&
    !Array.isArray(initialLocation)
  ) {
    const loc = { ...(initialLocation as Record<string, unknown>) }
    if ("required" in loc && loc.required !== true) delete loc.required
    if (Object.keys(loc).length) overrides.personal_location_validation = loc
    else delete overrides.personal_location_validation
  }

  if (patch.lateToleranceMinutes === "inherit")
    delete overrides.late_tolerance_minutes
  else if (patch.lateToleranceMinutes !== undefined)
    overrides.late_tolerance_minutes = patch.lateToleranceMinutes

  if (patch.attendanceMode === "inherit") delete overrides.attendance_mode
  else if (patch.attendanceMode !== undefined)
    overrides.attendance_mode = patch.attendanceMode

  if (patch.photoRequired === "inherit")
    delete overrides.require_personal_photo
  else if (patch.photoRequired !== undefined)
    overrides.require_personal_photo = patch.photoRequired

  if (patch.forgotCheckoutHours === "inherit")
    delete overrides.auto_checkout_hours
  else if (patch.forgotCheckoutHours !== undefined)
    overrides.auto_checkout_hours = patch.forgotCheckoutHours

  if (patch.retroactiveRequestLimitDays === "inherit")
    delete overrides.retroactive_request_limit_days
  else if (patch.retroactiveRequestLimitDays !== undefined)
    overrides.retroactive_request_limit_days = patch.retroactiveRequestLimitDays

  assignOrDeleteGroupLeaf(
    overrides,
    "check_in_window",
    "early_minutes",
    patch.earlyMinutes
  )
  assignOrDeleteGroupLeaf(
    overrides,
    "check_in_window",
    "late_minutes",
    patch.lateMinutes
  )
  assignOrDeleteGroupLeaf(
    overrides,
    "personal_location_validation",
    "radius_meters",
    patch.radiusMeters
  )
  assignOrDeleteGroupLeaf(
    overrides,
    "personal_location_validation",
    "max_accuracy_meters",
    patch.maxAccuracyMeters
  )

  if (patch.point !== undefined) {
    const location = asMutableGroup(overrides, "personal_location_validation")
    if (patch.point === null) {
      delete location.latitude
      delete location.longitude
    } else {
      location.latitude = patch.point.latitude
      location.longitude = patch.point.longitude
    }
    if (Object.keys(location).length > 0)
      overrides.personal_location_validation = location
    else delete overrides.personal_location_validation
  }

  assignOrDeleteGroupLeaf(
    overrides,
    "operational_review",
    "minimum_notice_hours",
    patch.minimumNoticeHours
  )

  return overrides
}

/** Build an audit reason (>= 3 chars for backend validation) for a section save. */
export function sectionChangeReason(
  sectionLabel: string,
  detail?: string
): string {
  const clean = detail?.trim()
  const raw = clean ? `${sectionLabel}: ${clean}` : `Ubah ${sectionLabel}`
  const safe = raw.length >= 3 ? raw : `Ubah ${sectionLabel}`
  return safe.slice(0, 1000)
}

/** True when the scope already has a version on `date`, so revise it instead. */
export function versionExistsOn(
  policy: PolicyResponse | null,
  scope: Scope,
  date: string
): boolean {
  if (!policy?.history) return false
  return scope === "org"
    ? policy.history.tenant_versions.some(
        (version) => version.effective_from === date
      )
    : policy.history.outlet_versions.some(
        (version) => version.effective_from === date
      )
}
