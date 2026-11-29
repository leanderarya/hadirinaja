import { describe, expect, it } from "vitest"

import {
  type AccessMemberRaw,
  adaptLooseMembers,
  adaptOrganizationOutlets,
  adaptRoster,
  adaptRosterRow,
  type InvitationRaw,
  isoDateWib,
  latestInvitationByEmployee,
  monthKeyWib,
  type ProfileRaw,
} from "./dev-backoffice-karyawan/-adapter"
import { buildSnapshot } from "./dev-backoffice-karyawan/-api-data"

const profile: ProfileRaw = {
  id: 4,
  name: "Budi Santoso",
  business_unit_id: 1,
  business_unit_name: "Unit Utama",
  outlet_id: 2,
  outlet_name: "Outlet Selatan",
}

function member(overrides: Partial<AccessMemberRaw> = {}): AccessMemberRaw {
  return {
    id: 40,
    name: "Budi Santoso",
    email: "budi@contoh.id",
    active_password_reset: null,
    email_change_link: null,
    roles: ["employee"],
    status: "active",
    employee: { id: 4, name: "Budi Santoso" },
    outlets: [],
    ...overrides,
  }
}

function invitation(overrides: Partial<InvitationRaw> = {}): InvitationRaw {
  return {
    id: 90,
    email: "baru@contoh.id",
    role: "employee",
    status: "pending",
    employee: { id: 4, name: "Budi Santoso" },
    outlets: [],
    invited_by: "Owner",
    expires_at: "2026-12-05T01:00:00+00:00",
    ...overrides,
  }
}

describe("Karyawan adapter", () => {
  it("maps an active member onto its profile row", () => {
    const row = adaptRosterRow({
      accessStatus: "active",
      invitation: undefined,
      member: member({
        roles: ["supervisor"],
        outlets: [{ id: 2, name: "Outlet Selatan" }],
      }),
      profile,
    })
    expect(row).toMatchObject({
      id: "4",
      apiId: 4,
      name: "Budi Santoso",
      email: "budi@contoh.id",
      outletId: "2",
      role: "supervisor",
      scopeOutletIds: ["2"],
      account: "active",
      membershipId: 40,
    })
  })

  it("reads a pending invitation as the invited tab, with its email", () => {
    const row = adaptRosterRow({
      accessStatus: "pending",
      invitation: invitation(),
      member: undefined,
      profile,
    })
    expect(row.account).toBe("invited")
    expect(row.email).toBe("baru@contoh.id")
    expect(row.invitationId).toBe(90)
    expect(row.expiresAt).toBe("2026-12-05T01:00:00+00:00")
    expect(row.membershipId).toBeUndefined()
  })

  it("reads an expired invitation as the expired status", () => {
    const row = adaptRosterRow({
      accessStatus: "expired",
      invitation: invitation({ id: 91, status: "expired" }),
      member: undefined,
      profile,
    })
    expect(row.account).toBe("expired")
    expect(row.invitationId).toBe(91)
  })

  it("keeps a revoked membership out of every tab as unlinked", () => {
    const row = adaptRosterRow({
      accessStatus: "revoked",
      invitation: undefined,
      member: member({ status: "revoked" }),
      profile,
    })
    expect(row.account).toBe("none")
    expect(row.accessRevoked).toBe(true)
    expect(row.membershipId).toBeUndefined()
  })

  it("falls back to none when the profile has no account or invitation", () => {
    const row = adaptRosterRow({
      accessStatus: "none",
      invitation: undefined,
      member: undefined,
      profile,
    })
    expect(row.account).toBe("none")
    expect(row.email).toBeNull()
  })

  it("treats a deactivated member as the Nonaktif tab", () => {
    const row = adaptRosterRow({
      accessStatus: "deactivated",
      invitation: undefined,
      member: member({ status: "deactivated" }),
      profile,
    })
    expect(row.account).toBe("deactivated")
  })

  it("joins the full roster and keeps profile order", () => {
    const second: ProfileRaw = { ...profile, id: 5, name: "Citra" }
    const roster = adaptRoster([profile, second], {
      members: [member()],
      invitations: [invitation({ employee: { id: 5, name: "Citra" } })],
      employees: [
        { id: 4, name: "Budi Santoso", access_status: "active" },
        { id: 5, name: "Citra", access_status: "pending" },
      ],
    })
    expect(roster.map((row) => row.name)).toEqual(["Budi Santoso", "Citra"])
    expect(roster.map((row) => row.account)).toEqual(["active", "invited"])
  })

  it("prefers the newest pending invitation per employee", () => {
    const latest = latestInvitationByEmployee([
      invitation({ id: 5 }),
      invitation({ id: 9 }),
      invitation({ id: 12, status: "accepted" }),
    ])
    expect(latest.get(4)?.id).toBe(9)
  })

  it("lists accounts without a profile as linkable loose members", () => {
    const loose = adaptLooseMembers({
      members: [
        member(),
        member({
          id: 77,
          name: "Lepas",
          employee: null,
          email: "lepas@contoh.id",
        }),
        member({ id: 78, name: "Dicabut", employee: null, status: "revoked" }),
      ],
    })
    expect(loose).toEqual([
      { id: 77, name: "Lepas", email: "lepas@contoh.id", roles: ["employee"] },
    ])
  })

  it("maps organization outlets with their API id and business unit", () => {
    const outlets = adaptOrganizationOutlets({
      outlets: [
        {
          id: 3,
          name: "Outlet Timur",
          address: null,
          business_unit_id: 2,
          employee_count: 5,
        },
      ],
    })
    expect(outlets).toEqual([
      { id: "3", apiId: 3, name: "Outlet Timur", businessUnitId: 2 },
    ])
  })

  it("keeps the active reset id so production can revoke the link", () => {
    const snapshot = buildSnapshot(
      {
        members: [
          member({
            active_password_reset: {
              id: 77,
              created_at: "2026-11-28T00:30:00+00:00",
              expires_at: "2026-11-28T01:00:00+00:00",
            },
          }),
        ],
        invitations: [],
        employees: [{ id: 4, name: "Budi Santoso", access_status: "active" }],
        outlets: [],
      },
      { employees: [profile] },
      {
        tenant: { id: 1, name: "Kopi Contoh" },
        roles: ["owner"],
        business_units: [],
        outlets: [],
        employee_count: 1,
      }
    )
    expect(snapshot.resetsByEmployee["4"]).toEqual({
      resetId: 77,
      expiresAt: "2026-11-28T01:00:00+00:00",
    })
  })

  it("formats the WIB calendar day, not the UTC one", () => {
    // 2026-11-28T18:30Z is already 29 Nov in WIB (UTC+7).
    const instant = new Date("2026-11-28T18:30:00Z")
    expect(isoDateWib(instant)).toBe("2026-11-29")
    expect(monthKeyWib(instant)).toBe("2026-11")
  })
})
