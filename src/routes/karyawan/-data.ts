/**
 * The data-source boundary for the Karyawan workspace. The DEV preview and the
 * production page render the same components; only the source differs:
 * `-preview-data.ts` wraps the offline fixtures, `-api-data.ts` calls the real
 * `/management/access*` and `/management/employees*` endpoints.
 *
 * Every call returns a `MutationResult` so the UI shows the API's own 422
 * message inline. Nothing here sends email: links are built and copied.
 */
import type {
  Employee,
  EmployeeDraft,
  KaryawanOutlet,
  MonthSummary,
  Role,
} from "./-types"

export type EmailChangeViewerRole = "owner" | "supervisor"

/** Active email-change link as the UI can know it (the token is never re-read). */
export type EmailLinkView = {
  id: number
  status: "active" | "revoked" | "used"
  expiresAt: string
}

/**
 * Unrevoked password reset of an account (server row, no token). The access
 * payload now carries the id, so production can revoke the active link too.
 */
export type ResetView = {
  resetId?: number
  expiresAt: string
}

/** A tenant member whose account is not linked to any employee profile. */
export type LooseMember = {
  id: number
  name: string
  email: string
  roles: Role[]
}

export type KaryawanSnapshot = {
  tenantName: string
  outlets: KaryawanOutlet[]
  employees: Employee[]
  looseMembers: LooseMember[]
  /** Active reset per employee id. */
  resetsByEmployee: Record<string, ResetView>
  /** Latest email-change link per employee id. */
  emailLinksByEmployee: Record<string, EmailLinkView>
}

export type MutationFailure = {
  ok: false
  status: number
  message: string
  errors: Record<string, string[]>
}

export type MutationResult<T = unknown> =
  | { ok: true; body: T }
  | MutationFailure

export type RolePayload = {
  role: Role
  employee_id?: number
  outlet_ids?: number[]
  reason: string
  password: string
}

export type DeletePayload = {
  confirmation_email: string
  employee_id?: number | null
  reason: string
  password: string
}

export type DeletionPreview = {
  can_delete: boolean
  blockers: Record<string, number>
  employee_id: number | null
  global_login_preserved: true
}

export type ProfileDeletionPreview = {
  mode: "delete" | "archive"
  history: Record<string, number>
  identity_history: Record<string, number>
  history_dates?: Record<string, { first_date: string; last_date: string }>
  active_sessions: number
  can_proceed: boolean
  blocked_reason: string | null
  can_delete_identity: boolean
  identity_blocked_reason: string | null
  employee: { id: number; name: string }
}

export type KaryawanArchiveSource = {
  previewProfile: (
    employee: Employee
  ) => Promise<MutationResult<ProfileDeletionPreview>>
  deleteProfile: (employee: Employee) => Promise<MutationResult>
  deleteIdentity: (
    employee: Employee,
    confirmName: string
  ) => Promise<MutationResult>
  archiveProfile: (employee: Employee) => Promise<MutationResult>
  restoreProfile: (employee: Employee) => Promise<MutationResult>
  loadArchived: () => Promise<MutationResult<Employee[]>>
}

/** The token is returned exactly once, right after creating or reissuing. */
export type IssuedInvitation = {
  email: string
  activationToken: string
}

export type IssuedEmailChange = {
  token: string
  linkId: number
  expiresAt: string
  emailMasked: string
}

export type IssuedReset = {
  resetToken: string
  resetId: number
  email: string
  expiresAt: string
}

/** Profile fields the add sheet collects (no phone in production). */
export type NewEmployeeInput = {
  name: string
  phone: string
  email: string
  outletId: string
  effectiveFrom: string
  role: Exclude<Role, "owner">
  scopeOutletIds: string[]
  sendInvite: boolean
}

/**
 * Calls bound to one employee, so dialogs never need to know the API shape.
 */
export type AccessClient = {
  changeRole: (payload: RolePayload) => Promise<MutationResult>
  replaceScope: (payload: { outlet_ids: number[] }) => Promise<MutationResult>
  reissue: (payload: {
    email: string
  }) => Promise<MutationResult<IssuedInvitation>>
  /** POST /access/invitations for a profile that has no account yet. */
  createInvitation: (
    email: string,
    role: Exclude<Role, "owner">
  ) => Promise<MutationResult<IssuedInvitation>>
  /** PATCH /access/members/{m} { is_active }. */
  setActive: (isActive: boolean) => Promise<MutationResult>
  issueEmailChangeLink: (
    password: string,
    viewerRole: EmailChangeViewerRole
  ) => Promise<MutationResult<IssuedEmailChange>>
  revokeEmailChangeLink: (
    link: EmailLinkView,
    viewerRole: EmailChangeViewerRole
  ) => Promise<MutationResult>
  copyEmailChangeLink: (url: string) => Promise<boolean>
  cancelInvitation: () => Promise<MutationResult>
  revokeMember: () => Promise<MutationResult>
  issueReset: (password: string) => Promise<MutationResult<IssuedReset>>
  revokeReset: (resetId: number, password: string) => Promise<MutationResult>
  previewDeletion: () => Promise<MutationResult<DeletionPreview>>
  deletePermanently: (payload: DeletePayload) => Promise<MutationResult>
  link: (memberId: number) => Promise<MutationResult>
  unlink: () => Promise<MutationResult>
}

