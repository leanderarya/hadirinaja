/**
 * Offline fixture of the `/api/v1/management/access*` endpoints used by the
 * Karyawan "Akun & akses" section. Request bodies and response bodies mirror
 * backend/app/Http/Controllers/Api/V1/{AccessManagement,MemberAdministration,
 * OwnerPasswordReset}Controller.php and their services (read-only check).
 * Nothing here talks to a network; every call is a pure state transition.
 */
import type { PreviewEmailChangeLink } from "@/components/backoffice/preview-store"
import {
  EMAIL_CHANGE_LINK_EXPIRES_AT,
  EMAIL_PATTERN,
  fixtureToken,
  NOW,
  outletName,
  SUPERVISOR_OUTLET_IDS,
} from "./-fixture"
import type { Employee, Role } from "./-types"

/** The Owner viewing the preview (Pemilik Contoh). */
export const CURRENT_EMPLOYEE_ID = "emp-01"
/** Fixture rule: this Owner password is rejected like a wrong password. */
export const FIXTURE_WRONG_PASSWORD = "salah"
/** `access.password_reset_expiration_minutes` default (server clamps 5–120). */
export const RESET_MINUTES = 30
/** [BELUM PASTI] `access.invitation_expiration_hours` default in the service. */
export const INVITATION_HOURS = 24

/** A tenant member whose account is not linked to any employee profile. */
export type LooseMember = {
  id: number
  name: string
  email: string
  roles: Role[]
  status: "active" | "deactivated"
}

/** Server-side password reset row; the token itself is never stored. */
export type ResetRecord = {
  reset_id: number
  employeeId: string
  expires_at: string
  revoked: boolean
}

export type AccessStore = {
  employees: Employee[]
  looseMembers: LooseMember[]
  resets: ResetRecord[]
  sequence: number
}

/** Laravel error body: { message, errors: { field: [message] } }. */
export type ApiFailure = {
  message: string
  errors: Record<string, string[]>
}

export type FailureStatus = 403 | 404 | 422

export type ApiResult<T> =
  | { ok: true; status: 200 | 201; body: T; store: AccessStore }
  | { ok: false; status: FailureStatus; body: ApiFailure }

/** GET /access invitation shape. */
export type InvitationData = {
  id: number
  email: string
  role: Exclude<Role, "owner">
  status: "pending" | "expired"
  employee: { id: number; name: string } | null
  outlets: { id: number; name: string }[]
  invited_by: string
  expires_at: string
}

export type IssuedInvitation = {
  invitation: InvitationData
  activation_token: string
}

export type IssuedReset = {
  reset_token: string
  reset_id: number
  email: string
  expires_at: string
  role_unchanged: true
}

export type DeletionPreview = {
  can_delete: boolean
  blockers: Record<string, number>
  employee_id: number | null
  global_login_preserved: true
}

/** Owner-confirmed mutations carry the Owner password and a reason. */
type Confirmation = { password: string; reason: string }

export type RolePayload = Confirmation & {
  role: Role
  employee_id?: number
  outlet_ids?: number[]
}

export type DeletePayload = Confirmation & {
  confirmation_email: string
  employee_id?: number | null
}

/** Numeric outlet ids as the API sends them. */
export const OUTLET_API_IDS: Record<string, number> = {
  utara: 1,
  selatan: 2,
  timur: 3,
}

export function outletApiId(id: string) {
  return OUTLET_API_IDS[id] ?? 0
}

export function outletFromApiId(id: number) {
  return (
    Object.entries(OUTLET_API_IDS).find(([, value]) => value === id)?.[0] ?? ""
  )
}

/** `employees.id` for a fixture profile ("emp-04" → 4, "new-2" → 1002). */
export function profileApiId(employee: Employee) {
  const digits = Number(employee.id.replace(/\D/g, ""))
  return employee.id.startsWith("new-") ? 1000 + digits : digits
}

