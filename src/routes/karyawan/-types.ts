/**
 * View shapes for the Karyawan workspace. They merge the real
 * `/management/employees` profile (name, outlet, effective_from) with the
 * `/management/access` member/invitation records (email, roles, outlet scope,
 * expires_at). Profile and account stay separate concepts: `account` is the
 * account state of the profile, not a property of the profile itself.
 */
export type Role = "employee" | "supervisor" | "owner"

export type AccountStatus =
  /** Linked user account that can sign in. */
  | "active"
  /** Invitation sent, not accepted yet, not past expires_at. */
  | "invited"
  /** Invitation past expires_at. */
  | "expired"
  /** Employee profile without account or invitation. */
  | "none"
  /** Account deactivated (is_active = false); history kept. */
  | "deactivated"

export type KpiTab = "active" | "pending" | "none" | "deactivated"

/** One outlet as the UI needs it: local id, API id and label. */
export type KaryawanOutlet = {
  /** Stable local key ("utara" in the preview, "3" in production). */
  id: string
  /** Numeric id the API expects in request bodies. */
  apiId: number
  name: string
  businessUnitId: number | null
}

export type Employee = {
  /** Local key, used for React keys and row ids. */
  id: string
  /** Numeric `employees.id` the API needs for writes. */
  apiId: number
  name: string
  archivedAt?: string | null
  email: string | null
  phone: string | null
  outletId: string
  /** Placement effective date (YYYY-MM-DD). */
  effectiveFrom: string
  role: Role
  /** Supervisor outlet scope; empty for other roles. */
  scopeOutletIds: string[]
  account: AccountStatus
  invitedAt?: string
  expiresAt?: string
  activeSince?: string
  deactivatedReason?: string
  lastAttendanceAt: string | null
  monthDays: number
  monthMinutes: number
  /**
   * The real API returns an activation token only once, right after creating
   * or reissuing an invitation. The preview keeps it for the session only.
   */
  activationToken?: string
  /** `members[].id` from GET /access when the profile has an account. */
  membershipId?: number
  /** `invitations[].id` from GET /access while an invitation is pending. */
  invitationId?: number
  /** Access was revoked (DELETE /access/members/{m}); invite again to restore. */
  accessRevoked?: boolean
  /** Invitation to a new login email sent next to the current account. */
  pendingEmailInvite?: {
    invitationId: number
    email: string
    expiresAt: string
  }
}

/** Profile fields drafted on screen and saved once (access changes save directly). */
export type EmployeeDraft = {
  name: string
  outletId: string
  effectiveFrom: string
  phone: string
}

export type Simulation =
  | "berisi"
  | "memuat"
  | "kosong"
  | "gagal"
  | "tidak-berwenang"
  | "identity-blocked"

export type Tenant = { name: string }

export type KpiSummary = Record<KpiTab, { count: number | null; hint: string }>

/** One employee's attendance for the displayed month (summary endpoint). */
export type MonthSummary = {
  lastAttendanceAt: string | null
  daysPresent: number
  workedMinutes: number
}
