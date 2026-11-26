import { UserPlus } from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  getEmailChangeLinks,
  getPreviewEmployeeEmail,
  type PreviewActivityEvent,
  type PreviewEmailChangeLink,
  subscribe as subscribePreviewStore,
  updateEmailChangeLink,
  upsertEmailChangeLink,
  upsertPreviewActivityEvent,
} from "@/components/backoffice/preview-store"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import * as api from "./-access-api"
import type { AccessClient } from "./-access-section"
import { AddEmployeeDialog, type NewEmployeeInput } from "./-add-sheet"
import { DeactivateDialog } from "./-deactivate-dialog"
import { EmployeeDetail } from "./-detail"
import {
  ACTIVITY_OCCURRED_AT,
  ageInDays,
  createEmailChangeToken,
  draftOf,
  effectiveStatus,
  emailChangeExpiry,
  fixtureToken,
  INITIAL_EMPLOYEES,
  INVITATION_DAYS,
  isDraftDirty,
  KPI_TABS,
  maskEmail,
  NOW,
  outletName,
  ROLE_LABELS,
  SUPERVISOR_OUTLET_IDS,
  TODAY,
  tabOf,
} from "./-fixture"
import { EmployeeList, type ListFilters } from "./-list"
import type {
  Employee,
  EmployeeDraft,
  KpiSummary,
  KpiTab,
  Role,
  Simulation,
} from "./-types"

/** Simulated network latency for sends and saves (400–600ms). */
export const SEND_DELAY_MS = 500
export const SAVE_DELAY_MS = 400

type UrlState = ListFilters & { tab: KpiTab; id: string }

const DEFAULT_URL: UrlState = {
  tab: "active",
  q: "",
  outlet: "all",
  role: "all",
  id: "",
}

function readUrlState(): UrlState {
  if (typeof window === "undefined") return DEFAULT_URL
  const params = new URLSearchParams(window.location.search)
  const tab = params.get("tab")
  const role = params.get("role")
  return {
    tab: KPI_TABS.some(({ id }) => id === tab) ? (tab as KpiTab) : "active",
    q: params.get("q") ?? "",
    outlet: params.get("outlet") ?? "all",
    role: role && role in ROLE_LABELS ? (role as Role) : "all",
    id: params.get("id") ?? "",
  }
}