function fail(
  status: FailureStatus,
  field: string,
  message: string
): { ok: false; status: FailureStatus; body: ApiFailure } {
  return {
    ok: false,
    status,
    body: { message, errors: { [field]: [message] } },
  }
}

function ok<T>(
  store: AccessStore,
  body: T,
  status: 200 | 201 = 200
): ApiResult<T> {
  return { ok: true, status, body, store }
}

function patchEmployee(
  store: AccessStore,
  id: string,
  changes: Partial<Employee>
): AccessStore {
  return {
    ...store,
    employees: store.employees.map((employee) =>
      employee.id === id ? { ...employee, ...changes } : employee
    ),
  }
}

function emailInUse(store: AccessStore, exceptId: string, email: string) {
  return (
    store.employees.some(
      (employee) =>
        employee.id !== exceptId &&
        employee.email?.trim().toLowerCase() === email
    ) ||
    store.looseMembers.some(
      (member) => member.email.trim().toLowerCase() === email
    )
  )
}

function find(store: AccessStore, id: string) {
  return store.employees.find((employee) => employee.id === id)
}

function isMember(employee: Employee) {
  return employee.account === "active" || employee.account === "deactivated"
}

function isActiveOwner(employee: Employee) {
  return employee.role === "owner" && employee.account === "active"
}

/** Mirrors `password()` in the services: wrong Owner password → 422. */
function confirmation(payload: Partial<Confirmation>, reason = true) {
  if (!payload.password)
    return fail(422, "password", "The password field is required.")
  if (payload.password === FIXTURE_WRONG_PASSWORD)
    return fail(422, "password", "Password Owner tidak sesuai.")
  if (reason && (payload.reason ?? "").trim().length < 3)
    return fail(
      422,
      "reason",
      "The reason field must be at least 3 characters."
    )
  return null
}

/**
 * Why the role of `target` cannot change, or null. Mirrors `lockTarget()`
 * (no self change) and `anotherOwner()` (keep one active Owner).
 */
export function roleChangeGuard(
  employees: Employee[],
  target: Employee,
  nextRole?: Role
): string | null {
  if (target.id === CURRENT_EMPLOYEE_ID)
    return "Peran dan akses akun Anda sendiri hanya bisa diubah oleh Owner aktif lain."
  if (
    isActiveOwner(target) &&
    nextRole !== "owner" &&
    !employees.some(
      (employee) => employee.id !== target.id && isActiveOwner(employee)
    )
  )
    return "Organisasi harus tetap memiliki Owner aktif."
  return null
}

/** PUT /access/members/{m}/role → { updated: true } */
export function changeRole(
  store: AccessStore,
  id: string,
  payload: RolePayload
): ApiResult<{ updated: true }> {
  const target = find(store, id)
  if (!target || !isMember(target)) return fail(404, "membership", "Not found.")
  const denied = confirmation(payload)
  if (denied) return denied
  const guard = roleChangeGuard(store.employees, target, payload.role)
  if (guard) return fail(422, "membership", guard)
  if (target.account !== "active")
    return fail(
      422,
      "reactivate",
      "Konfirmasi pengaktifan kembali akses diperlukan."
    )
  if (
    payload.role === "employee" &&
    payload.employee_id !== profileApiId(target)
  )
    return fail(
      422,
      "employee_id",
      "The employee id field is required when role is employee."
    )
  const outlets = (payload.outlet_ids ?? [])
    .map(outletFromApiId)
    .filter(Boolean)
  if (payload.role === "supervisor" && outlets.length === 0)
    return fail(
      422,
      "outlet_ids",
      "Pilih Outlet Supervisor dalam organisasi ini."
    )
  return ok(
    patchEmployee(store, id, {
      role: payload.role,
      scopeOutletIds: payload.role === "supervisor" ? outlets : [],
      pendingEmailInvite: undefined,
    }),
    { updated: true }
  )
}

