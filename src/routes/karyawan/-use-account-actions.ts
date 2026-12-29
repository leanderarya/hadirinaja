import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useRef,
  useState,
} from "react"
import type { BackofficeToastAction } from "@/components/backoffice/toast"
import type { NewEmployeeInput } from "./-add-sheet"
import {
  copyToClipboard,
  failureText,
  type KaryawanDataSource,
  type KaryawanSnapshot,
  type MutationResult,
} from "./-data"
import { draftOf, effectiveStatus, maskEmail, tabOf } from "./-fixture"
import type { Employee, EmployeeDraft } from "./-types"
import type { UrlState } from "./-workspace-url"

export function useAccountActions({
  dataSource,
  onToast,
  patch,
  refresh,
  rememberToken,
  rows,
  selection,
  setSaveError,
  setSelection,
  setUrl,
}: {
  dataSource: KaryawanDataSource
  onToast: (message: string, action?: BackofficeToastAction) => void
  patch: (id: string, changes: Partial<Employee>) => void
  refresh: () => Promise<MutationResult<KaryawanSnapshot>>
  rememberToken: (employeeId: string, token: string) => void
  rows: Employee[]
  selection: string[]
  setSaveError: Dispatch<SetStateAction<string>>
  setSelection: Dispatch<SetStateAction<string[]>>
  setUrl: (next: Partial<UrlState>, replace?: boolean) => void
}) {
  const [pending, setPending] = useState<{
    id: string
    kind: "resend" | "invite" | "save" | "deactivate" | "reactivate"
  } | null>(null)
  const [dialogError, setDialogError] = useState("")
  const [drafts, setDrafts] = useState<Record<string, EmployeeDraft>>({})
  const [addOpen, setAddOpen] = useState(false)
  const [deactivateId, setDeactivateId] = useState("")
  const [reactivateId, setReactivateId] = useState("")
  const [bulkPending, setBulkPending] = useState<"" | "invite" | "resend">("")

  /** Clipboard write for an invitation link, with the shared toast wording. */
  const copyInvitationLink = useCallback(
    async (token: string) => {
      const link = dataSource.activationUrl(token)
      if (!link) return
      onToast(
        (await copyToClipboard(link))
          ? "Tautan undangan disalin. Bagikan lewat WhatsApp."
          : "Tautan belum tersalin. Salin dari alamat halaman."
      )
    },
    [dataSource, onToast]
  )

  /** The toast "Salin" action for a just-issued token, when a link builds. */
  const copyAction = useCallback(
    (token: string): BackofficeToastAction | undefined => {
      const link = dataSource.activationUrl(token)
      return link
        ? { label: "Salin", onClick: () => void copyInvitationLink(token) }
        : undefined
    },
    [copyInvitationLink, dataSource]
  )

  const copyLink = useCallback(
    async (employee: Employee) => {
      if (!employee.activationToken) return
      await copyInvitationLink(employee.activationToken)
    },
    [copyInvitationLink]
  )

  const copyResetLink = useCallback(
    async (url: string) => {
      onToast(
        (await copyToClipboard(url))
          ? "Tautan reset disalin. Bagikan lewat WhatsApp."
          : "Tautan belum tersalin. Salin tautan yang tampil."
      )
    },
    [onToast]
  )

  /** One invitation action: reissue, then show the copyable link. */
  async function reissue(employee: Employee) {
    setPending({ id: employee.id, kind: "resend" })
    const result = await dataSource.reissueInvitation(employee)
    setPending(null)
    if (!result.ok) {
      onToast(failureText(result))
      return
    }
    patch(employee.id, {
      account: "invited",
      email: result.body.email,
      activationToken: result.body.activationToken,
    })
    rememberToken(employee.id, result.body.activationToken)
    onToast(
      dataSource.capabilities.emailSending
        ? `Undangan dikirim ulang ke ${maskEmail(result.body.email)}`
        : `Tautan undangan dibuat untuk ${maskEmail(result.body.email)}`,
      copyAction(result.body.activationToken)
    )
    await refresh()
    setUrl({ tab: tabOf("invited"), id: employee.id })
  }

  async function invite(employee: Employee, email: string) {
    setPending({ id: employee.id, kind: "invite" })
    const result = await dataSource
      .accessClient(employee)
      .createInvitation(
        email,
        employee.role === "supervisor" ? "supervisor" : "employee"
      )
    setPending(null)
    if (!result.ok) {
      onToast(failureText(result))
      return
    }
    patch(employee.id, {
      account: "invited",
      email: result.body.email,
      activationToken: result.body.activationToken,
    })
    rememberToken(employee.id, result.body.activationToken)
    onToast(
      dataSource.capabilities.emailSending
        ? `Undangan terkirim ke ${maskEmail(result.body.email)}`
        : `Tautan undangan dibuat untuk ${maskEmail(result.body.email)}`,
      copyAction(result.body.activationToken)
    )
    await refresh()
    // The employee just moved to the pending tab; keep its detail in view.
    setUrl({ tab: tabOf("invited"), id: employee.id })
  }

  /**
   * Bulk invite/resend. There is no email, so each row gets a copyable link;
   * the preview counts them and shows one toast. Only the preview shows bulk.
   */
  async function bulk(kind: "invite" | "resend") {
    const targets = rows.filter((employee) => {
      if (!selection.includes(employee.id)) return false
      const status = effectiveStatus(employee)
      return kind === "invite"
        ? status === "none" && Boolean(employee.email)
        : status === "invited" || status === "expired"
    })
    if (!targets.length) return
    setBulkPending(kind)
    let created = 0
    for (const employee of targets) {
      const result =
        kind === "invite"
          ? await dataSource
              .accessClient(employee)
              .createInvitation(
                employee.email ?? "",
                employee.role === "supervisor" ? "supervisor" : "employee"
              )
          : await dataSource.reissueInvitation(employee)
      if (result.ok) {
        created += 1
        patch(employee.id, {
          account: "invited",
          email: result.body.email,
          activationToken: result.body.activationToken,
        })
        rememberToken(employee.id, result.body.activationToken)
      }
    }
    setBulkPending("")
    setSelection([])
    await refresh()
    onToast(
      kind === "invite"
        ? `${created} tautan undangan dibuat`
        : `${created} tautan undangan diperbarui`
    )
  }

  function draftFor(employee: Employee) {
    return (
      drafts[employee.id] ?? {
        ...draftOf(employee),
        effectiveFrom: dataSource.capabilities.knowsEffectiveFrom
          ? employee.effectiveFrom
          : "",
      }
    )
  }

  function changeDraft(employee: Employee, next: Partial<EmployeeDraft>) {
    setSaveError("")
    setDrafts((current) => {
      const merged = { ...draftFor(employee), ...next }
      // A new placement starts today by default; the API needs a date.
      if (next.outletId !== undefined && next.outletId !== employee.outletId)
        merged.effectiveFrom = dataSource.todayDate()
      return { ...current, [employee.id]: merged }
    })
  }

  function discard(employee: Employee) {
    setSaveError("")
    setDrafts(({ [employee.id]: _removed, ...rest }) => rest)
  }

  async function save(employee: Employee) {
    const draft = draftFor(employee)
    setPending({ id: employee.id, kind: "save" })
    setSaveError("")
    const result = await dataSource.updateProfile(employee, draft)
    setPending(null)
    if (!result.ok) {
      setSaveError(failureText(result))
      return
    }
    patch(employee.id, {
      name: result.body.name || draft.name.trim(),
      outletId: result.body.outletId || draft.outletId,
      effectiveFrom: result.body.effectiveFrom || draft.effectiveFrom,
      phone: dataSource.capabilities.phone
        ? draft.phone.trim() || null
        : employee.phone,
    })
    discard(employee)
    onToast("Perubahan tersimpan")
    await refresh()
  }

  async function deactivate(employee: Employee, reason: string) {
    setDeactivateId("")
    setDialogError("")
    setPending({ id: employee.id, kind: "deactivate" })
    const result = await dataSource
      .accessClient(employee)
      .setActive(false)
      .catch(() => null)
    setPending(null)
    if (result && !result.ok) {
      setDialogError(failureText(result))
      setDeactivateId(employee.id)
      return
    }
    patch(employee.id, {
      account: "deactivated",
      ...(dataSource.capabilities.deactivateReason && reason
        ? { deactivatedReason: reason }
        : {}),
    })
    onToast(`Akses ${employee.name} dinonaktifkan`)
    await refresh()
  }

  async function reactivate(employee: Employee) {
    setReactivateId("")
    setDialogError("")
    setPending({ id: employee.id, kind: "reactivate" })
    const result = await dataSource
      .accessClient(employee)
      .setActive(true)
      .catch(() => null)
    setPending(null)
    if (result && !result.ok) {
      setDialogError(failureText(result))
      setReactivateId(employee.id)
      return
    }
    patch(employee.id, { account: "active", deactivatedReason: undefined })
    onToast(`Akses ${employee.name} diaktifkan kembali`)
    await refresh()
  }

  async function addEmployee(input: NewEmployeeInput) {
    setAddOpen(false)
    setDialogError("")
    const result = await dataSource.createEmployee(input)
    if (!result.ok) {
      onToast(failureText(result))
      return
    }
    const created = result.body
    if (created.activationToken)
      rememberToken(created.id, created.activationToken)
    await refresh()
    setUrl({
      tab: tabOf(effectiveStatus(created)),
      id: created.id,
      q: "",
      outlet: "all",
      role: "all",
    })
    onToast(
      created.activationToken
        ? dataSource.capabilities.emailSending
          ? "Karyawan ditambahkan · undangan terkirim"
          : "Karyawan ditambahkan · tautan undangan dibuat"
        : "Karyawan ditambahkan",
      created.activationToken ? copyAction(created.activationToken) : undefined
    )
  }

  const addTrigger = useRef<HTMLElement | null>(null)
  /** Remembers the opener: Safari and jsdom do not focus a clicked button. */
  function openAdd(event?: { currentTarget: EventTarget | null }) {
    const opener = event?.currentTarget ?? document.activeElement
    addTrigger.current = opener instanceof HTMLElement ? opener : null
    setAddOpen(true)
  }

  return {
    addEmployee,
    addOpen,
    addTrigger,
    bulk,
    bulkPending,
    changeDraft,
    copyLink,
    copyResetLink,
    deactivate,
    deactivateId,
    dialogError,
    discard,
    draftFor,
    invite,
    openAdd,
    pending,
    reactivate,
    reactivateId,
    reissue,
    save,
    setAddOpen,
    setDeactivateId,
    setDialogError,
    setReactivateId,
  }
}
