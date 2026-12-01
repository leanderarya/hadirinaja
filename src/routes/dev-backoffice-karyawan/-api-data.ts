/**
 * Production implementation of the Karyawan data boundary. It reads
 * `/management/access`, `/management/employees` and `/management/organization`
 * and maps them through the pure adapters in `-adapter.ts`. Every mutation
 * sends exactly the API contract and surfaces the server's own error message.
 * Nothing here sends email: links are returned as tokens for the UI to copy.
 */
import { ApiError, apiRequest } from "@/lib/api"
import { emailChangeLink as buildEmailChangeLink } from "@/lib/email-change-link"
import { invitationLink } from "@/lib/invitation-link"
import { passwordResetLink } from "@/lib/password-reset-link"
import {
  type AccessEmployeeRaw,
  type AccessMemberRaw,
  adaptEmployee,
  adaptLooseMembers,
  adaptOrganizationOutlets,
  adaptRoster,
  adaptRosterRow,
  type InvitationRaw,
  isoDateWib,
  monthKeyWib,
  type OrganizationOutletRaw,
  type ProfileRaw,
} from "./-adapter"
import type {
  AccessClient,
  DeletionPreview,
  EmailLinkView,
  KaryawanDataSource,
  KaryawanSnapshot,
  MutationFailure,
  MutationResult,
  NewEmployeeInput,
  ProfileDeletionPreview,
  ResetView,
} from "./-data"
import type {
  Employee,
  EmployeeDraft,
  KaryawanOutlet,
  MonthSummary,
} from "./-types"

export type AccessResponse = {
  members: AccessMemberRaw[]
  invitations: InvitationRaw[]
  employees: AccessEmployeeRaw[]
  outlets: Array<{
    id: number
    name: string
    business_unit_name: string | null
  }>
}

export type EmployeesResponse = { employees: ProfileRaw[] }

export type OrganizationResponse = {
  tenant: { id: number; name: string }
  roles: Array<"owner" | "supervisor" | "employee">
  business_units: Array<{ id: number; name: string }>
  outlets: OrganizationOutletRaw[]
  employee_count: number
}

type EmployeeResponse = { employee: ProfileRaw }

type SummaryResponse = {
  employee_id: number
  month: string
  last_attendance_at: string | null
  days_present: number
  worked_minutes: number
}

type InvitationIssuedResponse = {
  invitation: InvitationRaw
  activation_token: string
}

type EmailChangeIssuedResponse = {
  token: string
  link_id: number
  expires_at: string
  email_masked: string
}

type ResetIssuedResponse = {
  reset_token: string
  reset_id: number
  email: string
  expires_at: string
  role_unchanged: true
}

function toFailure(caught: unknown, fallback: string): MutationFailure {
  if (caught instanceof ApiError)
    return {
      ok: false,
      status: caught.status,
      message: caught.message,
      errors: caught.errors ?? {},
    }
  return {
    ok: false,
    status: 0,
    message: caught instanceof Error ? caught.message : fallback,
    errors: {},
  }
}

async function call<T>(
  path: string,
  options: Parameters<typeof apiRequest>[1],
  fallback: string
): Promise<MutationResult<T>> {
  try {
    return { ok: true, body: await apiRequest<T>(path, options) }
  } catch (caught) {
    return toFailure(caught, fallback)
  }
}

function noMembership(): MutationFailure {
  return {
    ok: false,
    status: 422,
    message: "Akun ini belum terhubung ke keanggotaan.",
    errors: {},
  }
}

/**
 * The profile PUT needs the full body: `name`, `business_unit_id`, `outlet_id`
 * and `effective_from`. Unchanged fields are filled from the current data; the
 * placement date defaults to today WIB because the API never returns it.
 */
export function profilePutBody(
  employee: Employee,
  draft: EmployeeDraft,
  outlets: readonly KaryawanOutlet[]
) {
  const outlet =
    outlets.find(({ id }) => id === draft.outletId) ??
    outlets.find(({ id }) => id === employee.outletId)
  return {
    name: draft.name.trim(),
    business_unit_id: outlet?.businessUnitId ?? 0,
    outlet_id: outlet?.apiId ?? 0,
    effective_from: isoDateWib(new Date()),
  }
}