/** PUT /access/members/{m}/outlet-scope { outlet_ids } → { updated: true } */
export function replaceSupervisorScope(
  store: AccessStore,
  id: string,
  payload: { outlet_ids: number[] }
): ApiResult<{ updated: true }> {
  const target = find(store, id)
  if (!target || !isMember(target)) return fail(404, "membership", "Not found.")
  if (target.role !== "supervisor")
    return fail(
      422,
      "membership",
      "Hanya Supervisor yang memiliki cakupan Outlet."
    )
  const outlets = payload.outlet_ids.map(outletFromApiId).filter(Boolean)
  if (outlets.length === 0)
    return fail(
      422,
      "outlet_ids",
      "Pilih satu atau lebih Outlet yang valid di tenant ini."
    )
  return ok(patchEmployee(store, id, { scopeOutletIds: outlets }), {
    updated: true,
  })
}

/** PATCH /access/members/{m} { is_active } → { updated: true } */
export function setMemberActive(
  store: AccessStore,
  id: string,
  payload: { is_active: boolean }
): ApiResult<{ updated: true }> {
  const target = find(store, id)
  if (!target || !isMember(target)) return fail(404, "membership", "Not found.")
  if (target.id === CURRENT_EMPLOYEE_ID)
    return fail(
      422,
      "membership",
      "Owner tidak dapat menonaktifkan aksesnya sendiri."
    )
  if (!payload.is_active && roleChangeGuard(store.employees, target))
    return fail(
      422,
      "membership",
      "Tenant harus mempertahankan setidaknya satu Owner aktif."
    )
  return ok(
    patchEmployee(store, id, {
      account: payload.is_active ? "active" : "deactivated",
      activationToken: undefined,
      ...(payload.is_active ? { deactivatedReason: undefined } : {}),
    }),
    { updated: true }
  )
}

/** DELETE /access/members/{m} → { revoked: true } (roles, scope, link removed). */
export function revokeMember(
  store: AccessStore,
  id: string
): ApiResult<{ revoked: true }> {
  const target = find(store, id)
  if (!target || !isMember(target)) return fail(404, "membership", "Not found.")
  if (target.id === CURRENT_EMPLOYEE_ID)
    return fail(
      422,
      "membership",
      "Owner tidak dapat mencabut aksesnya sendiri."
    )
  if (roleChangeGuard(store.employees, target))
    return fail(
      422,
      "membership",
      "Tenant harus mempertahankan setidaknya satu Owner aktif."
    )
  return ok(
    patchEmployee(store, id, {
      account: "none",
      accessRevoked: true,
      role: "employee",
      scopeOutletIds: [],
      membershipId: undefined,
      activeSince: undefined,
      deactivatedReason: undefined,
      pendingEmailInvite: undefined,
    }),
    { revoked: true }
  )
}

function invitationData(
  employee: Employee,
  email: string,
  invitationId: number,
  expiresAt: string
): InvitationData {
  return {
    id: invitationId,
    email,
    role: employee.role === "supervisor" ? "supervisor" : "employee",
    status: new Date(expiresAt) <= NOW ? "expired" : "pending",
    employee:
      employee.role === "supervisor"
        ? null
        : { id: profileApiId(employee), name: employee.name },
    outlets:
      employee.role === "supervisor"
        ? employee.scopeOutletIds.map((outlet) => ({
            id: outletApiId(outlet),
            name: outlet,
          }))
        : [],
    invited_by: "Pemilik Contoh",
    expires_at: expiresAt,
  }
}

function freshInvite(store: AccessStore, employee: Employee) {
  const sequence = store.sequence + 1
  return {
    sequence,
    invitationId: 300 + sequence,
    token: fixtureToken(`${employee.id}-${sequence}`),
    invitedAt: NOW.toISOString(),
    expiresAt: new Date(
      NOW.getTime() + INVITATION_HOURS * 3_600_000
    ).toISOString(),
  }
}

/**
 * POST /access/invitations/{id}/reissue { email? } → { invitation, activation_token }.
 * A different email is allowed only for Karyawan invitations.
 */
