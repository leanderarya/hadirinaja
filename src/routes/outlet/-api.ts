/**
 * Data source for the Outlet page. One interface, two implementations:
 * `createApiOutletSource` (production, real API) and the fixture store used by
 * the DEV preview. Components never call `apiRequest` directly.
 */
import { apiRequest } from "@/lib/api"
import type { PolicyConfiguration, PolicyResponse } from "@/lib/policy-editor"

/** `require_personal_photo` only exists in the tenant configuration. */
export type PolicyConfigurationView = PolicyConfiguration & {
  require_personal_photo?: boolean
}

export type OutletApiModel = {
  id: number
  name: string
  address: string | null
  business_unit_id: number
  latitude: number | null
  longitude: number | null
  radius_meters: number | null
  employee_count: number
  archived_at?: string | null
  /** Only present on the single-outlet read. */
  policy_source?: "organization" | "outlet"
}

export type OrganizationApiResponse = {
  tenant: { id: number; name: string }
  roles: string[]
  business_units: Array<{ id: number; name: string }>
  outlets: OutletApiModel[]
  employee_count: number
}

export type MemberApiModel = {
  id: number
  name: string
  roles: string[]
  status: string
  /** Present only if the API exposes the global user id. */
  user_id?: number
}

export type MemberDirectoryResponse = {
  members: MemberApiModel[]
}

export type OrganizationPolicySubmission = {
  effectiveFrom: string
  reason: string
  reviseExisting: boolean
  configuration: PolicyConfigurationView
}

export type OutletPolicySubmission = {
  effectiveFrom: string
  reason: string
  reviseExisting: boolean
  overrides: Record<string, unknown>
}

export type CreateOutletSubmission = {
  name: string
  address?: string
  businessUnitId?: number
  latitude: number
  longitude: number
  radiusMeters?: number
  requirePersonalPhoto?: boolean
  autoCheckoutHours?: number | null
}

export type UpdateOutletAddressSubmission = {
  name: string
  address: string
}

/**
 * Everything the Outlet UI reads and writes. `readPolicy` takes the outlet id,
 * or `null` for the organization scope.
 */
export type OutletDeletionPreview = {
  mode: "delete" | "archive"
  history: Record<string, number>
  active_employees: Array<{ id: number; name: string }>
  active_sessions: number
  can_proceed: boolean
  blocked_reason: string | null
  is_last_active_outlet: boolean
  outlet: { id: number; name: string }
}

export type OutletSource = {
  readOrganization: () => Promise<OrganizationApiResponse>
  listOutlets: (status: "active" | "archived") => Promise<OutletApiModel[]>
  previewOutlet: (outletId: number) => Promise<OutletDeletionPreview>
  deleteOutlet: (outletId: number) => Promise<void>
  archiveOutlet: (outletId: number) => Promise<void>
  moveEmployees: (
    outletId: number,
    targetOutletId: number
  ) => Promise<{ moved: number; target_outlet: { id: number; name: string } }>
  restoreOutlet: (outletId: number) => Promise<void>
  readPolicy: (outletId: number | null) => Promise<PolicyResponse>
  readMembers: () => Promise<MemberDirectoryResponse>
  saveOrganizationPolicy: (input: OrganizationPolicySubmission) => Promise<void>
  saveOutletPolicy: (
    outletId: number,
    input: OutletPolicySubmission
  ) => Promise<void>
  saveOutletAddress: (
    outletId: number,
    input: UpdateOutletAddressSubmission
  ) => Promise<void>
  createOutlet: (input: CreateOutletSubmission) => Promise<void>
}

export function createApiOutletSource(): OutletSource {
  return {
    readOrganization: () =>
      apiRequest<OrganizationApiResponse>("/management/organization"),
    listOutlets: async (status) =>
      (
        await apiRequest<{ outlets: OutletApiModel[] }>(
          `/management/outlets?status=${status}`
        )
      ).outlets,
    previewOutlet: (outletId) =>
      apiRequest<OutletDeletionPreview>(
        `/management/outlets/${outletId}/deletion-preview`
      ),
    deleteOutlet: async (outletId) => {
      await apiRequest(`/management/outlets/${outletId}`, { method: "DELETE" })
    },
    archiveOutlet: async (outletId) => {
      await apiRequest(`/management/outlets/${outletId}/archive`, {
        method: "POST",
      })
    },
    moveEmployees: (outletId, targetOutletId) =>
      apiRequest(`/management/outlets/${outletId}/move-employees`, {
        method: "POST",
        body: { target_outlet_id: targetOutletId },
      }),
    restoreOutlet: async (outletId) => {
      await apiRequest(`/management/outlets/${outletId}/restore`, {
        method: "POST",
      })
    },
    readPolicy: (outletId) =>
      apiRequest<PolicyResponse>(
        outletId === null
          ? "/management/scheduling/policies"
          : `/management/scheduling/policies?outlet_id=${outletId}`
      ),
    readMembers: () =>
      apiRequest<MemberDirectoryResponse>("/management/access"),
    saveOrganizationPolicy: async ({
      effectiveFrom,
      reason,
      configuration,
      reviseExisting,
    }) => {
      await apiRequest("/management/scheduling/policies/tenant", {
        method: "POST",
        body: {
          effective_from: effectiveFrom,
          reason,
          configuration,
          ...(reviseExisting ? { revise_existing: true } : {}),
        },
      })
    },
    saveOutletPolicy: async (
      outletId,
      { effectiveFrom, reason, overrides, reviseExisting }
    ) => {
      await apiRequest(`/management/scheduling/outlets/${outletId}/policy`, {
        method: "POST",
        body: {
          effective_from: effectiveFrom,
          reason,
          overrides,
          ...(reviseExisting ? { revise_existing: true } : {}),
        },
      })
    },
    saveOutletAddress: async (outletId, { name, address }) => {
      await apiRequest(`/management/outlets/${outletId}`, {
        method: "PUT",
        body: { name, address },
      })
    },
    createOutlet: async (input) => {
      await apiRequest("/management/outlets", {
        method: "POST",
        body: {
          name: input.name,
          ...(input.address ? { address: input.address } : {}),
          ...(input.businessUnitId
            ? { business_unit_id: input.businessUnitId }
            : {}),
          latitude: input.latitude,
          longitude: input.longitude,
          ...(input.radiusMeters === undefined
            ? {}
            : { radius_meters: input.radiusMeters }),
          ...(input.requirePersonalPhoto === undefined
            ? {}
            : { require_personal_photo: input.requirePersonalPhoto }),
          ...(input.autoCheckoutHours === undefined
            ? {}
            : { auto_checkout_hours: input.autoCheckoutHours }),
        },
      })
    },
  }
}
