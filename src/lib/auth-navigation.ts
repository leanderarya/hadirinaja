import { ApiError, type TenantMembership } from "@/lib/api"

export type AuthenticatedEntryPath =
  | "/select-tenant"
  | "/hari-ini"
  | "/attendance"

export type AuthRecoveryPath =
  | "/login?expired=1"
  | "/select-tenant"
  | "/hari-ini?organisasi=pilih"

/**
 * Where a signed-in membership lands. Owner and Supervisor share the new
 * backoffice landing (Hari ini); the employee entry is unchanged.
 */
export function getAuthenticatedEntryPath(
  membership: TenantMembership | null
): AuthenticatedEntryPath {
  if (!membership) return "/select-tenant"

  if (membership.roles.includes("owner")) return "/hari-ini"

  if (membership.roles.includes("supervisor")) return "/hari-ini"

  if (membership.roles.includes("employee")) return "/attendance"

  return "/select-tenant"
}

/**
 * The employee entry a non-manager gets today. Used to bounce a non-manager
 * out of the backoffice shell.
 */
export function getEmployeeEntryPath(
  membership: TenantMembership | null
): AuthenticatedEntryPath {
  if (membership?.roles.includes("employee")) return "/attendance"
  return "/select-tenant"
}

export function getAuthRecoveryPath(error: unknown): AuthRecoveryPath | null {
  if (!(error instanceof ApiError)) return null
  if (error.status === 401 || error.status === 419) return "/login?expired=1"
  if (error.code === "active_membership_required")
    return "/hari-ini?organisasi=pilih"

  return null
}