export function reissueInvitation(
  store: AccessStore,
  id: string,
  payload: { email?: string } = {}
): ApiResult<IssuedInvitation> {
  const target = find(store, id)
  if (!target || (target.account !== "invited" && target.account !== "expired"))
    return fail(
      422,
      "invitation",
      "Only a pending or expired, unused invitation can be regenerated."
    )
  const email = payload.email?.trim().toLowerCase() || target.email || ""
  const currentEmail = target.email?.trim().toLowerCase() ?? ""
  if (!EMAIL_PATTERN.test(email))
    return fail(422, "email", "Tulis alamat email yang valid.")
  if (email !== currentEmail && target.role !== "employee")
    return fail(
      422,
      "email",
      "Only an unactivated Employee invitation can change its login email."
    )
  if (email !== currentEmail && emailInUse(store, id, email))
    return fail(422, "email", "Email sudah digunakan akun lain.")
  const fresh = freshInvite(store, target)
  const next = patchEmployee({ ...store, sequence: fresh.sequence }, id, {
    account: "invited",
    email,
    invitationId:
      email === currentEmail ? target.invitationId : fresh.invitationId,
    invitedAt: fresh.invitedAt,
    expiresAt: fresh.expiresAt,
    activationToken: fresh.token,
  })
  const updated = find(next, id) as Employee
  return ok(next, {
    invitation: invitationData(
      updated,
      email,
      updated.invitationId ?? fresh.invitationId,
      fresh.expiresAt
    ),
    activation_token: fresh.token,
  })
}

export type EmailChangeViewerRole = "owner" | "supervisor"

export type IssuedEmailChangeLink = {
  token: string
  employeeId: string
  employeeName: string
  currentEmail: string
  outletId: string
  outletName: string
  expiresAt: string
}

function passwordFailure(password: string) {
  if (!password)
    return fail(422, "password", "Tulis password Anda untuk melanjutkan.")
  if (password === FIXTURE_WRONG_PASSWORD)
    return fail(422, "password", "Password Anda tidak sesuai.")
  return null
}

/** Fixture-only link issue. It never sends email or contacts an API. */
export function issueActiveMemberEmailChangeLink(
  store: AccessStore,
  id: string,
  payload: {
    password: string
    token: string
    viewerRole: EmailChangeViewerRole
  }
): ApiResult<IssuedEmailChangeLink> {
  const target = find(store, id)
  if (target?.account !== "active")
    return fail(422, "membership", "Tautan hanya bisa dibuat untuk akun aktif.")
  if (target.id === CURRENT_EMPLOYEE_ID)
    return fail(
      422,
      "membership",
      "Anda tidak dapat membuat tautan untuk akun sendiri."
    )
  if (
    payload.viewerRole === "supervisor" &&
    (target.role !== "employee" ||
      !SUPERVISOR_OUTLET_IDS.includes(target.outletId))
  )
    return fail(
      422,
      "role",
      "Supervisor hanya dapat membuat tautan untuk Karyawan di Outlet yang diizinkan."
    )
  const denied = passwordFailure(payload.password)
  if (denied) return denied
  if (!/^[a-f0-9]{64}$/.test(payload.token))
    return fail(422, "token", "Tautan ubah email tidak valid.")
  return ok(store, {
    token: payload.token,
    employeeId: target.id,
    employeeName: target.name,
    currentEmail: target.email ?? "",
    outletId: target.outletId,
    outletName: outletName(target.outletId),
    expiresAt: EMAIL_CHANGE_LINK_EXPIRES_AT,
  })
}

/** Fixture-only link revocation. */
export function revokeActiveMemberEmailChangeLink(
  store: AccessStore,
  link: PreviewEmailChangeLink
): ApiResult<{ revoked: true }> {
  if (link.status !== "active" || Date.parse(link.expiresAt) <= NOW.getTime())
    return fail(422, "token", "Tautan ubah email tidak aktif.")
  return ok(store, { revoked: true })
}

