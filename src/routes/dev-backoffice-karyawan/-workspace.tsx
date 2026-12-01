import { Archive, RefreshCw, UserPlus } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { DetailDrawer } from "@/components/backoffice/detail-drawer"
import { KpiTabs } from "@/components/backoffice/kpi-tabs"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  BackofficeToast,
  type BackofficeToastAction,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-mobile"
import { AddEmployeeDialog, type NewEmployeeInput } from "./-add-sheet"
import {
  copyToClipboard,
  type EmailLinkView,
  failureText,
  type KaryawanDataSource,
  type KaryawanSnapshot,
  type MutationResult,
  type ProfileDeletionPreview,
} from "./-data"
import { DeactivateDialog, ReactivateDialog } from "./-deactivate-dialog"
import { EmployeeDetail, EmployeeDetailSkeleton } from "./-detail"
import {
  ageInDays,
  draftOf,
  EMPTY_SNAPSHOT,
  effectiveStatus,
  isDraftDirty,
  KPI_TABS,
  maskEmail,
  ROLE_LABELS,
  tabOf,
} from "./-fixture"
import { EmployeeList, type ListFilters } from "./-list"
import type {
  Employee,
  EmployeeDraft,
  KaryawanOutlet,
  KpiSummary,
  KpiTab,
  MonthSummary,
  Role,
} from "./-types"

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

export type KaryawanWorkspaceProps = {
  dataSource: KaryawanDataSource
  /** The signed-in member id, so the page can hide self-management. */
  selfMembershipId?: number
  /**
   * The signed-in role. Supervisor keeps read access plus email-change links
   * for the employees in their scope; every other management control is Owner.
   */
  viewerRole: "owner" | "supervisor"
  /**
   * The production page already renders its own `PageHeader` inside
   * `BackofficePage`; the preview draws its own. Skip the duplicate in prod.
   */
  embedded?: boolean
  /** Hide every control and show the inline 403 message. */
  forbidden?: boolean
  onToast: (message: string, action?: BackofficeToastAction) => void
}

/**
 * The Karyawan workspace: roster, KPI tabs, detail and the account dialogs.
 * Data flows in through `KaryawanWorkspaceProps.dataSource`, so the DEV preview
 * runs on fixtures and the production page on the real API.
 */