function writeUrlState(state: UrlState, replace: boolean) {
  const url = new URL(window.location.href)
  for (const key of Object.keys(DEFAULT_URL) as (keyof UrlState)[]) {
    const value = state[key]
    if (value && value !== DEFAULT_URL[key]) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  window.history[replace ? "replaceState" : "pushState"]({}, "", url)
}

function inviteFields(id: string, sequence: number) {
  return {
    account: "invited" as const,
    invitedAt: NOW.toISOString(),
    expiresAt: new Date(
      NOW.getTime() + INVITATION_DAYS * 86_400_000
    ).toISOString(),
    activationToken: fixtureToken(`${id}-${sequence}`),
    invitationId: 300 + sequence,
  }
}

export function KaryawanWorkspace({
  simulation,
  usesKiosk,
  onRetry,
}: {
  simulation: Simulation
  usesKiosk: boolean
  onRetry: () => void
}) {
  const emailChangeLinks = useSyncExternalStore(
    subscribePreviewStore,
    getEmailChangeLinks,
    getEmailChangeLinks
  )
  const [store, setStore] = useState<api.AccessStore>(() => ({
    employees: INITIAL_EMPLOYEES.map((employee) => ({
      ...employee,
      email: getPreviewEmployeeEmail(employee.id) ?? employee.email,
    })),
    looseMembers: api.INITIAL_LOOSE_MEMBERS,
    resets: [],
    sequence: 0,
  }))
  const employees = store.employees
  const setEmployees = useCallback(
    (update: (current: Employee[]) => Employee[]) =>
      setStore((current) => ({
        ...current,
        employees: update(current.employees),
      })),
    []
  )
  // Latest store for fixture requests that resolve after a delay.
  const storeRef = useRef(store)
  storeRef.current = store
  useEffect(() => {
    const current = storeRef.current
    const employees = current.employees.map((employee) => {
      const link = [...emailChangeLinks]
        .reverse()
        .find((candidate) => candidate.employeeId === employee.id)
      const email =
        link?.status === "used"
          ? (link.updatedEmail ?? link.currentEmail)
          : link?.currentEmail
      return email && email !== employee.email
        ? { ...employee, email }
        : employee
    })
    if (
      employees.every(
        (employee, index) => employee === current.employees[index]
      )
    )
      return
    const next = { ...current, employees }
    storeRef.current = next
    setStore(next)
  }, [emailChangeLinks])
  const addTrigger = useRef<HTMLElement | null>(null)
  const [url, setUrlState] = useState<UrlState>(() => readUrlState())
  const [selection, setSelection] = useState<string[]>([])
  const [drafts, setDrafts] = useState<Record<string, EmployeeDraft>>({})
  const [pending, setPending] = useState<{
    id: string
    kind: "resend" | "invite" | "save"
  } | null>(null)
  const [bulkPending, setBulkPending] = useState<"" | "invite" | "resend">("")
  const [saveError, setSaveError] = useState("")
  const [addOpen, setAddOpen] = useState(false)
  const [deactivateId, setDeactivateId] = useState("")
  const { toast, show, dismiss, hold } = useBackofficeToast()
  const sequence = useRef(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms))
  }, [])

  /** One fixture request: resolves after the simulated latency. */
  const request = useCallback(
    <T,>(
      call: (current: api.AccessStore) => api.ApiResult<T>,
      ms = SAVE_DELAY_MS
    ) =>
      new Promise<api.ApiResult<T>>((resolve) => {
        later(() => {
          const result = call(storeRef.current)
          if (result.ok) {
            storeRef.current = result.store
            setStore(result.store)
          }
          resolve(result)
        }, ms)
      }),
    [later]
  )

  // Latest URL state, so history writes stay outside React state updaters.
  const urlRef = useRef(url)
  urlRef.current = url
  const setUrl = useCallback((next: Partial<UrlState>, replace = false) => {
    const updated = { ...urlRef.current, ...next }
    urlRef.current = updated
    writeUrlState(updated, replace)
    setUrlState(updated)
  }, [])

  useEffect(() => {
    const onPop = () => {
      urlRef.current = readUrlState()
      setUrlState(urlRef.current)
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  const readOnly = simulation === "tidak-berwenang"
  const ready = simulation === "berisi" || simulation === "kosong" || readOnly

  const scoped = useMemo(() => {
    if (simulation === "kosong")
      return employees.filter((employee) => employee.id.startsWith("new-"))
    if (readOnly)
      return employees.filter((employee) =>
        SUPERVISOR_OUTLET_IDS.includes(employee.outletId)
      )
    return employees
  }, [employees, readOnly, simulation])

  const summary = useMemo<KpiSummary>(() => {
    const byTab = (tab: KpiTab) =>
      scoped.filter((employee) => tabOf(effectiveStatus(employee)) === tab)
    const pendingRows = byTab("pending")
    const oldest = pendingRows.reduce(
      (max, employee) =>
        Math.max(max, employee.invitedAt ? ageInDays(employee.invitedAt) : 0),
      0
    )
    const noEmail = byTab("none").filter((employee) => !employee.email).length
    const count = (tab: KpiTab) => (ready ? byTab(tab).length : null)
    return {
      active: { count: count("active"), hint: "" },
      pending: {
        count: count("pending"),
        hint: ready && pendingRows.length ? `tertua ${oldest} hari` : "",
      },
      none: {
        count: count("none"),
        hint: ready && noEmail ? `${noEmail} tanpa email` : "",
      },
      deactivated: { count: count("deactivated"), hint: "" },
    }
  }, [ready, scoped])

  const rows = useMemo(() => {
    if (!ready) return []
    const query = url.q.trim().toLocaleLowerCase("id-ID")
    return scoped.filter((employee) => {
      if (tabOf(effectiveStatus(employee)) !== url.tab) return false
      if (url.outlet !== "all" && employee.outletId !== url.outlet) return false
      if (url.role !== "all" && employee.role !== url.role) return false
      if (!query) return true
      return [
        employee.name,
        employee.email ?? "",
        employee.phone ?? "",
        (employee.phone ?? "").replace(/\D/g, ""),
      ]
        .join(" ")
        .toLocaleLowerCase("id-ID")
        .includes(query)
    })
  }, [ready, scoped, url])

  const selected = rows.find((employee) => employee.id === url.id) ?? rows[0]

  useEffect(() => {
    const id = selected?.id ?? ""
    if (id !== url.id) setUrl({ id }, true)
  }, [selected, setUrl, url.id])

  useEffect(() => {
    // Selection never survives rows leaving the visible list.
    setSelection((current) =>
      current.filter((id) => rows.some((row) => row.id === id))
    )
  }, [rows])

  function chooseTab(tab: KpiTab) {
    setSelection([])
    setSaveError("")
    setUrl({ tab, id: "" })
  }

  function select(id: string) {
    setSaveError("")
    setUrl({ id })
  }

  const moveSelection = useCallback(
    (direction: 1 | -1) => {
      if (!rows.length) return
      const index = rows.findIndex((row) => row.id === selected?.id)
      const next = rows[(index + direction + rows.length) % rows.length]
      setSaveError("")
      setUrl({ id: next.id })
      document
        .getElementById(`karyawan-row-${next.id}`)
        ?.scrollIntoView?.({ block: "nearest" })
    },
    [rows, selected?.id, setUrl]
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (
        target instanceof Element &&
        target.closest(
          "input, textarea, select, [role=dialog], [role=alertdialog], [role=tablist]"
        )
      )
        return
      const key = event.key.toLowerCase()
      if (key === "arrowdown" || key === "j") {
        event.preventDefault()
        moveSelection(1)
      } else if (key === "arrowup" || key === "k") {
        event.preventDefault()
        moveSelection(-1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [moveSelection])

  function patch(id: string, changes: Partial<Employee>) {
    setEmployees((current) =>
      current.map((employee) =>
        employee.id === id ? { ...employee, ...changes } : employee
      )
    )
  }

  function resend(employee: Employee) {
    setPending({ id: employee.id, kind: "resend" })
    void request(
      (current) => api.reissueInvitation(current, employee.id),
      SEND_DELAY_MS
    ).then((result) => {
      setPending(null)
      if (result.ok)
        show(
          `Undangan dikirim ulang ke ${maskEmail(result.body.invitation.email)}`
        )
    })
  }

  function invite(employee: Employee, email: string) {
    setPending({ id: employee.id, kind: "invite" })
    void request(
      (current) =>
        api.createInvitation(
          current,
          employee.id,
          employee.role === "supervisor"
            ? {
                email,
                role: "supervisor",
                outlet_ids: (employee.scopeOutletIds.length
                  ? employee.scopeOutletIds
                  : [employee.outletId]
                ).map(api.outletApiId),
              }
            : {
                email,
                role: "employee",
                employee_id: api.profileApiId(employee),
              }
        ),
      SEND_DELAY_MS
    ).then((result) => {
      setPending(null)
      show(
        result.ok
          ? `Undangan terkirim ke ${maskEmail(email)}`
          : Object.values(result.body.errors).flat().join(" ")
      )
    })
  }

  async function copyLink(employee: Employee) {
    if (!employee.activationToken) return
    const link = `${window.location.origin}/activate#${employee.activationToken}`
    show(
      (await copyToClipboard(link))
        ? "Tautan disalin"
        : "Tautan belum tersalin. Salin dari alamat halaman."
    )
  }

  function bulk(kind: "invite" | "resend") {
    const targets = rows.filter((employee) => {
      if (!selection.includes(employee.id)) return false
      const status = effectiveStatus(employee)
      return kind === "invite"
        ? status === "none" && Boolean(employee.email)
        : status === "invited" || status === "expired"
    })
    if (!targets.length) return
    setBulkPending(kind)
    later(() => {
      setEmployees((current) =>
        current.map((employee) => {
          if (!targets.some((target) => target.id === employee.id))
            return employee
          sequence.current += 1
          return { ...employee, ...inviteFields(employee.id, sequence.current) }
        })
      )
      setBulkPending("")
      setSelection([])
      show(
        kind === "invite"
          ? `Undangan terkirim ke ${targets.length} karyawan`
          : `Undangan dikirim ulang ke ${targets.length} karyawan`
      )
    }, SEND_DELAY_MS)
  }

  function draftFor(employee: Employee) {
    return drafts[employee.id] ?? draftOf(employee)
  }

  function changeDraft(employee: Employee, next: Partial<EmployeeDraft>) {
    setSaveError("")
    setDrafts((current) => {
      const merged = { ...(current[employee.id] ?? draftOf(employee)), ...next }
      if (next.outletId !== undefined)
        // A new placement starts today by default; reverting restores the original date.
        merged.effectiveFrom =
          next.outletId === employee.outletId ? employee.effectiveFrom : TODAY
      return { ...current, [employee.id]: merged }
    })
  }

  function discard(employee: Employee) {
    setSaveError("")
    setDrafts(({ [employee.id]: _removed, ...rest }) => rest)
  }

  function save(employee: Employee) {
    const draft = draftFor(employee)
    if (!draft.effectiveFrom) {
      setSaveError("Isi tanggal berlaku mulai.")
      return
    }
    setPending({ id: employee.id, kind: "save" })
    later(() => {
      patch(employee.id, {
        outletId: draft.outletId,
        effectiveFrom: draft.effectiveFrom,
        phone: draft.phone.trim() || null,
      })
      discard(employee)
      setPending(null)
      show("Perubahan tersimpan")
    }, SAVE_DELAY_MS)
  }

  function deactivate(employee: Employee, reason: string) {
    setDeactivateId("")
    void request((current) =>
      api.setMemberActive(current, employee.id, { is_active: false })
    ).then((result) => {
      if (!result.ok) return show(errorText(result))
      // [BELUM PASTI] PATCH /access/members/{m} takes no reason; preview only.
      patch(employee.id, { deactivatedReason: reason })
      show(`Akses ${employee.name} dinonaktifkan`)
    })
  }

  function reactivate(employee: Employee) {
    void request((current) =>
      api.setMemberActive(current, employee.id, { is_active: true })
    ).then((result) =>
      show(
        result.ok
          ? `Akses ${employee.name} diaktifkan kembali`
          : errorText(result)
      )
    )
  }

  /** Fixture client for the selected employee; toasts on success. */
  function accessClient(employee: Employee): AccessClient {
    const id = employee.id
    const actorRole = readOnly ? "supervisor" : "owner"
    const toastOn =
      <T,>(message: string) =>
      (result: api.ApiResult<T>) => {
        if (result.ok) show(message)
        return result
      }
    return {
      changeRole: (payload) =>
        request((current) => api.changeRole(current, id, payload)).then(
          toastOn(
            `Peran ${employee.name} diubah ke ${ROLE_LABELS[payload.role]}`
          )
        ),
      replaceScope: (payload) =>
        request((current) =>
          api.replaceSupervisorScope(current, id, payload)
        ).then(toastOn("Outlet Supervisor tersimpan")),
      reissue: (payload) =>
        request(
          (current) => api.reissueInvitation(current, id, payload),
          SEND_DELAY_MS
        ).then(toastOn(`Undangan terkirim ke ${maskEmail(payload.email)}`)),
      issueEmailChangeLink: (password, requestedViewerRole) =>
        request((current) =>
          api.issueActiveMemberEmailChangeLink(current, id, {
            password,
            token: createEmailChangeToken(),
            viewerRole: requestedViewerRole,
          })
        ).then((result) => {
          if (!result.ok) {
            show(errorText(result))
            return result
          }
          const link: PreviewEmailChangeLink = {
            ...result.body,
            status: "active",
          }
          const revoked = upsertEmailChangeLink(link)
          for (const previous of revoked)
            recordEmailChangeEvent(previous, "email-link-revoked", actorRole)
          recordEmailChangeEvent(link, "email-link-created", actorRole)
          show("Tautan ubah email dibuat")
          return result
        }),
      revokeEmailChangeLink: (link, requestedViewerRole) =>
        request((current) =>
          api.revokeActiveMemberEmailChangeLink(current, link)
        ).then((result) => {
          if (!result.ok) {
            show(errorText(result))
            return result
          }
          updateEmailChangeLink(link.token, { status: "revoked" })
          recordEmailChangeEvent(
            link,
            "email-link-revoked",
            requestedViewerRole
          )
          show("Tautan ubah email dicabut")
          return result
        }),
      copyEmailChangeLink: async (url) => copyToClipboard(url),
      cancelInvitation: () =>
        request((current) => api.cancelInvitation(current, id)).then(
          toastOn("Undangan dibatalkan")
        ),
      revokeMember: () =>
        request((current) => api.revokeMember(current, id)).then(
          toastOn(`Akses ${employee.name} dicabut`)
        ),
      issueReset: (password) =>
        request((current) => api.issuePasswordReset(current, id, { password })),
      revokeReset: (resetId, password) =>
        request((current) =>
          api.revokePasswordReset(current, resetId, { password })
        ).then(toastOn("Tautan reset dicabut")),
      previewDeletion: () =>
        request((current) => api.previewDeletion(current, id)),
      deletePermanently: (payload) =>
        request((current) => api.deletePermanently(current, id, payload)).then(
          toastOn(`${employee.name} dihapus permanen`)
        ),
      link: (memberId) =>
        request((current) =>
          api.linkMemberToEmployee(current, memberId, {
            employee_id: api.profileApiId(employee),
          })
        ).then(toastOn(`Akun terhubung ke ${employee.name}`)),
      unlink: () =>
        request((current) => api.unlinkMemberEmployee(current, id)).then(
          toastOn(`Akun dilepas dari ${employee.name}`)
        ),
    }
  }

  function addEmployee(input: NewEmployeeInput) {
    sequence.current += 1
    const id = `new-${sequence.current}`
    const employee: Employee = {
      id,
      name: input.name.trim(),
      email: input.email.trim() || null,
      phone: input.phone.trim() || null,
      outletId: input.outletId,
      effectiveFrom: input.effectiveFrom,
      role: input.role,
      scopeOutletIds: input.role === "supervisor" ? input.scopeOutletIds : [],
      account: "none",
      lastAttendanceAt: null,
      monthDays: 0,
      monthMinutes: 0,
      ...(input.sendInvite ? inviteFields(id, sequence.current) : {}),
    }
    setEmployees((current) => [employee, ...current])
    setAddOpen(false)
    setSelection([])
    setUrl({
      tab: tabOf(employee.account),
      id,
      q: "",
      outlet: "all",
      role: "all",
    })
    show(
      input.sendInvite
        ? "Karyawan ditambahkan · undangan terkirim"
        : "Karyawan ditambahkan"
    )
  }

  /** Remembers the opener: Safari and jsdom do not focus a clicked button. */
  function openAdd(event?: { currentTarget: EventTarget | null }) {
    const opener = event?.currentTarget ?? document.activeElement
    addTrigger.current = opener instanceof HTMLElement ? opener : null
    setAddOpen(true)
  }

  const deactivating = employees.find(
    (employee) => employee.id === deactivateId
  )
  const selectedDraft = selected ? draftFor(selected) : null
  const dirty = Boolean(
    selected && selectedDraft && isDraftDirty(selected, selectedDraft)
  )

  return (
    <main className="flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 overflow-hidden p-5">
      <PageHeader
        actions={
          readOnly ? undefined : (
            <Button
              disabled={simulation === "memuat" || simulation === "gagal"}
              onClick={(event) => openAdd(event)}
              type="button"
            >
              <UserPlus aria-hidden="true" data-icon="inline-start" />
              Tambah karyawan
            </Button>
          )
        }
        className="shrink-0 md:min-h-8 md:items-center"
        description={
          readOnly
            ? `Tampilan Supervisor, hanya baca · Outlet yang dapat Anda akses: ${SUPERVISOR_OUTLET_IDS.map(outletName).join(", ")}`
            : undefined
        }
        title="Karyawan"
      />

      <KpiTabs
        className="grid-cols-4"
        controls="karyawan-list"
        idPrefix="karyawan-tab"
        items={KPI_TABS.map(({ id, label }) => ({
          id,
          label,
          value: summary[id].count,
          hint: summary[id].hint,
          muted: id === "deactivated",
        }))}
        label="Status akun karyawan"
        loading={simulation === "memuat"}
        onSelect={chooseTab}
        selected={url.tab}
      />

      <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
        <EmployeeList
          bulkPending={bulkPending}
          canAdd={!readOnly}
          canBulk={!readOnly}
          filters={url}
          rows={rows}
          selectedId={selected?.id ?? ""}
          selection={selection}
          simulation={simulation}
          tab={url.tab}
          totalCount={ready ? scoped.length : -1}
          onAdd={openAdd}
          onBulkInvite={() => bulk("invite")}
          onBulkResend={() => bulk("resend")}
          onClearSelection={() => setSelection([])}
          onFiltersChange={(next) => setUrl({ ...next, id: "" }, "q" in next)}
          onResetFilters={() =>
            setUrl({ q: "", outlet: "all", role: "all", id: "" })
          }
          onRetry={onRetry}
          onSelect={select}
          onToggle={(id) =>
            setSelection((current) =>
              current.includes(id)
                ? current.filter((value) => value !== id)
                : [...current, id]
            )
          }
          onToggleAll={(checked) =>
            setSelection(checked ? rows.map((row) => row.id) : [])
          }
        />
        <section
          aria-label="Rincian karyawan"
          className="col-span-5 min-h-0 min-w-0"
        >
          {simulation === "memuat" ? (
            <Card
              aria-label="Memuat rincian…"
              className="h-full gap-5 p-5 nexus:gap-5 motion-reduce:transition-none nexus:motion-reduce:transition-none"
            >
              <Skeleton className="h-10 w-2/3 motion-reduce:animate-none" />
              <Skeleton className="h-28 motion-reduce:animate-none" />
              <Skeleton className="h-24 motion-reduce:animate-none" />
              <Skeleton className="h-14 motion-reduce:animate-none" />
            </Card>
          ) : selected && selectedDraft ? (
            <EmployeeDetail
              access={{
                client: accessClient(selected),
                employees,
                looseMembers: store.looseMembers,
                reset: api.activeReset(store, selected.id),
                emailChangeLink: [...emailChangeLinks]
                  .reverse()
                  .find((link) => link.employeeId === selected.id),
              }}
              actions={{
                onResend: () => resend(selected),
                onInvite: (email) => invite(selected, email),
                onCopyLink: () => void copyLink(selected),
                onDeactivate: () => setDeactivateId(selected.id),
                onReactivate: () => reactivate(selected),
                onDraftChange: (next) => changeDraft(selected, next),
                onSave: () => save(selected),
                onDiscard: () => discard(selected),
              }}
              dirty={dirty}
              draft={selectedDraft}
              employee={selected}
              pending={pending?.id === selected.id ? pending.kind : ""}
              readOnly={readOnly}
              saveError={saveError}
              usesKiosk={usesKiosk}
            />
          ) : (
            <Card className="grid h-full place-items-center p-5 text-center motion-reduce:transition-none nexus:motion-reduce:transition-none">
              <p className="text-caption">
                {simulation === "gagal"
                  ? "Rincian tersedia setelah data dimuat."
                  : scoped.length === 0
                    ? "Rincian karyawan tampil di sini."
                    : "Pilih karyawan untuk melihat rinciannya."}
              </p>
            </Card>
          )}
        </section>
      </div>

      {!readOnly && (
        <AddEmployeeDialog
          onOpenChange={setAddOpen}
          onSubmit={addEmployee}
          open={addOpen}
          returnFocus={addTrigger}
        />
      )}
      <DeactivateDialog
        name={deactivating?.name ?? ""}
        onConfirm={(reason) => deactivating && deactivate(deactivating, reason)}
        onOpenChange={(open) => !open && setDeactivateId("")}
        open={Boolean(deactivating)}
      />
      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </main>
  )
}

function errorText(result: { body: api.ApiFailure }) {
  return Object.values(result.body.errors).flat().join(" ")
}

function recordEmailChangeEvent(
  link: PreviewEmailChangeLink,
  type: "email-link-created" | "email-link-revoked",
  viewerRole: "owner" | "supervisor"
) {
  const actorName =
    viewerRole === "owner" ? "Pemilik Contoh" : "Supervisor Contoh"
  const created = type === "email-link-created"
  const event: PreviewActivityEvent = {
    id: `${type}:${link.token}`,
    type,
    occurredAt: ACTIVITY_OCCURRED_AT,
    actorName,
    employeeId: link.employeeId,
    employeeName: link.employeeName,
    outletId: link.outletId,
    outletName: link.outletName,
    changes: [
      {
        field: "Status tautan",
        before: created ? "Belum dibuat" : "Aktif",
        after: created
          ? `Aktif sampai ${emailChangeExpiry(link.expiresAt)}`
          : "Dicabut",
      },
    ],
  }
  upsertPreviewActivityEvent(event)
}

async function copyToClipboard(value: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // Try the selection-based fallback below.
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