/** Fixture-only submission from the public one-time link. */
export function completeEmailChangeFromLink(
  store: AccessStore,
  link: PreviewEmailChangeLink,
  payload: { email: string; confirmation: string; password: string }
): ApiResult<{ employeeId: string; email: string }> {
  const target = find(store, link.employeeId)
  if (
    link.status !== "active" ||
    Date.parse(link.expiresAt) <= NOW.getTime() ||
    target?.account !== "active" ||
    target.email !== link.currentEmail
  )
    return fail(422, "token", "Tautan ubah email sudah tidak tersedia.")

  const email = payload.email.trim().toLowerCase()
  const confirmationEmail = payload.confirmation.trim().toLowerCase()
  if (!email) return fail(422, "email", "Tulis email baru.")
  if (!EMAIL_PATTERN.test(email))
    return fail(422, "email", "Tulis alamat email yang valid.")
  if (email === target.email?.trim().toLowerCase())
    return fail(422, "email", "Email baru sama dengan email saat ini.")
  if (emailInUse(store, target.id, email))
    return fail(422, "email", "Email sudah digunakan akun lain.")
  if (!confirmationEmail)
    return fail(422, "confirmation", "Konfirmasi email baru.")
  if (confirmationEmail !== email)
    return fail(422, "confirmation", "Konfirmasi email belum sama.")
  const denied = passwordFailure(payload.password)
  if (denied) return denied

  return ok(patchEmployee(store, target.id, { email }), {
    employeeId: target.id,
    email,
  })
}

/** POST /access/invitations/{id}/cancel → { canceled: true } */
export function cancelInvitation(
  store: AccessStore,
  id: string
): ApiResult<{ canceled: true }> {
  const target = find(store, id)
  if (!target || (target.account !== "invited" && target.account !== "expired"))
    return fail(422, "invitation", "The invitation is no longer pending.")
  return ok(
    patchEmployee(store, id, {
      account: "none",
      invitationId: undefined,
      invitedAt: undefined,
      expiresAt: undefined,
      activationToken: undefined,
    }),
    { canceled: true }
  )
}

/**
 * POST /access/invitations { email, role, employee_id | outlet_ids } (201).
 * Used for a profile without account. A Karyawan invitation is rejected while
 * the profile is linked.
 */
export function createInvitation(
  store: AccessStore,
  id: string,
  payload: {
    email: string
    role: Exclude<Role, "owner">
    employee_id?: number
    outlet_ids?: number[]
  }
): ApiResult<IssuedInvitation> {
  const target = find(store, id)
  if (!target) return fail(404, "employee_id", "Not found.")
  const email = payload.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return fail(422, "email", "The email field must be a valid email address.")
  if (payload.role === "employee" && isMember(target))
    return fail(
      422,
      "employee_id",
      "This Employee is already linked to a login account."
    )
  if (
    store.employees.some(
      (employee) =>
        employee.id !== id && employee.email === email && isMember(employee)
    ) ||
    (isMember(target) && target.email === email)
  )
    return fail(
      422,
      "email",
      "This identity already has tenant access or must be reactivated directly."
    )
  const fresh = freshInvite(store, target)
  const base = { ...store, sequence: fresh.sequence }
  if (isMember(target)) {
    // Supervisor: the new account is invited next to the old one.
    const next = patchEmployee(base, id, {
      pendingEmailInvite: {
        invitationId: fresh.invitationId,
        email,
        expiresAt: fresh.expiresAt,
      },
    })
    return ok(
      next,
      {
        invitation: invitationData(
          target,
          email,
          fresh.invitationId,
          fresh.expiresAt
        ),
        activation_token: fresh.token,
      },
      201
    )
  }
  const next = patchEmployee(base, id, {
    account: "invited",
    accessRevoked: undefined,
    email,
    role: payload.role,
    scopeOutletIds:
      payload.role === "supervisor"
        ? (payload.outlet_ids ?? []).map(outletFromApiId).filter(Boolean)
        : [],
    invitationId: fresh.invitationId,
    invitedAt: fresh.invitedAt,
    expiresAt: fresh.expiresAt,
    activationToken: fresh.token,
  })
  return ok(
    next,
    {
      invitation: invitationData(
        find(next, id) as Employee,
        email,
        fresh.invitationId,
        fresh.expiresAt
      ),
      activation_token: fresh.token,
    },
    201
  )
}

