import type { BackofficeToastAction } from "@/components/backoffice/toast"
import type {
  EmailLinkView,
  KaryawanDataSource,
  KaryawanSnapshot,
  MutationResult,
} from "./-data"
import { maskEmail, ROLE_LABELS } from "./-fixture"
import type { Employee } from "./-types"

/**
 * Wraps the per-employee client: a successful mutation refetches the roster
 * and shows a toast, so a fixture change and an API change behave the same.
 */
export function createEmployeeClient(
  employee: Employee,
  {
    dataSource,
    onToast,
    refresh,
  }: {
    dataSource: KaryawanDataSource
    onToast: (message: string, action?: BackofficeToastAction) => void
    refresh: () => Promise<MutationResult<KaryawanSnapshot>>
  }
) {
  const base = dataSource.accessClient(employee)
  const wrap = <T>(
    call: () => Promise<MutationResult<T>>,
    message: string | ((body: T) => string) | null
  ) =>
    call().then(async (result) => {
      if (result.ok) {
        if (message)
          onToast(
            typeof message === "function" ? message(result.body) : message
          )
        await refresh()
      }
      return result
    })
  return {
    ...base,
    changeRole: (payload: Parameters<typeof base.changeRole>[0]) =>
      wrap(
        () => base.changeRole(payload),
        `Peran ${employee.name} diubah ke ${ROLE_LABELS[payload.role]}`
      ),
    replaceScope: (payload: { outlet_ids: number[] }) =>
      wrap(() => base.replaceScope(payload), "Outlet Supervisor tersimpan"),
    reissue: (payload: { email: string }) =>
      wrap(
        () => base.reissue(payload),
        (body) =>
          dataSource.capabilities.emailSending
            ? `Undangan terkirim ke ${maskEmail(body.email)}`
            : `Tautan undangan dibuat untuk ${maskEmail(body.email)}`
      ),
    createInvitation: (
      email: string,
      role: Parameters<typeof base.createInvitation>[1]
    ) =>
      wrap(
        () => base.createInvitation(email, role),
        (body) =>
          dataSource.capabilities.emailSending
            ? `Undangan terkirim ke ${maskEmail(body.email)}`
            : `Tautan undangan dibuat untuk ${maskEmail(body.email)}`
      ),
    setActive: (isActive: boolean) =>
      wrap(
        () => base.setActive(isActive),
        isActive
          ? `Akses ${employee.name} diaktifkan kembali`
          : `Akses ${employee.name} dinonaktifkan`
      ),
    // Issuing a reset reveals the one-time link locally; only refetch.
    issueReset: (password: string) =>
      wrap(() => base.issueReset(password), null),
    issueEmailChangeLink: (
      password: string,
      viewerRole: Parameters<typeof base.issueEmailChangeLink>[1]
    ) =>
      wrap(
        () => base.issueEmailChangeLink(password, viewerRole),
        "Tautan ubah email dibuat"
      ),
    revokeEmailChangeLink: (
      link: EmailLinkView,
      viewerRole: Parameters<typeof base.revokeEmailChangeLink>[1]
    ) =>
      wrap(
        () => base.revokeEmailChangeLink(link, viewerRole),
        "Tautan ubah email dicabut"
      ),
    cancelInvitation: () =>
      wrap(() => base.cancelInvitation(), "Undangan dibatalkan"),
    revokeMember: () =>
      wrap(() => base.revokeMember(), `Akses ${employee.name} dicabut`),
    revokeReset: (resetId: number, password: string) =>
      wrap(() => base.revokeReset(resetId, password), "Tautan reset dicabut"),
    deletePermanently: (
      payload: Parameters<typeof base.deletePermanently>[0]
    ) =>
      wrap(
        () => base.deletePermanently(payload),
        `${employee.name} dihapus permanen`
      ),
    link: (memberId: number) =>
      wrap(() => base.link(memberId), `Akun terhubung ke ${employee.name}`),
    unlink: () =>
      wrap(() => base.unlink(), `Akun dilepas dari ${employee.name}`),
  }
}