/**
 * Behaviour switches that differ between the fixture and the real API. The
 * production page follows the Owner V1 decisions; the preview keeps its
 * richer fixture model.
 */
export type KaryawanCapabilities = {
  /** Show the profile phone field and its column. */
  phone: boolean
  /** Show the bulk selection toolbar. */
  bulk: boolean
  /** Ask for a deactivation reason (the API stores none). */
  deactivateReason: boolean
  /**
   * The API does not return the placement `effective_from`, so production can
   * only offer a new date (defaulting to today WIB), never echo the current one.
   */
  knowsEffectiveFrom: boolean
  /**
   * Preview-only wording that talks about invitations being "sent". Production
   * never implies email; it always says the link was created for copying.
   */
  emailSending: boolean
  /**
   * Preview-only: which outlets the simulated Supervisor can see. Production
   * receives an already-scoped roster from the server, so this stays undefined.
   */
  supervisorOutletIds?: readonly string[]
  /** Client-side guard text for role changes; production trusts the server. */
  roleGuard: (
    employees: Employee[],
    employee: Employee,
    nextRole?: Role
  ) => string | null
  /** Whether this viewer may issue an email-change link for this employee. */
  canIssueEmailChangeLink: (
    employee: Employee,
    viewerRole: EmailChangeViewerRole
  ) => boolean
}

export type KaryawanDataSource = KaryawanArchiveSource & {
  capabilities: KaryawanCapabilities
  /** Fixed clock in the preview; the real time in production. */
  now: () => Date
  /** Today as a `YYYY-MM-DD` WIB date, for a new placement's default. */
  todayDate: () => string
  /**
   * Synchronous read. The preview already holds its fixtures, so it renders and
   * retries without a fetch tick; production returns null and starts in the
   * loading state like any network read.
   */
  bootstrap?: () => MutationResult<KaryawanSnapshot> | null
  /**
   * Silent refresh used when `bootstrap` seeded the page from cache: fetch in
   * the background and deliver the fresh snapshot without a skeleton.
   */
  backgroundRevalidate?: (
    deliver: (result: MutationResult<KaryawanSnapshot>) => void
  ) => void
  /** Absolute invitation-activation URL for a one-time token. */
  activationUrl: (token: string) => string | null
  /** Absolute password-reset URL for a one-time token. */
  resetUrl: (token: string) => string | null
  /** Absolute email-change URL for a one-time token. */
  emailChangeUrl: (token: string) => string | null
  /** Link to the Rekap page filtered to this employee. */
  rekapHref: (employee: Employee) => string
  /**
   * Optional change feed. The preview store notifies after an email change in
   * another tab; production refetches on its own actions only.
   */
  subscribe?: (listener: () => void) => () => void
  /** `force` skips any cache and always asks the server (Muat ulang). */
  load: (options?: {
    force?: boolean
  }) => Promise<MutationResult<KaryawanSnapshot>>
  /** Per-employee attendance for the displayed month. */
  monthSummary: (employee: Employee) => Promise<MutationResult<MonthSummary>>
  createEmployee: (input: NewEmployeeInput) => Promise<MutationResult<Employee>>
  updateProfile: (
    employee: Employee,
    draft: EmployeeDraft
  ) => Promise<MutationResult<Employee>>
  reissueInvitation: (
    employee: Employee,
    email?: string
  ) => Promise<MutationResult<IssuedInvitation>>
  accessClient: (employee: Employee) => AccessClient
}

export function failureText(result: MutationFailure): string {
  const fieldMessages = Object.values(result.errors).flat()
  return fieldMessages.length ? fieldMessages.join(" ") : result.message
}

/** Uniform clipboard write with a selection fallback for blocked contexts. */
export async function copyToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // Fall through to the selection-based fallback.
  }
  const input = document.createElement("textarea")
  input.value = value
  input.setAttribute("readonly", "")
  input.style.position = "fixed"
  input.style.opacity = "0"
  document.body.append(input)
  input.select()
  const copied = document.execCommand?.("copy") ?? false
  input.remove()
  return copied
}