/** POST /access/members/{m}/password-reset { password } (201). */
export function issuePasswordReset(
  store: AccessStore,
  id: string,
  payload: { password: string }
): ApiResult<IssuedReset> {
  const target = find(store, id)
  if (!target || !isMember(target)) return fail(404, "membership", "Not found.")
  const denied = confirmation(payload, false)
  if (denied) return denied
  if (target.id === CURRENT_EMPLOYEE_ID)
    return fail(
      422,
      "membership",
      "Gunakan Owner aktif lain untuk reset akun Anda."
    )
  const sequence = store.sequence + 1
  const resetId = 500 + sequence
  const expiresAt = new Date(
    NOW.getTime() + RESET_MINUTES * 60_000
  ).toISOString()
  // Issuing revokes every earlier unused reset for the same account.
  const resets = store.resets.map((reset) =>
    reset.employeeId === id ? { ...reset, revoked: true } : reset
  )
  return ok(
    {
      ...store,
      sequence,
      resets: [
        ...resets,
        {
          reset_id: resetId,
          employeeId: id,
          expires_at: expiresAt,
          revoked: false,
        },
      ],
    },
    {
      reset_token: fixtureToken(`reset-${id}-${sequence}`),
      reset_id: resetId,
      email: target.email ?? "",
      expires_at: expiresAt,
      role_unchanged: true,
    },
    201
  )
}

/** POST /access/password-resets/{reset}/revoke { password } → { revoked: true } */
export function revokePasswordReset(
  store: AccessStore,
  resetId: number,
  payload: { password: string }
): ApiResult<{ revoked: true }> {
  const denied = confirmation(payload, false)
  if (denied) return denied
  const reset = store.resets.find((item) => item.reset_id === resetId)
  if (!reset || reset.revoked)
    return fail(422, "reset", "Tautan reset tidak tersedia.")
  return ok(
    {
      ...store,
      resets: store.resets.map((item) =>
        item.reset_id === resetId ? { ...item, revoked: true } : item
      ),
    },
    { revoked: true }
  )
}

/** The unrevoked reset of an account, if any (shown without its token). */
export function activeReset(store: AccessStore, id: string) {
  return store.resets.find(
    (reset) =>
      reset.employeeId === id &&
      !reset.revoked &&
      new Date(reset.expires_at) > NOW
  )
}

/**
 * Fixture blockers. Real blockers come from every FK into memberships and
 * employees plus audit and invitation history; a profile with attendance
 * always has some. emp-16 has no history and is the deletable example.
 */
const HISTORY_FREE = new Set(["emp-16"])

/** GET /access/members/{m}/permanent-deletion → DeletionPreview */
export function previewDeletion(
  store: AccessStore,
  id: string
): ApiResult<DeletionPreview> {
  const target = find(store, id)
  if (!target || !isMember(target)) return fail(404, "membership", "Not found.")
  const blockers: Record<string, number> = {}
  if (!HISTORY_FREE.has(target.id)) {
    const days = target.monthDays || (target.lastAttendanceAt ? 12 : 0)
    if (days) blockers["attendance_events.employee_id"] = days * 2
    blockers["management_change_events.subject"] = 2
    blockers["tenant_access_invitations.recipient"] = 1
  }
  if (target.id === CURRENT_EMPLOYEE_ID) blockers.self = 1
  if (roleChangeGuard(store.employees, target) && target.role === "owner")
    blockers.last_owner = 1
  return ok(store, {
    can_delete: Object.keys(blockers).length === 0,
    blockers,
    employee_id: target.role === "employee" ? profileApiId(target) : null,
    global_login_preserved: true,
  })
}

