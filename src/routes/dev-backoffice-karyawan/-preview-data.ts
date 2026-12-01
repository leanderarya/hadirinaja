/**
 * Fixture implementation of the Karyawan data boundary. It wraps the offline
 * store in `-access-api.ts` and the preview-store email-change links, keeping
 * the DEV preview fully offline while the production page calls the API.
 */
import {
  getEmailChangeLinks,
  type PreviewEmailChangeLink,
  subscribe as subscribePreviewStore,
  updateEmailChangeLink,
  upsertEmailChangeLink,
} from "@/components/backoffice/preview-store"
import {
  type AccessStore,
  type ApiResult,
  cancelInvitation,
  changeRole,
  createInvitation,
  deletePermanently,
  INITIAL_LOOSE_MEMBERS,
  issueActiveMemberEmailChangeLink,
  issuePasswordReset,
  linkMemberToEmployee,
  previewDeletion,
  reissueInvitation,
  replaceSupervisorScope,
  revokeMember,
  revokePasswordReset,
  roleChangeGuard,
  setMemberActive,
  unlinkMemberEmployee,
} from "./-access-api"
import type {
  AccessClient,
  EmailLinkView,
  KaryawanDataSource,
  KaryawanSnapshot,
  MutationFailure,
  MutationResult,
  ResetView,
} from "./-data"
import {
  createEmailChangeToken,
  EMAIL_CHANGE_LINK_EXPIRES_AT,
  INITIAL_EMPLOYEES,
  OUTLETS,
  outletApiId,
  SUPERVISOR_OUTLET_IDS,
  TODAY,
} from "./-fixture"
import type { Employee, MonthSummary, Simulation } from "./-types"

export const SEND_DELAY_MS = 500
export const SAVE_DELAY_MS = 400

function delay<T>(value: T, ms: number): Promise<T> {
  return ms > 0
    ? new Promise((resolve) => setTimeout(() => resolve(value), ms))
    : Promise.resolve(value)
}

function toResult<T>(result: ApiResult<T>): MutationResult<T> {
  return result.ok
    ? { ok: true, body: result.body }
    : {
        ok: false,
        status: result.status,
        message: result.body.message,
        errors: result.body.errors,
      }
}

/** The failure branch alone, so callers never widen `T` to `ApiFailure`. */
function failureOf(result: {
  status: number
  body: { message: string; errors: Record<string, string[]> }
}): MutationFailure {
  return {
    ok: false,
    status: result.status,
    message: result.body.message,
    errors: result.body.errors,
  }
}

function failed(message: string, status = 422): MutationResult<never> {
  return { ok: false, status, message, errors: { message: [message] } }
}

function linkOf(employeeId: string): PreviewEmailChangeLink | undefined {
  return [...getEmailChangeLinks()]
    .reverse()
    .find((link) => link.employeeId === employeeId)
}

