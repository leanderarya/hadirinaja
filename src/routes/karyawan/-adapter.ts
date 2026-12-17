/**
 * Pure adapters from the real API shapes to the Karyawan view models. One
 * function per entity, no React, no fetch — so the join rules that decide
 * "which tab does this person fall in" are unit-tested in one place.
 */
import type { Employee, KaryawanOutlet, Role } from "./-types"

/** `/management/access` member row (AccessManagementController@index). */
export type AccessMemberRaw = {
  id: number
  name: string
  email: string
  active_password_reset: {
    id: number
    created_at: string
    expires_at: string
  } | null
  email_change_link: {
    id: number
    expires_at: string
    issued_by: { id: number; name: string }
  } | null
  roles: Role[]
  status: "active" | "deactivated" | "revoked"
  employee: { id: number; name: string } | null
  outlets: Array<{ id: number; name: string }>
}

/** `/management/access` invitation row. */
export type InvitationRaw = {
  id: number
  email: string
  role: "employee" | "supervisor"
  status: "pending" | "expired" | "accepted" | "revoked"
  employee: { id: number; name: string } | null
  outlets: Array<{ id: number; name: string }>
  invited_by: string | null
  expires_at: string
}

/** `/management/access` employee row: the backend's own join result. */
export type AccessEmployeeRaw = {
  id: number
  name: string
  access_status: string
}

/** `/management/employees` profile row. */
export type ProfileRaw = {
  id: number
  name: string
  business_unit_id: number | null
  business_unit_name: string | null
  outlet_id: number | null
  outlet_name: string | null
  archived_at?: string | null
}

export type OrganizationOutletRaw = {
  id: number
  name: string
  address: string | null
  business_unit_id: number
  employee_count: number
}

const WIB = "Asia/Jakarta"

const WIB_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: WIB,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/** `YYYY-MM-DD` in the WIB calendar, never the server's UTC day. */
export function isoDateWib(date: Date): string {
  return WIB_DATE.format(date)
}

/** `YYYY-MM` in the WIB calendar. */
export function monthKeyWib(date: Date): string {
  return isoDateWib(date).slice(0, 7)
}

export function adaptOrganizationOutlets(organization: {
  outlets: OrganizationOutletRaw[]
}): KaryawanOutlet[] {
  return organization.outlets.map((outlet) => ({
    id: String(outlet.id),
    apiId: outlet.id,
    name: outlet.name,
    businessUnitId: outlet.business_unit_id,
  }))
}

/** Highest id wins: the API lists invitations newest first. */
export function latestInvitationByEmployee(
  invitations: InvitationRaw[]
): Map<number, InvitationRaw> {
  const latest = new Map<number, InvitationRaw>()
  for (const invitation of invitations) {
    if (!invitation.employee) continue
    if (invitation.status !== "pending" && invitation.status !== "expired")
      continue
    const current = latest.get(invitation.employee.id)
    if (!current || invitation.id > current.id)
      latest.set(invitation.employee.id, invitation)
  }
  return latest
}

export function adaptEmployee(profile: ProfileRaw): Employee {
  return {
    id: String(profile.id),
    apiId: profile.id,
    name: profile.name,
    archivedAt: profile.archived_at,
    email: null,
    phone: null,
    outletId: profile.outlet_id === null ? "" : String(profile.outlet_id),
    effectiveFrom: "",
    role: "employee",
    scopeOutletIds: [],
    account: "none",
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
  }
}

function roleOf(roles: Role[]): Role {
  if (roles.includes("owner")) return "owner"
  if (roles.includes("supervisor")) return "supervisor"
  return "employee"
}

/** One profile joined with its account and any pending invitation. */
export function adaptRosterRow({
  accessStatus,
  invitation,
  member,
  profile,
}: {
  accessStatus: string | undefined
  invitation: InvitationRaw | undefined
  member: AccessMemberRaw | undefined
  profile: ProfileRaw
}): Employee {
  const base = adaptEmployee(profile)

  const revoked = member?.status === "revoked"
  const hasAccount =
    Boolean(member) &&
    (member?.status === "active" || member?.status === "deactivated")
  const account: Employee["account"] = revoked
    ? "none"
    : hasAccount
      ? (member?.status as "active" | "deactivated")
      : accessStatus === "pending"
        ? "invited"
        : accessStatus === "expired"
          ? "expired"
          : accessStatus === "active"
            ? "active"
            : accessStatus === "deactivated"
              ? "deactivated"
              : "none"

  const pending = invitation ? accessStatus !== "active" : false

  return {
    ...base,
    email: member?.email ?? (pending ? invitation?.email : undefined) ?? null,
    role: member ? roleOf(member.roles) : "employee",
    scopeOutletIds: member ? member.outlets.map(({ id }) => String(id)) : [],
    account,
    ...(hasAccount && member
      ? {
          membershipId: member.id,
          role: roleOf(member.roles),
          scopeOutletIds: member.outlets.map(({ id }) => String(id)),
        }
      : {}),
    ...(revoked ? { accessRevoked: true } : {}),
    ...(pending && invitation
      ? {
          invitationId: invitation.id,
          invitedAt: undefined,
          expiresAt: invitation.expires_at,
          email: invitation.email,
        }
      : {}),
  }
}

/** Joins `/management/employees` with `/management/access` into one roster. */
export function adaptRoster(
  profiles: ProfileRaw[],
  access: {
    members: AccessMemberRaw[]
    invitations: InvitationRaw[]
    employees: AccessEmployeeRaw[]
  }
): Employee[] {
  const memberByEmployee = new Map<number, AccessMemberRaw>()
  for (const member of access.members) {
    if (member.employee) memberByEmployee.set(member.employee.id, member)
  }
  const invitations = latestInvitationByEmployee(access.invitations)
  const statusByEmployee = new Map(
    access.employees.map((employee) => [employee.id, employee.access_status])
  )

  return profiles.map((profile) =>
    adaptRosterRow({
      accessStatus: statusByEmployee.get(profile.id),
      invitation: invitations.get(profile.id),
      member: memberByEmployee.get(profile.id),
      profile,
    })
  )
}

/** Accounts without a profile: the options of the "Hubungkan akun" dialog. */
export function adaptLooseMembers(access: {
  members: AccessMemberRaw[]
}): Array<{ id: number; name: string; email: string; roles: Role[] }> {
  return access.members
    .filter((member) => !member.employee && member.status !== "revoked")
    .map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      roles: member.roles,
    }))
}
