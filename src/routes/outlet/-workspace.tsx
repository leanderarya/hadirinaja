import { Archive, Plus } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { DetailDrawer } from "@/components/backoffice/detail-drawer"
import { PageHeader } from "@/components/backoffice/page-header"
import {
  BackofficeToast,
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
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-mobile"
import { ApiError } from "@/lib/api"
import type { Coordinates } from "@/lib/geofence"
import {
  getCachedSnapshot,
  invalidate,
  invalidatePrefix,
  isError,
  isForbidden as isForbiddenError,
  revalidate,
} from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import {
  type PolicyResponse,
  policyToday,
  policyTomorrow,
} from "@/lib/policy-editor"
import { useAppUpdateHold } from "@/lib/pwa/update-store"
import {
  currentFullOrganizationRules,
  fullOrganizationSubmission,
  fullOutletSubmissionOverrides,
  fullOverridesFromVersion,
  fullRulesFromConfiguration,
  fullScopeChanges,
  memberDirectory,
  sectionChangeReason,
  toOutletView,
  toOutletViews,
  versionExistsOn,
} from "./-adapters"
import {
  AddOutletSheet,
  type NewOutletInput,
  parseCoordinates,
} from "./-add-sheet"
import type { OutletDeletionPreview, OutletSource } from "./-api"
import {
  OutletSettingsDetail,
  type SettingsDetailError,
} from "./-detail"
import { OutletList } from "./-list"
import {
  clampRadius,
  formatPolicyRuleValue,
  FULL_POLICY_DEFAULTS,
  FULL_RULE_LABELS,
} from "./-rules"
import type {
  FullPolicyChange,
  Outlet,
  OutletPolicyFieldKey,
  OutletPolicyRules,
  Scope,
  SectionId,
} from "./-types"

const FORBIDDEN = "Anda tidak punya akses ke bagian ini."
const CONFLICT_MESSAGE =
  "Aturan baru saja diubah orang lain. Muat ulang untuk melihat nilai terbaru."
const OFFLINE_MESSAGE = "Belum tersimpan. Periksa koneksi lalu coba lagi."

const SECTION_LABELS: Record<Exclude<SectionId, "info">, string> = {
  location: "Lokasi",
  hours: "Jam absen",
  mode: "Cara absen",
  advanced: "Pengaturan lanjutan",
}

type Loaded = {
  outlets: Outlet[]
  archivedOutlets: Outlet[]
  businessUnits: Array<{ id: number; name: string }>
  /** actor_user_id -> name, from the member directory when available. */
  directory: Map<number, string>
  /** Per scope ("org" or an outlet id): the policy read for that scope. */
  policies: Record<string, PolicyResponse | null>
  /**
   * Organization policy when the role may read it; otherwise the tenant default
   * carried by an outlet read.
   */
  organizationFallback: PolicyResponse | null
}

/**
 * The one read the Outlet page needs: organization, members and every scope's
 * policy. Shared by the page (through the SWR cache) and the route prefetch so a
 * hover warms exactly the key the page later reads.
 */
export async function loadOutletData(
  source: OutletSource,
  readOnly: boolean
): Promise<Loaded> {
  const organization = await source.readOrganization()
  // The organization policy read and its history are Owner-only; a Supervisor
  // reads the outlet policy, whose `tenant_default` already carries the
  // organization values.
  const [orgPolicy, members, outletPolicies] = await Promise.all([
    readOnly ? Promise.resolve(null) : source.readPolicy(null),
    source.readMembers().catch(() => null),
    Promise.all(
      organization.outlets.map((outlet) => source.readPolicy(outlet.id))
    ),
  ])
  const policies: Loaded["policies"] = { org: orgPolicy }
  organization.outlets.forEach((outlet, index) => {
    policies[String(outlet.id)] = outletPolicies[index]
  })
  const views = toOutletViews(organization)
  return {
    outlets: views.outlets,
    archivedOutlets: [],
    businessUnits: views.businessUnits,
    directory: memberDirectory(members?.members ?? []),
    policies,
    /** First outlet read supplies the organization rules to a Supervisor. */
    organizationFallback:
      orgPolicy ?? outletPolicies.find((policy) => policy !== null) ?? null,
  }
}

/** The SWR key for the Outlet page; role-scoped because the reads differ. */
export function outletCacheKey(readOnly: boolean) {
  return `${swrKeys.outlet()}:${readOnly ? "ro" : "rw"}`
}

type State =
  | { status: "loading" }
  | { status: "forbidden"; message: string }
  | { status: "error"; message: string }
  | { status: "ready"; data: Loaded }

function readSelected(): string {
  if (typeof window === "undefined") return ""
  return new URLSearchParams(window.location.search).get("id") ?? ""
}

function writeSelected(id: string) {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set("id", id)
  else url.searchParams.delete("id")
  window.history.replaceState({}, "", url)
}

/** Inline message for a rejected request, preferring the API's 422 text. */
function messageFor(caught: unknown, fallback: string) {
  if (caught instanceof ApiError) {
    const fields = [...new Set(Object.values(caught.errors ?? {}).flat())]
    const text = fields.length > 0 ? fields.join(" ") : caught.message
    return text.trim() || fallback
  }
  return caught instanceof Error && caught.message ? caught.message : fallback
}

function classifySaveError(
  caught: unknown,
  section: SectionId
): NonNullable<SettingsDetailError> {
  if (!(caught instanceof ApiError)) {
    return { section, message: OFFLINE_MESSAGE, isConflict: false }
  }
  if (caught.status === 409) {
    return { section, message: CONFLICT_MESSAGE, isConflict: true }
  }
  if (caught.status === 422) {
    const hasEffectiveConflict =
      Boolean(caught.errors?.effective_from?.length) ||
      /versi|sudah ada|diubah|direvisi/i.test(caught.message)
    if (hasEffectiveConflict) {
      return { section, message: CONFLICT_MESSAGE, isConflict: true }
    }
    return {
      section,
      message: messageFor(caught, "Periksa nilai yang diisi."),
      isConflict: false,
    }
  }
  if (caught.status >= 500) {
    return { section, message: OFFLINE_MESSAGE, isConflict: false }
  }
  return {
    section,
    message: messageFor(caught, "Perubahan belum tersimpan."),
    isConflict: false,
  }
}

function outletHistorySummary(history: Record<string, number>) {
  const labels: Record<string, string> = {
    attendance_days: "absensi",
    scheduled_shifts: "jadwal mingguan",
    assignments: "penempatan karyawan",
    other_records: "catatan lain",
  }
  return (
    Object.entries(history)
      .filter(([, count]) => count > 0)
      .map(([key, count]) => `${count} ${labels[key] ?? key}`)
      .join(" · ") || "Tidak ada riwayat"
  )
}

export function OutletWorkspace({
  readOnly,
  source,
  title,
  availableAttendanceModes = ["personal"],
  systemPhotoRequired = false,
}: {
  availableAttendanceModes?: Array<"personal" | "kiosk" | "hybrid">
  systemPhotoRequired?: boolean
  readOnly: boolean
  source: OutletSource
  /**
   * The heading row. The production page omits it: `BackofficePage` already
   * renders the "Outlet" title, and two `h1`s would be ambiguous.
   */
  title?: boolean
}) {
  const [state, setState] = useState<State>(() => {
    const cached = getCachedSnapshot<Loaded>(outletCacheKey(readOnly))
    return cached.data
      ? { status: "ready", data: cached.data }
      : { status: "loading" }
  })
  const [requested, setRequested] = useState(readSelected)
  const [editingSection, setEditingSection] = useState<SectionId | null>(null)
  const [sectionDirty, setSectionDirty] = useState(false)
  useAppUpdateHold(sectionDirty)
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)
  const [pending, setPending] = useState(false)
  const [saveError, setSaveError] = useState<SettingsDetailError>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [addPending, setAddPending] = useState(false)
  const [addError, setAddError] = useState("")
  const [archivedMode, setArchivedMode] = useState(false)
  const [archiveTarget, setArchiveTarget] = useState<Outlet | null>(null)
  const [archivePreview, setArchivePreview] =
    useState<OutletDeletionPreview | null>(null)
  const [outletPreviews, setOutletPreviews] = useState<
    Record<string, OutletDeletionPreview>
  >({})
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  const [archivePending, setArchivePending] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [moveTargetId, setMoveTargetId] = useState("")
  const [archiveAfterMove, setArchiveAfterMove] = useState(true)
  const [movePending, setMovePending] = useState(false)
  const [moveError, setMoveError] = useState("")
  /** Below `md` the detail opens as a full-height sheet instead of a column. */
  const isMobile = useIsMobile()
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const { toast, show, dismiss, hold } = useBackofficeToast()
  const ticket = useRef(0)

  const today = useMemo(() => policyToday(), [])
  const tomorrow = useMemo(() => policyTomorrow(), [])

  const outletKey = outletCacheKey(readOnly)

  const load = useCallback(
    async (options: { force?: boolean } = {}) => {
      const current = ++ticket.current
      try {
        const data = await revalidate<Loaded>(
          outletKey,
          () => loadOutletData(source, readOnly),
          { force: options.force }
        )
        if (ticket.current !== current) return
        setState({ status: "ready", data })
      } catch (caught) {
        if (ticket.current !== current || !isError(caught)) return
        if (isForbiddenError(caught)) {
          setState({ status: "forbidden", message: FORBIDDEN })
          return
        }
        setState({
          status: "error",
          message: messageFor(caught, "Data outlet belum dapat dimuat."),
        })
      }
    },
    [outletKey, readOnly, source]
  )

  useEffect(() => {
    void load()
    return () => {
      ticket.current += 1
    }
  }, [load])

  /** Force a fresh read after a write or a manual retry, bypassing the cache. */
  const refresh = useCallback(() => {
    invalidate(outletKey)
    return load({ force: true })
  }, [load, outletKey])

  const data = state.status === "ready" ? state.data : null
  const outlets = archivedMode
    ? (data?.archivedOutlets ?? [])
    : (data?.outlets ?? [])
  const directory = data?.directory ?? new Map<number, string>()
  /** Absent for a Supervisor; the outlet read's tenant default stands in. */
  const organizationPolicy = data?.policies.org ?? null

  const selectedId: Scope =
    requested === "org" || outlets.some((outlet) => outlet.id === requested)
      ? requested
      : "org"
  const selectedOutlet =
    selectedId === "org"
      ? null
      : (outlets.find((outlet) => outlet.id === selectedId) ?? null)

  useEffect(() => {
    if (
      readOnly ||
      archivedMode ||
      !selectedOutlet ||
      outletPreviews[selectedOutlet.id]
    )
      return
    let current = true
    setPreviewLoading(true)
    setPreviewError(false)
    void source
      .previewOutlet(Number(selectedOutlet.id))
      .then((preview) => {
        if (!current) return
        setPreviewLoading(false)
        setOutletPreviews((cache) => ({
          ...cache,
          [selectedOutlet.id]: preview,
        }))
      })
      .catch(() => {
        if (current) {
          setPreviewLoading(false)
          setPreviewError(true)
        }
      })
    return () => {
      current = false
    }
  }, [archivedMode, outletPreviews, readOnly, selectedOutlet, source])

  /** Change rows for both scopes across all 11 policy fields. */
  const fullChanges = useMemo(() => {
    if (!data) return [] as FullPolicyChange[]
    const rows: FullPolicyChange[] = fullScopeChanges(
      organizationPolicy ?? data.organizationFallback,
      "org",
      directory,
      today
    )
    for (const outlet of outlets) {
      rows.push(
        ...fullScopeChanges(
          data.policies[outlet.id],
          outlet.id,
          directory,
          today
        )
      )
    }
    return rows
  }, [data, directory, outlets, today, organizationPolicy])

  const orgValues = useMemo(
    () =>
      currentFullOrganizationRules(
        organizationPolicy ?? data?.organizationFallback ?? null
      ),
    [organizationPolicy, data?.organizationFallback]
  )

  const selectedPolicy = data
    ? (data.policies[selectedId] ?? (selectedId === "org" ? data.organizationFallback : null))
    : null

  const effective = useMemo(() => {
    if (selectedId === "org") return orgValues
    return selectedPolicy?.effective.configuration
      ? fullRulesFromConfiguration(selectedPolicy.effective.configuration)
      : orgValues
  }, [selectedId, selectedPolicy, orgValues])

  const overrides = useMemo(
    () =>
      selectedId === "org"
        ? {}
        : fullOverridesFromVersion(selectedPolicy?.effective.outlet_overrides),
    [selectedId, selectedPolicy]
  )

  const businessUnitName = useMemo(() => {
    if (!selectedOutlet?.businessUnitId || !data?.businessUnits) return undefined
    return data.businessUnits.find(
      (unit) => unit.id === selectedOutlet.businessUnitId
    )?.name
  }, [data?.businessUnits, selectedOutlet?.businessUnitId])

  const confirmLeaveDirty = useCallback(
    (action: () => void) => {
      if (pending) return
      if (editingSection && sectionDirty) {
        setPendingAction(() => action)
      } else {
        action()
      }
    },
    [editingSection, pending, sectionDirty]
  )

  const applySelection = useCallback(
    (id: Scope) => {
      setEditingSection(null)
      setSectionDirty(false)
      setSaveError(null)
      setRequested(id)
      writeSelected(id)
      if (isMobile) setMobileDetailOpen(true)
    },
    [isMobile]
  )

  const select = useCallback(
    (id: Scope) => {
      if (id === selectedId) {
        if (isMobile) setMobileDetailOpen(true)
        return
      }
      confirmLeaveDirty(() => applySelection(id))
    },
    [applySelection, confirmLeaveDirty, isMobile, selectedId]
  )

  function requestEditSection(section: SectionId) {
    if (editingSection === section) return
    confirmLeaveDirty(() => {
      setSaveError(null)
      setSectionDirty(false)
      setEditingSection(section)
    })
  }

  function cancelEditSection() {
    if (pending) return
    setSaveError(null)
    setSectionDirty(false)
    setEditingSection(null)
  }

  function requestCloseMobileDetail() {
    confirmLeaveDirty(() => {
      setSaveError(null)
      setSectionDirty(false)
      setEditingSection(null)
      setMobileDetailOpen(false)
    })
  }

  async function reloadAfterConflict() {
    setPending(true)
    try {
      await refresh()
      setSaveError(null)
      setSectionDirty(false)
      setEditingSection(null)
    } catch {
      setSaveError({
        section: saveError?.section ?? editingSection ?? "location",
        message: OFFLINE_MESSAGE,
        isConflict: false,
      })
    } finally {
      setPending(false)
    }
  }

  async function saveInfo(input: { name: string; address: string }) {
    if (!selectedOutlet || pending) return
    setPending(true)
    setSaveError(null)
    try {
      await source.saveOutletAddress(Number(selectedOutlet.id), input)
      await refresh()
      setSectionDirty(false)
      setEditingSection(null)
      show(`Info ${input.name} diperbarui.`)
    } catch (caught) {
      setSaveError(classifySaveError(caught, "info"))
    } finally {
      setPending(false)
    }
  }

  async function savePolicySection(
    section: Exclude<SectionId, "info">,
    patch: Partial<OutletPolicyRules> & { point?: Coordinates }
  ) {
    if (!data || pending) return
    const scope = selectedId
    const effectiveFrom = policyToday()
    const targetPolicy = data.policies[scope] ?? null
    setPending(true)
    setSaveError(null)

    try {
      const detailParts: string[] = []
      if (patch.radiusMeters !== undefined)
        detailParts.push(`Radius ${patch.radiusMeters} m`)
      if (patch.point) detailParts.push("Titik lokasi diperbarui")
      if (patch.lateToleranceMinutes !== undefined)
        detailParts.push(
          `Toleransi ${formatPolicyRuleValue("lateToleranceMinutes", patch.lateToleranceMinutes)}`
        )
      if (patch.attendanceMode !== undefined)
        detailParts.push(
          formatPolicyRuleValue("attendanceMode", patch.attendanceMode)
        )
      if (patch.photoRequired !== undefined)
        detailParts.push(
          patch.photoRequired ? "Foto wajib" : "Foto tidak wajib"
        )
      if (patch.forgotCheckoutHours !== undefined)
        detailParts.push(
          `Keluar otomatis ${formatPolicyRuleValue("forgotCheckoutHours", patch.forgotCheckoutHours)}`
        )

      const reason = sectionChangeReason(
        SECTION_LABELS[section],
        detailParts.join(", ")
      )

      if (scope === "org") {
        await source.saveOrganizationPolicy({
          effectiveFrom,
          reason,
          reviseExisting: versionExistsOn(targetPolicy, "org", effectiveFrom),
          configuration: fullOrganizationSubmission(targetPolicy, patch),
        })
      } else {
        if (!targetPolicy?.effective.configuration) {
          setSaveError({
            section,
            message:
              "Atur aturan Semua outlet terlebih dahulu sebelum membuat aturan khusus outlet.",
            isConflict: false,
          })
          return
        }
        await source.saveOutletPolicy(Number(scope), {
          effectiveFrom,
          reason,
          reviseExisting: versionExistsOn(targetPolicy, scope, effectiveFrom),
          overrides: fullOutletSubmissionOverrides(targetPolicy, patch),
        })
      }
      await refresh()
      setSectionDirty(false)
      setEditingSection(null)
      show(
        scope === "org"
          ? "Aturan semua outlet tersimpan."
          : `Aturan ${selectedOutlet?.name ?? "outlet"} tersimpan.`
      )
    } catch (caught) {
      setSaveError(classifySaveError(caught, section))
    } finally {
      setPending(false)
    }
  }

  async function revertField(section: SectionId, key: OutletPolicyFieldKey) {
    if (!data || selectedId === "org" || pending) return
    const performRevert = async () => {
      const scope = selectedId
      const effectiveFrom = policyToday()
      const targetPolicy = data.policies[scope] ?? null
      setPending(true)
      setSaveError(null)
      try {
        await source.saveOutletPolicy(Number(scope), {
          effectiveFrom,
          reason: sectionChangeReason(
            "Kembalikan ke semua outlet",
            FULL_RULE_LABELS[key]
          ),
          reviseExisting: versionExistsOn(targetPolicy, scope, effectiveFrom),
          overrides: fullOutletSubmissionOverrides(targetPolicy, {
            [key]: "inherit",
          }),
        })
        await refresh()
        if (editingSection === section) {
          setSectionDirty(false)
          setEditingSection(null)
        }
        show(`${FULL_RULE_LABELS[key]} dikembalikan ke semua outlet.`)
      } catch (caught) {
        setSaveError(classifySaveError(caught, section))
      } finally {
        setPending(false)
      }
    }

    if (editingSection && editingSection !== section && sectionDirty) {
      confirmLeaveDirty(() => void performRevert())
      return
    }
    await performRevert()
  }

  async function showArchived() {
    if (!data) return
    confirmLeaveDirty(async () => {
      setArchivePending(true)
      setSaveError(null)
      try {
        const archived = await source.listOutlets("archived")
        const archivedPolicies = await Promise.all(
          archived.map((outlet) => source.readPolicy(outlet.id))
        )
        const policies = { ...data.policies }
        archived.forEach((outlet, index) => {
          policies[String(outlet.id)] = archivedPolicies[index]
        })
        const nextData = {
          ...data,
          archivedOutlets: archived.map(toOutletView),
          policies,
        }
        setState({ status: "ready", data: nextData })
        setArchivedMode(true)
        const first = nextData.archivedOutlets[0]
        applySelection(first?.id ?? "org")
      } catch (caught) {
        show(messageFor(caught, "Arsip outlet belum dapat dimuat."))
      } finally {
        setArchivePending(false)
      }
    })
  }

  function showActive() {
    confirmLeaveDirty(() => {
      setArchivedMode(false)
      applySelection("org")
    })
  }

  async function inspectOutlet(outlet: Outlet) {
    try {
      const preview =
        outletPreviews[outlet.id] ??
        (await source.previewOutlet(Number(outlet.id)))
      setOutletPreviews((cache) => ({ ...cache, [outlet.id]: preview }))
      setArchivePreview(preview)
      setArchiveTarget(outlet)
    } catch (caught) {
      setPreviewError(true)
      show(messageFor(caught, "Pemeriksaan riwayat outlet belum dapat dimuat."))
    }
  }

  async function retryOutletPreview(outlet: Outlet) {
    setPreviewLoading(true)
    setPreviewError(false)
    try {
      const preview = await source.previewOutlet(Number(outlet.id))
      setOutletPreviews((cache) => ({ ...cache, [outlet.id]: preview }))
    } catch {
      setPreviewError(true)
    } finally {
      setPreviewLoading(false)
    }
  }

  async function commitOutletAction() {
    if (!archiveTarget || !archivePreview) return
    setArchivePending(true)
    try {
      if (archivePreview.mode === "delete")
        await source.deleteOutlet(Number(archiveTarget.id))
      else await source.archiveOutlet(Number(archiveTarget.id))
      invalidatePrefix(swrKeys.karyawan())
      setArchiveTarget(null)
      setArchivePreview(null)
      setArchivedMode(false)
      await refresh()
      show(
        archivePreview.mode === "delete"
          ? "Outlet dihapus permanen"
          : "Outlet diarsipkan"
      )
    } catch (caught) {
      show(messageFor(caught, "Outlet belum dapat diarsipkan."))
    } finally {
      setArchivePending(false)
    }
  }

  async function restoreOutlet(outlet: Outlet) {
    setArchivePending(true)
    try {
      await source.restoreOutlet(Number(outlet.id))
      invalidatePrefix(swrKeys.karyawan())
      setArchivedMode(false)
      await refresh()
      show("Outlet dipulihkan")
    } catch (caught) {
      show(messageFor(caught, "Outlet belum dapat dipulihkan."))
    } finally {
      setArchivePending(false)
    }
  }

  function openMoveDialog() {
    if (!selectedOutlet) return
    const targets = outlets.filter((outlet) => outlet.id !== selectedOutlet.id)
    setMoveTargetId(targets[0]?.id ?? "")
    setMoveError("")
    setArchiveAfterMove(true)
    setMoveOpen(true)
  }

  async function moveEmployees() {
    if (!selectedOutlet || !moveTargetId) return
    const sourceOutlet = selectedOutlet
    const target = outlets.find((outlet) => outlet.id === moveTargetId)
    if (!target) return
    setMovePending(true)
    setMoveError("")
    try {
      const result = await source.moveEmployees(
        Number(sourceOutlet.id),
        Number(target.id)
      )
      invalidatePrefix(swrKeys.karyawan())
      setOutletPreviews((current) => {
        const { [sourceOutlet.id]: _removed, ...rest } = current
        return rest
      })
      await refresh()
      if (archiveAfterMove) {
        await source.archiveOutlet(Number(sourceOutlet.id))
        await refresh()
      }
      setMoveOpen(false)
      show(
        `${result.moved} karyawan dipindah ke ${result.target_outlet.name}${archiveAfterMove ? " · outlet diarsipkan" : ""}`
      )
    } catch (caught) {
      setMoveError(messageFor(caught, "Karyawan belum dapat dipindahkan."))
      if (caught instanceof ApiError && caught.status === 409) {
        try {
          const preview = await source.previewOutlet(Number(sourceOutlet.id))
          setOutletPreviews((current) => ({
            ...current,
            [sourceOutlet.id]: preview,
          }))
        } catch {
          setPreviewError(true)
        }
      }
    } finally {
      setMovePending(false)
    }
  }

  async function addOutlet(input: NewOutletInput) {
    const point = parseCoordinates(input.coordinates)
    if (!point) return
    setAddPending(true)
    setAddError("")
    try {
      await source.createOutlet({
        name: input.name.trim(),
        ...(input.address.trim() ? { address: input.address.trim() } : {}),
        latitude: point.latitude,
        longitude: point.longitude,
        ...(input.radiusFollowsOrganization
          ? {}
          : { radiusMeters: clampRadius(Number(input.radiusMeters)) }),
        ...(input.photoRule === "inherit"
          ? {}
          : { requirePersonalPhoto: input.photoRule === "required" }),
        ...(input.autoCheckoutHours === "inherit"
          ? {}
          : {
              autoCheckoutHours:
                input.autoCheckoutHours === "off"
                  ? null
                  : Number(input.autoCheckoutHours),
            }),
      })
      await refresh()
      setAddOpen(false)
      show(`${input.name.trim()} ditambahkan`)
    } catch (caught) {
      setAddError(messageFor(caught, "Outlet belum dapat ditambahkan."))
    } finally {
      setAddPending(false)
    }
  }

  const defaultRadius =
    orgValues.radiusMeters ?? FULL_POLICY_DEFAULTS.radiusMeters

  const loading = state.status === "loading"
  const failed = state.status === "error"
  const forbidden = state.status === "forbidden"
  const canAdd = !readOnly && !archivedMode && !loading && !failed && !forbidden
  const archiveToggle = !readOnly ? (
    <Button
      onClick={() => (archivedMode ? showActive() : void showArchived())}
      type="button"
      variant="outline"
    >
      <Archive aria-hidden="true" data-icon="inline-start" />
      {archivedMode ? "Kembali ke aktif" : "Arsip"}
    </Button>
  ) : undefined
  const supervisorNote = readOnly
    ? `Tampilan Supervisor, hanya baca${
        outlets.length
          ? ` · Outlet yang dapat Anda akses: ${outlets.map((outlet) => outlet.name).join(", ")}`
          : ""
      }`
    : undefined
  const addButton = canAdd ? (
    <Button
      disabled={addPending}
      onClick={() =>
        confirmLeaveDirty(() => {
          setAddError("")
          setAddOpen(true)
        })
      }
      type="button"
    >
      <Plus aria-hidden="true" data-icon="inline-start" />
      Tambah outlet
    </Button>
  ) : undefined

  /** Rendered inline on `md`+ and inside the full-height drawer below `md`. */
  const detailSection = loading ? (
    <Card
      aria-label="Memuat rincian…"
      className="h-full gap-5 p-5 nexus:gap-5 motion-reduce:transition-none nexus:motion-reduce:transition-none"
      role="status"
    >
      <Skeleton className="h-10 w-1/2 motion-reduce:animate-none" />
      <Skeleton className="h-56 motion-reduce:animate-none" />
      <Skeleton className="h-32 motion-reduce:animate-none" />
    </Card>
  ) : failed ? (
    <Card className="grid h-full place-items-center p-5 text-center">
      <div className="flex flex-col items-center gap-3">
        <p className="text-caption" role="alert">
          {state.status === "error"
            ? state.message
            : "Rincian tersedia setelah data dimuat."}
        </p>
        <Button onClick={() => void refresh()} type="button">
          Coba lagi
        </Button>
      </div>
    </Card>
  ) : (
    <OutletSettingsDetail
      actions={{
        onStartEdit: requestEditSection,
        onCancelEdit: cancelEditSection,
        onDirtyChange: setSectionDirty,
        onSaveInfo: (input) => void saveInfo(input),
        onSavePolicy: (section, patch) => void savePolicySection(section, patch),
        onRevertField: (section, key) => void revertField(section, key),
        onReload: () => void reloadAfterConflict(),
        onArchive: () => selectedOutlet && void inspectOutlet(selectedOutlet),
        onRetryArchivePreview: () =>
          selectedOutlet && void retryOutletPreview(selectedOutlet),
        onMoveEmployees: openMoveDialog,
        onRestore: () => selectedOutlet && void restoreOutlet(selectedOutlet),
      }}
      archived={archivedMode}
      archivePending={archivePending}
      archivePreview={
        selectedOutlet ? (outletPreviews[selectedOutlet.id] ?? null) : null
      }
      availableAttendanceModes={availableAttendanceModes}
      businessUnitName={businessUnitName}
      changes={fullChanges}
      editingSection={editingSection}
      effective={effective}
      orgValues={orgValues}
      outlet={selectedOutlet}
      overrides={overrides}
      pending={pending}
      previewError={previewError}
      previewLoading={previewLoading}
      readOnly={readOnly || archivedMode}
      saveError={saveError}
      scope={selectedId}
      systemPhotoRequired={systemPhotoRequired}
      today={today}
      tomorrow={tomorrow}
    />
  )

  const content = forbidden ? (
    <Card className="grid flex-1 place-items-center p-6 text-center">
      <p className="text-body text-muted-foreground" role="alert">
        {FORBIDDEN}
      </p>
    </Card>
  ) : (
    <div className="grid min-h-0 flex-1 grid-cols-12 gap-5">
      <OutletList
        canAdd={!readOnly}
        changes={[]}
        fullChanges={fullChanges}
        onAdd={() => {
          setAddError("")
          setAddOpen(true)
        }}
        onRetry={() => void refresh()}
        onSelect={select}
        outlets={outlets}
        selectedId={selectedId}
        simulation={loading ? "memuat" : failed ? "gagal" : "berisi"}
        today={today}
        tomorrow={tomorrow}
        variant="settings"
      />
      <section
        aria-label="Rincian outlet"
        className="col-span-8 hidden min-h-0 min-w-0 md:block"
      >
        {detailSection}
      </section>
    </div>
  )

  const Wrapper = title ? "main" : "div"

  return (
    <Wrapper className="flex min-h-0 w-full max-w-[1440px] flex-1 flex-col gap-5 overflow-hidden">
      {title ? (
        <PageHeader
          actions={
            archiveToggle || addButton ? (
              <div className="flex items-center gap-2">
                {archiveToggle}
                {addButton}
              </div>
            ) : undefined
          }
          className="shrink-0 md:min-h-8 md:items-center"
          description={supervisorNote}
          title="Outlet"
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {supervisorNote ? (
            <p className="text-body text-muted-foreground">{supervisorNote}</p>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            {archiveToggle}
            {addButton}
          </div>
        </div>
      )}
      {archivedMode && (
        <p className="text-body text-muted-foreground">
          Arsip outlet · {outlets.length}
        </p>
      )}
      {content}

      <DetailDrawer
        description={
          selectedId === "org"
            ? "Semua outlet"
            : (selectedOutlet?.name ?? "Rincian outlet")
        }
        onClose={requestCloseMobileDetail}
        open={isMobile && mobileDetailOpen && !forbidden}
        title={
          selectedId === "org"
            ? "Semua outlet"
            : (selectedOutlet?.name ?? "Rincian outlet")
        }
      >
        {detailSection}
      </DetailDrawer>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setPendingAction(null)
        }}
        open={pendingAction !== null}
      >
        <AlertDialogContent className="w-[calc(100vw-32px)] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Buang perubahan?</AlertDialogTitle>
            <AlertDialogDescription>
              Perubahan pada bagian ini belum disimpan dan akan hilang jika
              Anda melanjutkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse sm:flex-row">
            <AlertDialogCancel>Lanjut ubah</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const action = pendingAction
                setPendingAction(null)
                action?.()
              }}
              variant="destructive"
            >
              Buang perubahan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {!readOnly && (
        <AddOutletSheet
          defaultRadius={defaultRadius}
          error={addError || undefined}
          onOpenChange={(open) => {
            setAddOpen(open)
            if (!open) setAddError("")
          }}
          onSubmit={(input) => void addOutlet(input)}
          open={addOpen}
          pending={addPending}
        />
      )}

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) {
            setArchiveTarget(null)
            setArchivePreview(null)
          }
        }}
        open={Boolean(archiveTarget && archivePreview)}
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
                ? `${outletHistorySummary(archivePreview.history)}.`
                : "Outlet ini belum pernah dipakai untuk absensi atau jadwal. Akan dihapus permanen."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {archivePreview?.mode === "archive" && (
            <ul className="list-disc pl-5 text-body">
              <li>Karyawan tidak bisa absen di outlet ini</li>
              <li>Outlet hilang dari pilihan</li>
              <li>Rekap lama tetap ada</li>
            </ul>
          )}
          {archivePreview?.is_last_active_outlet && (
            <Alert>
              <AlertDescription>
                Organisasi tidak akan punya outlet aktif.
              </AlertDescription>
            </Alert>
          )}
          {archivePreview?.blocked_reason && (
            <Alert variant="destructive">
              <AlertDescription>
                {archivePreview.blocked_reason}
              </AlertDescription>
            </Alert>
          )}
          {archivePreview?.active_employees.length ? (
            <ul className="max-h-40 overflow-y-auto text-body">
              {archivePreview.active_employees.map((employee) => (
                <li key={employee.id}>
                  <a
                    className="text-primary underline"
                    href={`/karyawan?id=${employee.id}`}
                  >
                    {employee.name}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          <AlertDialogFooter className="flex-col-reverse sm:flex-row">
            <AlertDialogCancel disabled={archivePending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={archivePending || !archivePreview?.can_proceed}
              onClick={() => void commitOutletAction()}
            >
              {archivePreview?.mode === "archive"
                ? "Arsipkan"
                : "Hapus permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        onOpenChange={(open) => {
          if (!open && !movePending) {
            setMoveOpen(false)
            setMoveError("")
          }
        }}
        open={moveOpen}
      >
        <DialogContent className="w-[calc(100vw-32px)] max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Pindahkan{" "}
              {outletPreviews[selectedOutlet?.id ?? ""]?.active_employees
                .length ?? 0}{" "}
              karyawan dari {selectedOutlet?.name}
            </DialogTitle>
            <DialogDescription>
              Berlaku mulai hari ini. Riwayat absen lama tetap tercatat di{" "}
              {selectedOutlet?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <label
              className="flex flex-col gap-2 text-label"
              htmlFor="move-outlet-target"
            >
              Outlet tujuan
              <NativeSelect
                disabled={
                  movePending ||
                  outlets.filter((outlet) => outlet.id !== selectedOutlet?.id)
                    .length === 0
                }
                id="move-outlet-target"
                onChange={(event) => setMoveTargetId(event.target.value)}
                value={moveTargetId}
              >
                {outlets
                  .filter((outlet) => outlet.id !== selectedOutlet?.id)
                  .map((outlet) => (
                    <NativeSelectOption key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </NativeSelectOption>
                  ))}
              </NativeSelect>
            </label>
            {outlets.filter((outlet) => outlet.id !== selectedOutlet?.id)
              .length === 0 && (
              <p className="text-caption">Tambah outlet lain dulu</p>
            )}
            <label className="flex min-h-11 items-center gap-3 text-body">
              <Checkbox
                checked={archiveAfterMove}
                disabled={movePending}
                onCheckedChange={(checked) =>
                  setArchiveAfterMove(checked === true)
                }
              />
              Arsipkan {selectedOutlet?.name} setelah dipindah
            </label>
            {moveError && (
              <p className="text-caption text-destructive" role="alert">
                {moveError}
              </p>
            )}
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row">
            <Button
              disabled={movePending}
              onClick={() => setMoveOpen(false)}
              type="button"
              variant="outline"
            >
              Batal
            </Button>
            <Button
              disabled={movePending || !moveTargetId}
              onClick={() => void moveEmployees()}
              type="button"
            >
              {movePending ? "Memindahkan…" : "Pindahkan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
    </Wrapper>
  )
}
