import { describe, expect, it } from "vitest"

import { ApiError, type TenantMembership } from "@/lib/api"
import {
  type AuthenticatedEntryPath,
  getAuthenticatedEntryPath,
  getAuthRecoveryPath,
  getEmployeeEntryPath,
} from "@/lib/auth-navigation"

function membership(roles: TenantMembership["roles"]): TenantMembership {
  return {
    id: 1,
    tenant: { id: 1, name: "Contoh" },
    roles,
  }
}

describe("getAuthenticatedEntryPath", () => {
  it("sends accounts without an active organization to organization selection", () => {
    const path: AuthenticatedEntryPath = getAuthenticatedEntryPath(null)

    expect(path).toBe("/select-tenant")
  })

  it("sends Owner memberships to the Hari ini landing page", () => {
    expect(getAuthenticatedEntryPath(membership(["owner"]))).toBe("/hari-ini")
  })

  it("sends Supervisor memberships to the Hari ini landing page", () => {
    const role = "supervisor" as const
    expect(getAuthenticatedEntryPath(membership([role]))).toBe("/hari-ini")
  })

  it("sends employee-only memberships to personal attendance", () => {
    expect(getAuthenticatedEntryPath(membership(["employee"]))).toBe(
      "/attendance"
    )
  })

  it("prioritizes management access for memberships with multiple roles", () => {
    expect(
      getAuthenticatedEntryPath(membership(["employee", "supervisor"]))
    ).toBe("/hari-ini")
  })

  it("prioritizes Owner landing for memberships with multiple roles", () => {
    expect(getAuthenticatedEntryPath(membership(["employee", "owner"]))).toBe(
      "/hari-ini"
    )
  })
})

describe("getEmployeeEntryPath", () => {
  it("keeps the employee entry unchanged", () => {
    expect(getEmployeeEntryPath(membership(["employee"]))).toBe("/attendance")
  })

  it("falls back to organization selection when there is no employee role", () => {
    expect(getEmployeeEntryPath(membership(["owner"]))).toBe("/select-tenant")
    expect(getEmployeeEntryPath(null)).toBe("/select-tenant")
  })
})

describe("getAuthRecoveryPath", () => {
  it.each([
    401, 419,
  ])("returns the expired-session path for HTTP %i", (status) => {
    expect(getAuthRecoveryPath(new ApiError("Expired", status))).toBe(
      "/login?expired=1"
    )
  })

  it("opens the picker modal for an inactive membership", () => {
    expect(
      getAuthRecoveryPath(
        new ApiError("Membership required", 409, "active_membership_required")
      )
    ).toBe("/hari-ini?organisasi=pilih")
  })

  it("leaves other authorization failures for their own handling", () => {
    expect(getAuthRecoveryPath(new ApiError("Forbidden", 403))).toBeNull()
  })
})
