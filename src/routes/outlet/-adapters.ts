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
import { policyDefaults } from "@/lib/policy-editor"
import type {
  MemberApiModel,
  OrganizationApiResponse,
  OutletApiModel,
  PolicyConfigurationView,
} from "./-api"
import { ORGANIZATION_DEFAULTS } from "./-rules"
import type { Outlet, Overrides, PolicyChange, Rules, Scope } from "./-types"

/** The checkout limit has no API field; it is the read-only copy value. */
export const FORGOT_CHECKOUT_HOURS = ORGANIZATION_DEFAULTS.forgotCheckoutHours

/** One outlet row of the organization payload, mapped to the list model. */
export function toOutletView(outlet: OutletApiModel): Outlet {
  return {
    id: String(outlet.id),
    name: outlet.name,
    archivedAt: outlet.archived_at,
    address: outlet.address ?? "",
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

/** The subset of rules an outlet version can override. */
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
    reason: version.reason ?? "",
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
    reason: version.reason ?? "",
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

/**
 * Body for POST /management/scheduling/policies/tenant. The endpoint requires
 * the whole configuration, so the current version is cloned and only the
 * editable radius is replaced. `revise_existing` replaces the version already
 * on that date, which is how a scheduled change is adjusted.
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
 * Body for POST /management/scheduling/outlets/{outlet}/policy. Outlet
 * versions store a partial override map: keep every existing override and set
 * or drop only the radius and the geofence point.
 *
 * - `radiusMeters: null` drops the radius override (returns to the organization).
 * - `point: undefined` keeps whatever point the version already had.
 * - `point: null` drops the latitude/longitude override.
 * - `point: {…}` moves the outlet to that coordinate.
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