export function KaryawanWorkspace({
  dataSource,
  embedded = false,
  forbidden = false,
  onToast,
  viewerRole,
  selfMembershipId,
}: KaryawanWorkspaceProps) {
  const isOwner = viewerRole === "owner"
  const bootstrap = useRef(dataSource.bootstrap?.() ?? null)
  const boot = bootstrap.current
  const [status, setStatus] = useState<
    "loading" | "ready" | "error" | "forbidden"
  >(
    boot
      ? boot.ok
        ? "ready"
        : boot.status === 403
          ? "forbidden"
          : "error"
      : "loading"
  )
  const [loadError, setLoadError] = useState(
    boot && !boot.ok ? failureText(boot) : ""
  )
  const [snapshot, setSnapshot] = useState<KaryawanSnapshot>(
    boot?.ok ? boot.body : EMPTY_SNAPSHOT
  )
  const [url, setUrlState] = useState<UrlState>(() => readUrlState())
  const [pending, setPending] = useState<{
    id: string
    kind: "resend" | "invite" | "save" | "deactivate" | "reactivate"
  } | null>(null)
  const [saveError, setSaveError] = useState("")
  const [dialogError, setDialogError] = useState("")
  const [drafts, setDrafts] = useState<Record<string, EmployeeDraft>>({})
  const [addOpen, setAddOpen] = useState(false)
  const [archivedMode, setArchivedMode] = useState(false)
  const [archivedEmployees, setArchivedEmployees] = useState<Employee[]>([])
  const [archiveTarget, setArchiveTarget] = useState<Employee | null>(null)
  const [archivePreview, setArchivePreview] =
    useState<ProfileDeletionPreview | null>(null)
  const [profilePreviews, setProfilePreviews] = useState<
    Record<string, ProfileDeletionPreview>
  >({})
  /** Employee id whose deletion preview failed; loading is derived per id. */
  const [previewErrorId, setPreviewErrorId] = useState("")
  const [archivePending, setArchivePending] = useState(false)
  const [identityDeleteOpen, setIdentityDeleteOpen] = useState(false)
  const [identityConfirmName, setIdentityConfirmName] = useState("")
  const [identityDeleteError, setIdentityDeleteError] = useState("")
  const [deactivateId, setDeactivateId] = useState("")
  const [reactivateId, setReactivateId] = useState("")
  /** Below `md` the detail opens as a full-height sheet instead of a column. */
  const isMobile = useIsMobile()
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const [bulkPending, setBulkPending] = useState<"" | "invite" | "resend">("")
  const [selection, setSelection] = useState<string[]>([])
  /** Month totals and the last check-in, from the summary endpoint. */
  const [summaries, setSummaries] = useState<Record<string, MonthSummary>>({})
  const ticket = useRef(0)
  /**
   * The API returns a one-time activation token only in the mutation response,
   * never in GET /access, so every refetch wipes it from the snapshot. Tokens
   * issued while this page is open live here and are merged back after each
   * load while the account stays invited; they never touch storage or the URL.
   */
  const issuedTokens = useRef(
    new Map<string, { token: string; issuedAt: number }>()
  )

  const rememberToken = useCallback((employeeId: string, token: string) => {
    issuedTokens.current.set(employeeId, { token, issuedAt: Date.now() })
  }, [])

  /** Re-attach session-issued tokens after a refetch replaces the roster. */
  const applySnapshot = useCallback(
    (body: KaryawanSnapshot): KaryawanSnapshot => {
      if (!issuedTokens.current.size) return body
      return {
        ...body,
        employees: body.employees.map((employee) => {
          const issued = issuedTokens.current.get(employee.id)
          if (!issued) return employee
          if (effectiveStatus(employee) !== "invited") {
            // Accepted, cancelled, revoked or expired: the token is dead.
            issuedTokens.current.delete(employee.id)
            return employee
          }
          return employee.activationToken
            ? employee
            : { ...employee, activationToken: issued.token }
        }),
      }
    },
    []
  )

  const load = useCallback(
    (options: { force?: boolean } = {}) => {
      const current = ++ticket.current
      // The preview answers synchronously; keep its retry instant like before.
      // A forced reload (Muat ulang) must reach the server, so it skips the seed.
      const sync = options.force ? null : dataSource.bootstrap?.()
      if (sync) {
        if (sync.ok) {
          setSnapshot(applySnapshot(sync.body))
          setStatus("ready")
          setLoadError("")
        } else {
          setLoadError(failureText(sync))
          setStatus("error")
        }
        return
      }
      setStatus("loading")
      setLoadError("")
      void dataSource.load(options).then((result) => {
        if (ticket.current !== current) return
        if (!result.ok) {
          // A 403 keeps the page and shows the inline "no access" state.
          if (result.status === 403) {
            setStatus("forbidden")
            return
          }
          setLoadError(failureText(result))
          setStatus("error")
          return
        }
        setSnapshot(applySnapshot(result.body))
        setStatus("ready")
      })
    },
    [applySnapshot, dataSource]
  )

  // Keep the silent refresh on a ref so the effect does not re-run when the
  // data source hands back a new callback identity.
  const backgroundRevalidate = useRef(dataSource.backgroundRevalidate)
  backgroundRevalidate.current = dataSource.backgroundRevalidate

  useEffect(() => {
    if (forbidden) {
      setStatus("ready")
      setSnapshot(EMPTY_SNAPSHOT)
      return
    }
    // A bootstrap result is already on screen; refresh it silently so a
    // revisited page renders cached data at once but still revalidates.
    if (bootstrap.current) {
      if (bootstrap.current.ok && backgroundRevalidate.current) {
        backgroundRevalidate.current((result) => {
          if (result.ok) setSnapshot(applySnapshot(result.body))
        })
      }
      return
    }
    load()
    return () => {
      ticket.current += 1
    }
  }, [applySnapshot, forbidden, load])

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

  // The preview store notifies after an email change in another tab.
  useEffect(() => {
    if (!dataSource.subscribe) return
    return dataSource.subscribe(() => {
      if (bootstrap.current?.ok || status === "ready") void load()
    })
  }, [dataSource, load, status])

  const employees = archivedMode ? archivedEmployees : snapshot.employees
  const ready = status === "ready"

  // Production receives an already-scoped roster from the server. The preview
  // models the Supervisor scope locally, so it filters by the fixture outlets.
  const scoped = useMemo(() => {
    const supervisorOutlets = dataSource.capabilities.supervisorOutletIds
    if (viewerRole !== "supervisor" || !supervisorOutlets) return employees
    return employees.filter((employee) =>
      supervisorOutlets.includes(employee.outletId)
    )
  }, [dataSource, employees, viewerRole])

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
        hint: ready && oldest ? `tertua ${oldest} hari` : "",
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
      if (
        archivedMode
          ? !employee.archivedAt
          : tabOf(effectiveStatus(employee)) !== url.tab
      )
        return false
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
  }, [archivedMode, ready, scoped, url])

  const selected = rows.find((employee) => employee.id === url.id) ?? rows[0]

  const selectedId = selected?.id ?? ""
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const selectedPreviewCached = Boolean(
    selectedId && profilePreviews[selectedId]
  )
  // Loading is derived for the employee on screen, so switching employees
  // while a request is in flight can never leave a stale "loading" behind.
  const previewLoading =
    isOwner &&
    !archivedMode &&
    Boolean(selectedId) &&
    !selectedPreviewCached &&
    previewErrorId !== selectedId
  const previewError = Boolean(selectedId) && previewErrorId === selectedId

  useEffect(() => {
    const employee = selectedRef.current
    const id = selectedId
    if (!isOwner || archivedMode || !employee || selectedPreviewCached) return
    if (employee.id !== id) return
    let current = true
    void Promise.resolve(dataSource.previewProfile(employee))
      .then((result) => {
        if (!current) return
        if (result?.ok) {
          setProfilePreviews((cache) => ({ ...cache, [id]: result.body }))
          setPreviewErrorId((failed) => (failed === id ? "" : failed))
        } else setPreviewErrorId(id)
      })
      .catch(() => {
        if (current) setPreviewErrorId(id)
      })
    return () => {
      current = false
    }
  }, [archivedMode, dataSource, isOwner, selectedId, selectedPreviewCached])

  // The detail header and "Presensi bulan ini" read from the summary endpoint.
  useEffect(() => {
    // The preview bootstrap already carries these totals.
    if (!selected || summaries[selected.id]) return
    const employee = selected
    void dataSource.monthSummary(employee).then((result) => {
      if (!result.ok) return
      setSummaries((current) =>
        current[employee.id]
          ? current
          : { ...current, [employee.id]: result.body }
      )
    })
  }, [dataSource, selected, summaries])

  /** The row the detail renders: the row itself plus any server summary. */
  const detailEmployee = useMemo(() => {
    if (!selected) return selected
    const summary = summaries[selected.id]
    if (!summary) return selected
    return {
      ...selected,
      lastAttendanceAt: summary.lastAttendanceAt,
      monthDays: summary.daysPresent,
      monthMinutes: summary.workedMinutes,
    }
  }, [selected, summaries])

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

  /** Refetch the roster after a successful mutation. */
  const refresh = useCallback(async () => {
    const result = await dataSource.load({ force: true })
    if (result.ok) setSnapshot(applySnapshot(result.body))
    return result
  }, [applySnapshot, dataSource])

  /** Muat ulang: always fetch fresh data for the list on screen. */
  function reload() {
    if (archivedMode) {
      void showArchived()
      return
    }
    load({ force: true })
  }

  async function showArchived() {
    const result = await dataSource.loadArchived()
    if (!result.ok) {
      onToast(failureText(result))
      return
    }
    setArchivedEmployees(result.body)
    setArchivedMode(true)
    setUrl({ id: "", outlet: "all", role: "all" })
  }

  function showActive() {
    setArchivedMode(false)
    setUrl({ tab: "active", id: "", outlet: "all", role: "all" })
    load()
  }

  async function inspectProfile(employee: Employee) {
    const cached = profilePreviews[employee.id]
    const result = cached
      ? { ok: true as const, body: cached }
      : await dataSource.previewProfile(employee)
    if (!result.ok) {
      setPreviewErrorId(employee.id)
      return
    }
    setProfilePreviews((current) => ({
      ...current,
      [employee.id]: result.body,
    }))
    setArchiveTarget(employee)
    setArchivePreview(result.body)
  }

  async function inspectIdentityDelete(employee: Employee) {
    const cached = profilePreviews[employee.id]
    const result = cached
      ? { ok: true as const, body: cached }
      : await dataSource.previewProfile(employee)
    if (!result.ok) {
      setPreviewErrorId(employee.id)
      return
    }
    setProfilePreviews((current) => ({
      ...current,
      [employee.id]: result.body,
    }))
    setArchiveTarget(employee)
    setArchivePreview(result.body)
    setIdentityConfirmName("")
    setIdentityDeleteError("")
    setIdentityDeleteOpen(true)
  }

  async function commitIdentityDelete() {
    if (!archiveTarget || !archivePreview?.can_delete_identity) return
    setArchivePending(true)
    setIdentityDeleteError("")
    const result = await dataSource.deleteIdentity(
      archiveTarget,
      archiveTarget.name
    )
    setArchivePending(false)
    if (!result.ok) {
      setIdentityDeleteError(failureText(result))
      const fresh = await dataSource.previewProfile(archiveTarget)
      if (fresh.ok) setArchivePreview(fresh.body)
      return
    }
    const name = archiveTarget.name
    setIdentityDeleteOpen(false)
    setArchiveTarget(null)
    setArchivePreview(null)
    setArchivedMode(false)
    setArchivedEmployees((current) =>
      current.filter((row) => row.id !== archiveTarget.id)
    )
    setProfilePreviews((current) => {
      const { [archiveTarget.id]: _removed, ...rest } = current
      return rest
    })
    setUrl({ id: "" })
    await refresh()
    onToast(`${name} dihapus permanen`)
  }

  async function retryProfilePreview(employee: Employee) {
    // Clearing the error re-derives "loading" and lets the effect refetch.
    setPreviewErrorId((failed) => (failed === employee.id ? "" : failed))
  }

  async function commitProfileAction() {
    if (!archiveTarget || !archivePreview) return
    setArchivePending(true)
    const result =
      archivePreview.mode === "delete"
        ? await dataSource.deleteProfile(archiveTarget)
        : await dataSource.archiveProfile(archiveTarget)
    setArchivePending(false)
    if (!result.ok) {
      onToast(failureText(result))
      const fresh = await dataSource.previewProfile(archiveTarget)
      if (fresh.ok) setArchivePreview(fresh.body)
      return
    }
    setArchiveTarget(null)
    setArchivePreview(null)
    setProfilePreviews((current) => {
      const { [archiveTarget.id]: _removed, ...rest } = current
      return rest
    })
    onToast(
      archivePreview.mode === "delete"
        ? "Karyawan dihapus permanen"
        : "Karyawan diarsipkan"
    )
    if (archivedMode) {
      setArchivedEmployees((current) =>
        current.filter((employee) => employee.id !== archiveTarget.id)
      )
    } else {
      await refresh()
    }
  }

  async function restoreProfile(employee: Employee) {
    setArchivePending(true)
    const result = await dataSource.restoreProfile(employee)
    setArchivePending(false)
    if (!result.ok) {
      onToast(failureText(result))
      return
    }
    setArchivedEmployees((current) =>
      current.filter((row) => row.id !== employee.id)
    )
    onToast("Karyawan dipulihkan. Atur ulang outlet utamanya.")
    if (archivedMode) setArchivedMode(false)
    await refresh()
  }

  const patch = useCallback((id: string, changes: Partial<Employee>) => {
    setSnapshot((current) => ({
      ...current,
      employees: current.employees.map((employee) =>
        employee.id === id ? { ...employee, ...changes } : employee
      ),
    }))
  }, [])

  function chooseTab(tab: KpiTab) {
    setSelection([])
    setSaveError("")
    setUrl({ tab, id: "" })
  }

  function select(id: string) {
    setSaveError("")
    setUrl({ id })
    if (isMobile) setMobileDetailOpen(true)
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

  const deactivating = employees.find(
    (employee) => employee.id === deactivateId
  )
  const reactivating = employees.find(
    (employee) => employee.id === reactivateId
  )
  /**
   * Wraps the per-employee client: a successful mutation refetches the roster
   * and shows a toast, so a fixture change and an API change behave the same.
   */
  const clientFor = useCallback(
    (employee: Employee) => {
      const base = dataSource.accessClient(employee)
      const wrap = <T,>(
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
          wrap(
            () => base.revokeReset(resetId, password),
            "Tautan reset dicabut"
          ),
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
    },
    [dataSource, onToast, refresh]
  )

  const selectedDraft = selected ? draftFor(selected) : null
  const dirty = Boolean(
    selected &&
      selectedDraft &&
      isDraftDirty(selected, selectedDraft, {
        knowsEffectiveFrom: dataSource.capabilities.knowsEffectiveFrom,
      })
  )

  const canManage = isOwner && !forbidden
  const readOnly = !canManage
  const loading = status === "loading"

  /** Rendered inline on `md`+ and inside the full-height drawer below `md`. */
  const detailSection = loading ? (
    <EmployeeDetailSkeleton />
  ) : detailEmployee && selectedDraft && selected ? (
    <EmployeeDetail
      access={{
        canIssueEmailChangeLink:
          !forbidden &&
          dataSource.capabilities.canIssueEmailChangeLink(selected, viewerRole),
        client: clientFor(selected),
        emailChangeUrl: dataSource.emailChangeUrl,
        emailLink: snapshot.emailLinksByEmployee[selected.id],
        employees,
        looseMembers: snapshot.looseMembers,
        outlets: snapshot.outlets,
        rekapHref: dataSource.rekapHref,
        reset: snapshot.resetsByEmployee[selected.id],
        roleGuard: (employee, nextRole) =>
          dataSource.capabilities.roleGuard(employees, employee, nextRole),
        selfId: selfMembershipId,
        viewerRole,
        emailSending: dataSource.capabilities.emailSending,
      }}
      actions={{
        onResend: () => void reissue(selected),
        onInvite: (email) => void invite(selected, email),
        onCopyLink: () => void copyLink(selected),
        onCopyResetLink: (url) => void copyResetLink(url),
        onDeactivate: () => setDeactivateId(selected.id),
        onReactivate: () => setReactivateId(selected.id),
        onDraftChange: (next) => changeDraft(selected, next),
        onSave: () => void save(selected),
        onDiscard: () => discard(selected),
        onArchive: () => void inspectProfile(selected),
        onDeleteIdentity: () => void inspectIdentityDelete(selected),
        onRetryArchivePreview: () => void retryProfilePreview(selected),
        archivePreview: profilePreviews[selected.id] ?? null,
        previewLoading,
        previewError,
        onRestore: () => void restoreProfile(selected),
        archived: archivedMode,
        archivePending,
      }}
      dirty={dirty && !archivedMode}
      draft={selectedDraft}
      employee={detailEmployee}
      pending={
        pending?.id === selected.id &&
        pending.kind !== "deactivate" &&
        pending.kind !== "reactivate"
          ? pending.kind
          : ""
      }
      readOnly={readOnly || archivedMode}
      saveError={saveError}
      showPhone={dataSource.capabilities.phone}
    />
  ) : (
    <Card className="grid h-full place-items-center p-5 text-center motion-reduce:transition-none nexus:motion-reduce:transition-none">
      <p className="text-caption">
        {scoped.length === 0
          ? "Rincian karyawan tampil di sini."
          : "Pilih karyawan untuk melihat rinciannya."}
      </p>
    </Card>
  )

  if (forbidden || status === "forbidden")
    return (
      <Card className="grid min-h-40 place-items-center p-6 text-center">
        <p className="text-label">Anda tidak punya akses ke bagian ini.</p>
      </Card>
    )

  return (
    <>
      {!embedded && (
        <PageHeader
          actions={
            canManage ? (
              <div className="flex items-center gap-2">
                <Button
                  onClick={() =>
                    archivedMode ? showActive() : void showArchived()
                  }
                  type="button"
                  variant="outline"
                >
                  <Archive aria-hidden="true" data-icon="inline-start" />
                  {archivedMode ? "Kembali ke aktif" : "Arsip"}
                </Button>
                <Button
                  disabled={status === "loading" || status === "error"}
                  onClick={() => reload()}
                  type="button"
                  variant="outline"
                >
                  <RefreshCw aria-hidden="true" data-icon="inline-start" />
                  Muat ulang
                </Button>
                <Button
                  disabled={status === "loading" || status === "error"}
                  onClick={(event) => openAdd(event)}
                  type="button"
                >
                  <UserPlus aria-hidden="true" data-icon="inline-start" />
                  Tambah karyawan
                </Button>
              </div>
            ) : undefined
          }
          className="shrink-0 md:min-h-8 md:items-center"
          description={
            readOnly
              ? supervisorDescription(
                  dataSource.capabilities.supervisorOutletIds,
                  snapshot.outlets
                )
              : "Profil karyawan, status akun, dan tautan undangan. Semua tautan disalin dan dibagikan sendiri, tidak dikirim lewat email."
          }
          title="Karyawan"
        />
      )}

      {embedded && canManage && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            onClick={() => (archivedMode ? showActive() : void showArchived())}
            type="button"
            variant="outline"
          >
            <Archive aria-hidden="true" data-icon="inline-start" />
            {archivedMode ? "Kembali ke aktif" : "Arsip"}
          </Button>
          <Button
            disabled={status === "loading" || status === "error"}
            onClick={() => reload()}
            type="button"
            variant="outline"
          >
            <RefreshCw aria-hidden="true" data-icon="inline-start" />
            Muat ulang
          </Button>
          <Button
            disabled={status === "loading" || status === "error"}
            onClick={(event) => openAdd(event)}
            type="button"
          >
            <UserPlus aria-hidden="true" data-icon="inline-start" />
            Tambah karyawan
          </Button>
        </div>
      )}

      {status === "error" ? (
        <Card className="grid min-h-40 place-items-center p-6 text-center">
          <div className="flex flex-col items-center gap-3">
            <p className="text-label">
              {loadError || "Data karyawan belum dapat dimuat."}
            </p>
            <Button onClick={() => load()} type="button" variant="outline">
              <RefreshCw aria-hidden="true" data-icon="inline-start" />
              Coba lagi
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {archivedMode && (
            <p className="text-body text-muted-foreground">
              Arsip karyawan · {archivedEmployees.length}
            </p>
          )}
          {!archivedMode && (
            <KpiTabs
              className="grid-cols-2 gap-3 md:grid-cols-4 md:gap-5"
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
              loading={status === "loading"}
              onSelect={chooseTab}
              selected={url.tab}
            />
          )}

          <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
            {loading ? (
              <ListSkeleton />
            ) : (
              <EmployeeList
                bulkPending={bulkPending}
                canAdd={canManage}
                canBulk={canManage && dataSource.capabilities.bulk}
                filters={url}
                onAdd={openAdd}
                onBulkInvite={() => void bulk("invite")}
                onBulkResend={() => void bulk("resend")}
                onClearSelection={() => setSelection([])}
                onFiltersChange={(next) =>
                  setUrl({ ...next, id: "" }, "q" in next)
                }
                onResetFilters={() =>
                  setUrl({ q: "", outlet: "all", role: "all", id: "" })
                }
                onRetry={() => load()}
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
                outlets={snapshot.outlets}
                rows={rows}
                selectedId={selected?.id ?? ""}
                selection={selection}
                showPhone={dataSource.capabilities.phone}
                simulation={loading ? "memuat" : "berisi"}
                tab={url.tab}
                totalCount={ready ? scoped.length : -1}
              />
            )}

            <section
              aria-label="Rincian karyawan"
              className="col-span-5 hidden min-h-0 min-w-0 md:block"
            >
              {detailSection}
            </section>
          </div>
        </>
      )}

      <DetailDrawer
        description={
          detailEmployee ? `Rincian ${detailEmployee.name}` : "Rincian karyawan"
        }
        onClose={() => setMobileDetailOpen(false)}
        open={isMobile && mobileDetailOpen && Boolean(detailEmployee)}
        title={detailEmployee?.name ?? "Rincian karyawan"}
      >
        {detailSection}
      </DetailDrawer>

      {canManage && (
        <AddEmployeeDialog
          onOpenChange={setAddOpen}
          onSubmit={(input) => void addEmployee(input)}
          open={addOpen}
          outlets={snapshot.outlets}
          returnFocus={addTrigger}
          showPhone={dataSource.capabilities.phone}
          today={dataSource.todayDate()}
        />
      )}
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) {
            setArchiveTarget(null)
            setArchivePreview(null)
          }
        }}
        open={Boolean(archiveTarget && archivePreview && !identityDeleteOpen)}
      >
        <AlertDialogContent className="w-[calc(100vw-32px)] max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {archivePreview?.mode === "archive"
                ? `Arsipkan ${archiveTarget?.name}?`
                : `Hapus ${archiveTarget?.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {archivePreview?.mode === "archive"
                ? `${historySummary(archivePreview.history, archivePreview.history_dates)}.`
                : "Karyawan ini belum punya riwayat absensi. Profilnya akan dihapus permanen."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {archivePreview?.mode === "archive" && (
            <ul className="list-disc pl-5 text-body">
              <li>Tidak bisa login atau absen</li>
              <li>Hilang dari daftar aktif</li>
              <li>Rekap lama tetap tersedia</li>
            </ul>
          )}
          {archivePreview?.blocked_reason && (
            <Alert variant="destructive">
              <AlertDescription>
                {archivePreview.blocked_reason}
              </AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter className="flex-col-reverse sm:flex-row">
            <AlertDialogCancel disabled={archivePending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={archivePending || !archivePreview?.can_proceed}
              onClick={() => void commitProfileAction()}
            >
              {archivePreview?.mode === "archive"
                ? "Arsipkan"
                : "Hapus permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        onOpenChange={(open) => {
          setIdentityDeleteOpen(open)
          if (!open) {
            setIdentityConfirmName("")
            setIdentityDeleteError("")
            setArchiveTarget(null)
            setArchivePreview(null)
          }
        }}
        open={identityDeleteOpen}
      >
        <AlertDialogContent className="w-[calc(100vw-32px)] max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus permanen {archiveTarget?.name}?
            </AlertDialogTitle>
            {archivePreview?.identity_blocked_reason && (
              <Alert variant="destructive">
                <AlertDescription>
                  {identityBlockedText(archivePreview.identity_blocked_reason)}
                </AlertDescription>
              </Alert>
            )}
            <AlertDialogDescription>
              Riwayat yang tetap tercatat tanpa nama:{" "}
              {historySummary(
                archivePreview?.identity_history ?? {},
                archivePreview?.history_dates
              )}
              .
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-3 text-body">
            <p className="text-label">Yang dihapus selamanya</p>
            <ul className="list-disc pl-5">
              <li>
                Nama dan profil, akses login organisasi ini, PIN, dan undangan.
              </li>
              <li>Jadwal mulai hari ini dan semua foto bukti absen.</li>
            </ul>
            <p>
              Hari dan jam absen tetap dihitung di Rekap dengan nama “Karyawan
              terhapus”. Tidak bisa dipulihkan.
            </p>
            {!archivePreview?.identity_blocked_reason && (
              <label
                className="flex flex-col gap-1 text-caption"
                htmlFor="identity-delete-confirm"
              >
                Ketik nama karyawan untuk mengonfirmasi
                <Input
                  autoComplete="off"
                  autoFocus
                  className="h-11"
                  disabled={archivePending}
                  id="identity-delete-confirm"
                  onChange={(event) =>
                    setIdentityConfirmName(event.target.value)
                  }
                  value={identityConfirmName}
                />
              </label>
            )}
            {identityDeleteError && (
              <Alert variant="destructive">
                <AlertDescription role="alert">
                  {identityDeleteError}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <AlertDialogFooter className="flex-col-reverse sm:flex-row">
            <AlertDialogCancel disabled={archivePending}>
              {archivePreview?.identity_blocked_reason ? "Tutup" : "Batal"}
            </AlertDialogCancel>
            {!archivePreview?.identity_blocked_reason && (
              <Button
                disabled={
                  archivePending ||
                  !archivePreview?.can_delete_identity ||
                  identityConfirmName.trim().toLocaleLowerCase("id-ID") !==
                    (archiveTarget?.name.trim().toLocaleLowerCase("id-ID") ??
                      "")
                }
                onClick={() => void commitIdentityDelete()}
                type="button"
                variant="destructive"
              >
                {archivePending ? "Menghapus…" : "Hapus permanen"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <DeactivateDialog
        error={dialogError}
        name={deactivating?.name ?? ""}
        onConfirm={(reason) =>
          deactivating && void deactivate(deactivating, reason)
        }
        onOpenChange={(open) => {
          if (!open) {
            setDeactivateId("")
            setDialogError("")
          }
        }}
        open={Boolean(deactivating)}
        pending={pending?.kind === "deactivate"}
        requireReason={dataSource.capabilities.deactivateReason}
      />
      <ReactivateDialog
        error={dialogError}
        name={reactivating?.name ?? ""}
        onConfirm={() => reactivating && void reactivate(reactivating)}
        onOpenChange={(open) => {
          if (!open) {
            setReactivateId("")
            setDialogError("")
          }
        }}
        open={Boolean(reactivating)}
        pending={pending?.kind === "reactivate"}
      />
    </>
  )
}

function historySummary(
  history: Record<string, number>,
  dates: Record<string, { first_date: string; last_date: string }> = {}
) {
  const labels: Record<string, string> = {
    attendance_days: "hari absen",
    leave_requests: "cuti",
    permission_requests: "izin",
    overtime_requests: "lembur",
    corrections: "koreksi",
    finalizations: "finalisasi",
    past_schedules: "jadwal",
    other_records: "referensi belum dipetakan",
  }
  return (
    Object.entries(history)
      .filter(([, count]) => count > 0)
      .map(([key, count]) => {
        const range = dates[key]
        const dateLabel = range
          ? ` (${formatHistoryRange(range.first_date, range.last_date)})`
          : ""
        return `${count} ${labels[key] ?? key}${dateLabel}`
      })
      .join(" · ") || "Tidak ada riwayat"
  )
}

function formatHistoryDate(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day))
}

function formatHistoryRange(first: string, last: string) {
  if (first === last) return formatHistoryDate(first)
  if (first.slice(0, 7) === last.slice(0, 7))
    return `${Number(first.slice(8))}–${formatHistoryDate(last)}`
  return `${formatHistoryDate(first)}–${formatHistoryDate(last)}`
}

function identityBlockedText(reason: string) {
  if (reason.includes("Owner/Supervisor"))
    return "Cabut peran Owner/Supervisor dulu di Akun & akses."
  if (reason.includes("absen keluar"))
    return "Selesaikan absen keluar dulu di Presensi."
  return reason
}

function ListSkeleton() {
  return (
    <section aria-label="Daftar karyawan" className="col-span-7 min-w-0">
      <Card className="flex h-full flex-col gap-3 p-4">
        <div aria-label="Memuat karyawan…" role="status">
          {[0, 1, 2, 3, 4].map((key) => (
            <Skeleton
              className="my-1.5 h-11 motion-reduce:animate-none"
              key={key}
            />
          ))}
        </div>
      </Card>
    </section>
  )
}

function supervisorDescription(
  outletIds: readonly string[] | undefined,
  outlets: readonly KaryawanOutlet[]
) {
  if (!outletIds?.length) return "Tampilan Supervisor, hanya baca."
  const names = outletIds
    .map((id) => outlets.find((outlet) => outlet.id === id)?.name)
    .filter(Boolean)
    .join(", ")
  return `Tampilan Supervisor, hanya baca · Outlet yang dapat Anda akses: ${names}`
}

export function KaryawanWorkspaceShell({
  dataSource,
  embedded,
  forbidden,
  selfMembershipId,
  viewerRole,
}: {
  dataSource: KaryawanDataSource
  embedded?: boolean
  forbidden?: boolean
  selfMembershipId?: number
  viewerRole: "owner" | "supervisor"
}) {
  const { toast, show, dismiss, hold } = useBackofficeToast()
  return (
    <>
      <KaryawanWorkspace
        dataSource={dataSource}
        embedded={embedded}
        forbidden={forbidden}
        onToast={show}
        selfMembershipId={selfMembershipId}
        viewerRole={viewerRole}
      />
      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </>
  )
}

export type { MutationResult }