export function createPreviewDataSource(options: {
  initialEmployees?: Employee[]
  initialLooseMembers?: typeof INITIAL_LOOSE_MEMBERS
  /** Simulated network latency in ms; 0 in tests. */
  latencyMs: number
  now: Date
  simulation?: Simulation
}): KaryawanDataSource {
  const ms = options.latencyMs
  const simulation = options.simulation ?? "berisi"
  // "gagal" fails once, so the "Coba lagi" button can recover.
  let attempts = 0
  let store: AccessStore = {
    employees: options.initialEmployees ?? INITIAL_EMPLOYEES,
    looseMembers: options.initialLooseMembers ?? INITIAL_LOOSE_MEMBERS,
    resets: [],
    sequence: 0,
  }

  function snapshot(): KaryawanSnapshot {
    const resetsByEmployee: Record<string, ResetView> = {}
    for (const reset of store.resets) {
      if (
        !reset.revoked &&
        Date.parse(reset.expires_at) > options.now.getTime() &&
        !resetsByEmployee[reset.employeeId]
      )
        resetsByEmployee[reset.employeeId] = {
          resetId: reset.reset_id,
          expiresAt: reset.expires_at,
        }
    }
    const emailLinksByEmployee: Record<string, EmailLinkView> = {}
    for (const employee of store.employees) {
      const link = linkOf(employee.id)
      if (!link) continue
      emailLinksByEmployee[employee.id] = {
        id: 0,
        status: link.status,
        expiresAt: link.expiresAt,
      }
    }
    return {
      tenantName: "Organisasi Contoh",
      outlets: OUTLETS,
      employees: store.employees.map((employee) => {
        const link = linkOf(employee.id)
        const email =
          link?.status === "used"
            ? (link.updatedEmail ?? link.currentEmail)
            : link?.currentEmail
        return email && email !== employee.email
          ? { ...employee, email }
          : employee
      }),
      looseMembers: store.looseMembers.map(({ id, name, email, roles }) => ({
        id,
        name,
        email,
        roles,
      })),
      resetsByEmployee,
      emailLinksByEmployee,
    }
  }

  /** Runs one fixture transition, keeping the store on success. */
  function apply<T>(result: ApiResult<T>): MutationResult<T> {
    if (result.ok) store = result.store
    return toResult(result)
  }

  function accessClient(employee: Employee): AccessClient {
    const id = employee.id
    return {
      changeRole: async (payload) =>
        delay(
          apply(
            changeRole(store, id, {
              ...payload,
              employee_id:
                payload.role === "employee" ? employee.apiId : undefined,
            })
          ),
          ms
        ),
      replaceScope: async (payload) =>
        delay(apply(replaceSupervisorScope(store, id, payload)), ms),
      createInvitation: async (email, role) =>
        delay(
          (() => {
            const result = createInvitation(store, employee.id, {
              email,
              role,
              ...(role === "employee"
                ? { employee_id: employee.apiId }
                : {
                    outlet_ids: employee.scopeOutletIds.map((outletId) =>
                      outletApiId(OUTLETS, outletId)
                    ),
                  }),
            })
            if (!result.ok) return failureOf(result)
            store = result.store
            return {
              ok: true as const,
              body: {
                email: result.body.invitation.email,
                activationToken: result.body.activation_token,
              },
            }
          })(),
          ms
        ),
      setActive: async (isActive) =>
        delay(apply(setMemberActive(store, id, { is_active: isActive })), ms),
      reissue: async (payload) =>
        delay(
          (() => {
            const result = reissueInvitation(store, employee.id, {
              email: payload.email,
            })
            if (!result.ok) return failureOf(result)
            store = result.store
            return {
              ok: true as const,
              body: {
                email: result.body.invitation.email,
                activationToken: result.body.activation_token,
              },
            }
          })(),
          ms
        ),
      issueEmailChangeLink: async (password, viewerRole) =>
        delay(
          (() => {
            const issued = issueActiveMemberEmailChangeLink(store, id, {
              password,
              token: createEmailChangeToken(),
              viewerRole,
            })
            if (!issued.ok) return failureOf(issued)
            upsertEmailChangeLink({ ...issued.body, status: "active" })
            return {
              ok: true as const,
              body: {
                token: issued.body.token,
                linkId: 0,
                expiresAt: EMAIL_CHANGE_LINK_EXPIRES_AT,
                emailMasked: issued.body.currentEmail,
              },
            }
          })(),
          ms
        ),
      revokeEmailChangeLink: async () => {
        const current = getEmailChangeLinks().find(
          (candidate) =>
            candidate.employeeId === id && candidate.status === "active"
        )
        if (!current) return delay(failed("Tautan ubah email tidak aktif."), ms)
        updateEmailChangeLink(current.token, { status: "revoked" })
        return delay({ ok: true as const, body: { revoked: true } }, ms)
      },
      copyEmailChangeLink: async (url) => {
        try {
          await navigator.clipboard?.writeText(url)
          return true
        } catch {
          return false
        }
      },
      cancelInvitation: async () =>
        delay(apply(cancelInvitation(store, id)), ms),
      revokeMember: async () => delay(apply(revokeMember(store, id)), ms),
      issueReset: async (password) =>
        delay(
          (() => {
            const issued = issuePasswordReset(store, id, { password })
            if (!issued.ok) return failureOf(issued)
            store = issued.store
            return {
              ok: true as const,
              body: {
                resetToken: issued.body.reset_token,
                resetId: issued.body.reset_id,
                email: issued.body.email,
                expiresAt: issued.body.expires_at,
              },
            }
          })(),
          ms
        ),
      revokeReset: async (resetId, password) =>
        delay(apply(revokePasswordReset(store, resetId, { password })), ms),
      previewDeletion: async () => delay(apply(previewDeletion(store, id)), ms),
      deletePermanently: async (payload) =>
        delay(apply(deletePermanently(store, id, payload)), ms),
      link: async (memberId) =>
        delay(
          apply(
            linkMemberToEmployee(store, memberId, {
              employee_id: employee.apiId,
            })
          ),
          ms
        ),
      unlink: async () => delay(apply(unlinkMemberEmployee(store, id)), ms),
    }
  }

  return {
    previewProfile: async (employee) => {
      const history = { attendance_days: employee.monthDays }
      const used = Object.fromEntries(
        Object.entries(history).filter(([, count]) => count > 0)
      )
      const historyDates: Record<
        string,
        { first_date: string; last_date: string }
      > =
        employee.monthDays > 0
          ? {
              attendance_days: {
                first_date: `${TODAY.slice(0, 8)}01`,
                last_date: employee.lastAttendanceAt?.slice(0, 10) ?? TODAY,
              },
            }
          : {}
      return delay(
        {
          ok: true as const,
          body: {
            mode: Object.values(used).some((count) => count > 0)
              ? ("archive" as const)
              : ("delete" as const),
            history: used,
            identity_history: used,
            history_dates: historyDates,
            active_sessions: 0,
            can_proceed: true,
            blocked_reason: null,
            can_delete_identity: simulation !== "identity-blocked",
            identity_blocked_reason:
              simulation === "identity-blocked"
                ? "Cabut peran Owner/Supervisor dulu"
                : null,
            employee: { id: employee.apiId, name: employee.name },
          },
        },
        ms
      )
    },
    deleteProfile: async (employee) => {
      store = {
        ...store,
        employees: store.employees.filter((row) => row.id !== employee.id),
      }
      return delay({ ok: true as const, body: { deleted: true } }, ms)
    },
    deleteIdentity: async (employee) => {
      store = {
        ...store,
        employees: store.employees.filter((row) => row.id !== employee.id),
      }
      return delay({ ok: true as const, body: { deleted: true } }, ms)
    },
    archiveProfile: async (employee) => {
      store = {
        ...store,
        employees: store.employees.map((row) =>
          row.id === employee.id
            ? {
                ...row,
                archivedAt: new Date().toISOString(),
                account: "deactivated",
                outletId: "",
              }
            : row
        ),
      }
      return delay({ ok: true as const, body: { archived: true } }, ms)
    },
    restoreProfile: async (employee) => {
      store = {
        ...store,
        employees: store.employees.map((row) =>
          row.id === employee.id ? { ...row, archivedAt: null } : row
        ),
      }
      return delay({ ok: true as const, body: { restored: true } }, ms)
    },
    loadArchived: async () =>
      delay(
        {
          ok: true as const,
          body: store.employees.filter((row) => row.archivedAt),
        },
        ms
      ),
    capabilities: {
      phone: true,
      bulk: true,
      deactivateReason: true,
      knowsEffectiveFrom: true,
      emailSending: true,
      supervisorOutletIds: SUPERVISOR_OUTLET_IDS,
      roleGuard: (employees, employee, nextRole) =>
        roleChangeGuard(employees, employee, nextRole),
      canIssueEmailChangeLink: (employee, viewerRole) =>
        employee.account === "active" &&
        (viewerRole === "supervisor"
          ? employee.role === "employee" &&
            SUPERVISOR_OUTLET_IDS.includes(employee.outletId)
          : true),
    },
    now: () => options.now,
    todayDate: () => TODAY,
    bootstrap: () => {
      if (simulation === "memuat") return null
      if (simulation === "gagal" && attempts++ === 0)
        return failed("Data karyawan belum dapat dimuat. Coba lagi.", 500)
      const body = snapshot()
      if (simulation === "kosong")
        return {
          ok: true,
          body: { ...body, employees: [], looseMembers: [] },
        }
      return { ok: true, body }
    },
    activationUrl: (token) =>
      typeof window === "undefined"
        ? null
        : `${window.location.origin}/activate#${token}`,
    resetUrl: (token) =>
      typeof window === "undefined"
        ? null
        : `${window.location.origin}/reset-password#${token}`,
    emailChangeUrl: (token) =>
      `http://127.0.0.1:4176/dev-backoffice-ubah-email#token=${token}`,
    rekapHref: (employee) =>
      `/dev-backoffice-rekap?employee=e${String(employee.apiId).padStart(2, "0")}`,
    subscribe: (listener) => subscribePreviewStore(listener),
    load: async () => {
      if (simulation === "memuat")
        return new Promise<MutationResult<KaryawanSnapshot>>(() => {})
      if (simulation === "gagal")
        return failed("Data karyawan belum dapat dimuat. Coba lagi.", 500)
      if (simulation === "kosong")
        return delay(
          {
            ok: true as const,
            body: {
              ...snapshot(),
              employees: [],
              looseMembers: [],
            },
          },
          ms
        )
      return delay({ ok: true as const, body: snapshot() }, ms)
    },
    monthSummary: async (employee): Promise<MutationResult<MonthSummary>> =>
      delay(
        {
          ok: true as const,
          body: {
            lastAttendanceAt: employee.lastAttendanceAt,
            daysPresent: employee.monthDays,
            workedMinutes: employee.monthMinutes,
          },
        },
        ms
      ),
    createEmployee: async (input) =>
      delay(
        (() => {
          const sequence = store.sequence + 1
          const id = `new-${sequence}`
          const employee: Employee = {
            id,
            apiId: 1000 + sequence,
            name: input.name.trim(),
            email: input.email.trim() || null,
            phone: input.phone.trim() || null,
            outletId: input.outletId,
            effectiveFrom: input.effectiveFrom,
            role: input.role,
            scopeOutletIds:
              input.role === "supervisor" ? input.scopeOutletIds : [],
            account: "none",
            lastAttendanceAt: null,
            monthDays: 0,
            monthMinutes: 0,
          }
          store = {
            ...store,
            sequence,
            employees: [employee, ...store.employees],
          }
          if (input.sendInvite && employee.email) {
            const invitation = createInvitation(store, id, {
              email: employee.email,
              role: input.role,
              ...(input.role === "employee"
                ? { employee_id: employee.apiId }
                : {
                    outlet_ids: employee.scopeOutletIds.map((outletId) =>
                      outletApiId(OUTLETS, outletId)
                    ),
                  }),
            })
            if (!invitation.ok) return failureOf(invitation)
            store = invitation.store
          }
          const created = store.employees.find((item) => item.id === id)
          return { ok: true as const, body: created ?? employee }
        })(),
        ms
      ),
    updateProfile: async (employee, draft) =>
      delay(
        (() => {
          store = {
            ...store,
            employees: store.employees.map((current) =>
              current.id === employee.id
                ? {
                    ...current,
                    name: draft.name.trim() || current.name,
                    outletId: draft.outletId,
                    effectiveFrom: draft.effectiveFrom,
                    phone: draft.phone.trim() || null,
                  }
                : current
            ),
          }
          const updated = store.employees.find(
            (item) => item.id === employee.id
          )
          return { ok: true as const, body: updated ?? employee }
        })(),
        ms
      ),
    reissueInvitation: async (employee, email) =>
      delay(
        (() => {
          const result = reissueInvitation(
            store,
            employee.id,
            email ? { email } : {}
          )
          if (!result.ok) return failureOf(result)
          store = result.store
          return {
            ok: true as const,
            body: {
              email: result.body.invitation.email,
              activationToken: result.body.activation_token,
            },
          }
        })(),
        ms
      ),
    accessClient,
  }
}

/** The shared store type, re-exported so preview components can seed it. */
export type { AccessStore }