/** Joins the three reads into the snapshot the workspace renders. */
export function buildSnapshot(
  access: AccessResponse,
  employees: EmployeesResponse,
  organization: OrganizationResponse
): KaryawanSnapshot {
  const roster = adaptRoster(employees.employees, access)
  const resetsByEmployee: Record<string, ResetView> = {}
  const emailLinksByEmployee: Record<string, EmailLinkView> = {}
  for (const member of access.members) {
    const employeeId = member.employee ? String(member.employee.id) : null
    if (!employeeId) continue
    if (member.active_password_reset)
      resetsByEmployee[employeeId] = {
        resetId: member.active_password_reset.id,
        expiresAt: member.active_password_reset.expires_at,
      }
    if (member.email_change_link)
      emailLinksByEmployee[employeeId] = {
        id: member.email_change_link.id,
        status: "active",
        expiresAt: member.email_change_link.expires_at,
      }
  }
  return {
    tenantName: organization.tenant.name,
    outlets: adaptOrganizationOutlets(organization),
    employees: roster,
    looseMembers: adaptLooseMembers(access),
    resetsByEmployee,
    emailLinksByEmployee,
  }
}

export function createApiDataSource(): KaryawanDataSource {
  let outletsCache: KaryawanOutlet[] | null = null

  async function outlets() {
    if (outletsCache) return outletsCache
    const organization = await apiRequest<OrganizationResponse>(
      "/management/organization"
    )
    outletsCache = adaptOrganizationOutlets(organization)
    return outletsCache
  }

  function accessClient(employee: Employee): AccessClient {
    const memberId = employee.membershipId
    const invitationId = employee.invitationId
    return {
      changeRole: async (payload) =>
        memberId === undefined
          ? noMembership()
          : call(
              `/management/access/members/${memberId}/role`,
              {
                method: "PUT",
                body: {
                  role: payload.role,
                  ...(payload.role === "employee"
                    ? { employee_id: employee.apiId }
                    : {}),
                  ...(payload.role === "supervisor"
                    ? { outlet_ids: payload.outlet_ids ?? [] }
                    : {}),
                  reason: payload.reason,
                  password: payload.password,
                },
              },
              "Peran belum dapat diubah."
            ),
      replaceScope: async (payload) =>
        memberId === undefined
          ? noMembership()
          : call(
              `/management/access/members/${memberId}/outlet-scope`,
              { method: "PUT", body: { outlet_ids: payload.outlet_ids } },
              "Outlet Supervisor belum dapat disimpan."
            ),
      createInvitation: async (email, role) =>
        call<InvitationIssuedResponse>(
          "/management/access/invitations",
          {
            method: "POST",
            body: {
              email: email.trim().toLowerCase(),
              role,
              ...(role === "employee"
                ? { employee_id: employee.apiId }
                : { outlet_ids: employee.scopeOutletIds.map(Number) }),
            },
          },
          "Tautan undangan belum dapat dibuat."
        ).then((result) =>
          result.ok
            ? {
                ok: true as const,
                body: {
                  email: result.body.invitation.email,
                  activationToken: result.body.activation_token,
                },
              }
            : result
        ),
      setActive: async (isActive) =>
        memberId === undefined
          ? noMembership()
          : call(
              `/management/access/members/${memberId}`,
              { method: "PATCH", body: { is_active: isActive } },
              isActive
                ? "Akses belum dapat diaktifkan kembali."
                : "Akses belum dapat dinonaktifkan."
            ),
      reissue: async (payload) =>
        invitationId === undefined
          ? noMembership()
          : call<InvitationIssuedResponse>(
              `/management/access/invitations/${invitationId}/reissue`,
              {
                method: "POST",
                body: payload.email ? { email: payload.email } : {},
              },
              "Undangan belum dapat diterbitkan ulang."
            ).then((result) =>
              result.ok
                ? {
                    ok: true as const,
                    body: {
                      email: result.body.invitation.email,
                      activationToken: result.body.activation_token,
                    },
                  }
                : result
            ),
      issueEmailChangeLink: async (password) =>
        memberId === undefined
          ? noMembership()
          : call<EmailChangeIssuedResponse>(
              `/management/access/members/${memberId}/email-change-link`,
              { method: "POST", body: { password } },
              "Tautan ubah email belum dapat dibuat."
            ).then((result) =>
              result.ok
                ? {
                    ok: true as const,
                    body: {
                      token: result.body.token,
                      linkId: result.body.link_id,
                      expiresAt: result.body.expires_at,
                      emailMasked: result.body.email_masked,
                    },
                  }
                : result
            ),
      revokeEmailChangeLink: async (link) =>
        call(
          `/management/access/email-change-links/${link.id}/revoke`,
          { method: "POST" },
          "Tautan ubah email belum dapat dicabut."
        ),
      copyEmailChangeLink: async (url) => {
        try {
          await navigator.clipboard?.writeText(url)
          return true
        } catch {
          return false
        }
      },
      cancelInvitation: async () =>
        invitationId === undefined
          ? noMembership()
          : call(
              `/management/access/invitations/${invitationId}/cancel`,
              { method: "POST" },
              "Undangan belum dapat dibatalkan."
            ),
      revokeMember: async () =>
        memberId === undefined
          ? noMembership()
          : call(
              `/management/access/members/${memberId}`,
              { method: "DELETE" },
              "Akses belum dapat dicabut."
            ),
      issueReset: async (password) =>
        memberId === undefined
          ? noMembership()
          : call<ResetIssuedResponse>(
              `/management/access/members/${memberId}/password-reset`,
              { method: "POST", body: { password } },
              "Tautan reset belum dapat dibuat."
            ).then((result) =>
              result.ok
                ? {
                    ok: true as const,
                    body: {
                      resetToken: result.body.reset_token,
                      resetId: result.body.reset_id,
                      email: result.body.email,
                      expiresAt: result.body.expires_at,
                    },
                  }
                : result
            ),
      revokeReset: async (resetId, password) =>
        call(
          `/management/access/password-resets/${resetId}/revoke`,
          { method: "POST", body: { password } },
          "Tautan reset belum dapat dicabut."
        ),
      previewDeletion: async () =>
        memberId === undefined
          ? noMembership()
          : call<DeletionPreview>(
              `/management/access/members/${memberId}/permanent-deletion`,
              { method: "GET" },
              "Pemeriksaan data belum dapat dimuat."
            ),
      deletePermanently: async (payload) =>
        memberId === undefined
          ? noMembership()
          : call(
              `/management/access/members/${memberId}/permanent-deletion`,
              {
                method: "DELETE",
                body: {
                  confirmation_email: payload.confirmation_email,
                  ...(payload.employee_id === undefined ||
                  payload.employee_id === null
                    ? {}
                    : { employee_id: payload.employee_id }),
                  reason: payload.reason,
                  password: payload.password,
                },
              },
              "Akun belum dapat dihapus permanen."
            ),
      link: async (memberIdToLink) =>
        call(
          `/management/access/members/${memberIdToLink}/employee-link`,
          { method: "POST", body: { employee_id: employee.apiId } },
          "Akun belum dapat dihubungkan ke profil."
        ),
      unlink: async () =>
        memberId === undefined
          ? noMembership()
          : call(
              `/management/access/members/${memberId}/employee-link`,
              { method: "DELETE" },
              "Akun belum dapat dilepas dari profil."
            ),
    }
  }

  return {
    previewProfile: (employee) =>
      call<ProfileDeletionPreview>(
        `/management/employees/${employee.apiId}/deletion-preview`,
        { method: "GET" },
        "Pemeriksaan riwayat belum dapat dimuat."
      ),
    deleteProfile: (employee) =>
      call(
        `/management/employees/${employee.apiId}`,
        { method: "DELETE" },
        "Karyawan belum dapat dihapus."
      ),
    deleteIdentity: (employee, confirmName) =>
      call(
        `/management/employees/${employee.apiId}/delete-identity`,
        { method: "POST", body: { confirm_name: confirmName } },
        "Identitas karyawan belum dapat dihapus."
      ),
    archiveProfile: (employee) =>
      call(
        `/management/employees/${employee.apiId}/archive`,
        { method: "POST" },
        "Karyawan belum dapat diarsipkan."
      ),
    restoreProfile: (employee) =>
      call(
        `/management/employees/${employee.apiId}/restore`,
        { method: "POST" },
        "Karyawan belum dapat dipulihkan."
      ),
    loadArchived: async () => {
      try {
        const [access, profiles] = await Promise.all([
          apiRequest<AccessResponse>("/management/access"),
          apiRequest<EmployeesResponse>(
            "/management/employees?status=archived"
          ),
        ])
        return { ok: true, body: adaptRoster(profiles.employees, access) }
      } catch (caught) {
        return toFailure(caught, "Arsip karyawan belum dapat dimuat.")
      }
    },
    capabilities: {
      phone: false,
      bulk: false,
      deactivateReason: false,
      knowsEffectiveFrom: false,
      emailSending: false,
      // The server is the authority; no client-side guard text in production.
      roleGuard: () => null,
      canIssueEmailChangeLink: (employee, viewerRole) =>
        employee.account === "active" &&
        (viewerRole === "supervisor" ? employee.role === "employee" : true),
    },
    now: () => new Date(),
    todayDate: () => isoDateWib(new Date()),
    activationUrl: (token) =>
      typeof window === "undefined"
        ? null
        : invitationLink(window.location.origin, token),
    resetUrl: (token) =>
      typeof window === "undefined"
        ? null
        : passwordResetLink(window.location.origin, token),
    emailChangeUrl: (token) =>
      typeof window === "undefined"
        ? null
        : buildEmailChangeLink(window.location.origin, token),
    rekapHref: (employee) => `/rekap?employee=${employee.apiId}`,
    load: async () => {
      try {
        const [access, employees, organization] = await Promise.all([
          apiRequest<AccessResponse>("/management/access"),
          apiRequest<EmployeesResponse>("/management/employees"),
          apiRequest<OrganizationResponse>("/management/organization"),
        ])
        return {
          ok: true,
          body: buildSnapshot(access, employees, organization),
        }
      } catch (caught) {
        return toFailure(caught, "Data karyawan belum dapat dimuat.")
      }
    },
    monthSummary: async (employee) =>
      call<SummaryResponse>(
        `/management/employees/${employee.apiId}/summary?month=${monthKeyWib(new Date())}`,
        { method: "GET" },
        "Ringkasan presensi belum dapat dimuat."
      ).then(
        (result): MutationResult<MonthSummary> =>
          result.ok
            ? {
                ok: true,
                body: {
                  lastAttendanceAt: result.body.last_attendance_at,
                  daysPresent: result.body.days_present,
                  workedMinutes: result.body.worked_minutes,
                },
              }
            : result
      ),
    createEmployee: async (input: NewEmployeeInput) => {
      const list = await outlets()
      const outlet = list.find(({ id }) => id === input.outletId)
      const created = await call<EmployeeResponse>(
        "/management/employees",
        {
          method: "POST",
          body: {
            name: input.name.trim(),
            outlet_id: outlet?.apiId ?? 0,
            effective_from: isoDateWib(new Date()),
          },
        },
        "Karyawan belum dapat ditambahkan."
      )
      if (!created.ok) return created
      const employee = adaptEmployee(created.body.employee)
      if (!input.sendInvite || !input.email.trim())
        return { ok: true, body: employee }
      const invitation = await call<InvitationIssuedResponse>(
        "/management/access/invitations",
        {
          method: "POST",
          body: {
            email: input.email.trim().toLowerCase(),
            role: input.role,
            ...(input.role === "employee"
              ? { employee_id: employee.apiId }
              : { outlet_ids: input.scopeOutletIds.map(Number) }),
          },
        },
        "Profil tersimpan, undangan belum dapat dibuat."
      )
      if (!invitation.ok) return invitation
      return {
        ok: true,
        body: {
          ...employee,
          email: invitation.body.invitation.email,
          account: "invited",
          invitationId: invitation.body.invitation.id,
          expiresAt: invitation.body.invitation.expires_at,
          // Shown once, right after the sheet closes: the roster refetch
          // never carries the token back, so the workspace must keep it.
          activationToken: invitation.body.activation_token,
        },
      }
    },
    updateProfile: async (employee, draft) => {
      const list = await outlets()
      return call<EmployeeResponse>(
        `/management/employees/${employee.apiId}`,
        { method: "PUT", body: profilePutBody(employee, draft, list) },
        "Perubahan profil belum dapat disimpan."
      ).then(
        (result): MutationResult<Employee> =>
          result.ok
            ? { ok: true, body: adaptEmployee(result.body.employee) }
            : result
      )
    },
    reissueInvitation: async (employee, email) =>
      employee.invitationId === undefined
        ? noMembership()
        : call<InvitationIssuedResponse>(
            `/management/access/invitations/${employee.invitationId}/reissue`,
            { method: "POST", body: email ? { email } : {} },
            "Undangan belum dapat diterbitkan ulang."
          ).then((result) =>
            result.ok
              ? {
                  ok: true as const,
                  body: {
                    email: result.body.invitation.email,
                    activationToken: result.body.activation_token,
                  },
                }
              : result
          ),
    accessClient,
  }
}

// Re-exported so tests can build one row without the full snapshot.
export { adaptRosterRow }