/** DELETE /access/members/{m}/permanent-deletion → { deleted, global_login_preserved } */
export function deletePermanently(
  store: AccessStore,
  id: string,
  payload: DeletePayload
): ApiResult<{ deleted: true; global_login_preserved: true }> {
  const target = find(store, id)
  if (!target || !isMember(target)) return fail(404, "membership", "Not found.")
  const denied = confirmation(payload)
  if (denied) return denied
  if (payload.confirmation_email.trim().toLowerCase() !== target.email)
    return fail(
      422,
      "confirmation_email",
      "Ketik email akun yang akan dihapus dari organisasi ini."
    )
  const preview = previewDeletion(store, id)
  if (!preview.ok || !preview.body.can_delete)
    return fail(
      422,
      "history",
      "Tidak dapat dihapus permanen karena masih mempunyai riwayat atau referensi tersimpan. Gunakan nonaktifkan atau cabut akses."
    )
  return ok(
    {
      ...store,
      employees: store.employees.filter((employee) => employee.id !== id),
    },
    { deleted: true, global_login_preserved: true }
  )
}

/** POST /access/members/{m}/employee-link { employee_id } → { linked: true } */
export function linkMemberToEmployee(
  store: AccessStore,
  memberId: number,
  payload: { employee_id: number }
): ApiResult<{ linked: true }> {
  const member = store.looseMembers.find((item) => item.id === memberId)
  const profile = store.employees.find(
    (employee) => profileApiId(employee) === payload.employee_id
  )
  if (!member || !profile) return fail(404, "employee_id", "Not found.")
  if (isMember(profile))
    return fail(
      422,
      "employee_id",
      "This Employee is already linked to a login account."
    )
  return ok(
    {
      ...patchEmployee(store, profile.id, {
        account: member.status,
        accessRevoked: undefined,
        membershipId: member.id,
        email: member.email,
        role: "employee",
        scopeOutletIds: [],
        activeSince: NOW.toISOString().slice(0, 10),
        invitationId: undefined,
        invitedAt: undefined,
        expiresAt: undefined,
        activationToken: undefined,
      }),
      looseMembers: store.looseMembers.filter((item) => item.id !== memberId),
    },
    { linked: true }
  )
}

/** DELETE /access/members/{m}/employee-link → { unlinked: true } */
export function unlinkMemberEmployee(
  store: AccessStore,
  id: string
): ApiResult<{ unlinked: true }> {
  const target = find(store, id)
  if (
    !target ||
    !isMember(target) ||
    target.account !== "active" ||
    !target.membershipId
  )
    return fail(404, "membership", "Not found.")
  return ok(
    {
      ...patchEmployee(store, id, {
        account: "none",
        membershipId: undefined,
        activeSince: undefined,
      }),
      looseMembers: [
        ...store.looseMembers,
        {
          id: target.membershipId,
          name: target.name,
          email: target.email ?? "",
          roles: [target.role],
          status: "active",
        },
      ],
    },
    { unlinked: true }
  )
}

/** Human labels for preview blockers (mirrors -member-administration.tsx). */
export function blockerLabel(reference: string) {
  if (reference.startsWith("management_change_events"))
    return "Riwayat perubahan akses"
  if (reference.startsWith("tenant_access_invitation"))
    return "Riwayat undangan"
  if (reference.startsWith("employee_outlet_assignments"))
    return "Riwayat penempatan"
  if (reference.startsWith("attendance")) return "Riwayat presensi"
  if (/schedule|shift|planner/.test(reference))
    return "Jadwal atau pergantian shift"
  if (reference === "self") return "Akun Anda sendiri"
  if (reference === "last_owner") return "Owner aktif terakhir"
  return "Referensi tersimpan lainnya"
}

/** Accounts in the fixture organisation that are not linked to a profile. */
export const INITIAL_LOOSE_MEMBERS: LooseMember[] = [
  {
    id: 141,
    name: "Akun Contoh Lepas",
    email: "akun.lepas@contoh.id",
    roles: ["employee"],
    status: "active",
  },
]
