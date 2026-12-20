import {
  CalendarCog,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  BackofficePage,
  useBackofficePageSession,
} from "@/components/backoffice/backoffice-page"
import { EmptyState } from "@/components/backoffice/empty-state"
import { WeekStatusChip } from "@/components/backoffice/jadwal/week-status-chip"
import { JadwalCheckLine } from "@/components/backoffice/jadwal-check-line"
import {
  BackofficeToast,
  useBackofficeToast,
} from "@/components/backoffice/toast"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useIsMobile } from "@/hooks/use-mobile"
import { ApiError } from "@/lib/api"
import { todayInWib } from "@/lib/backoffice/hari-ini"
import { deriveJadwalIssues, jadwalHref } from "@/lib/backoffice/jadwal-health"
import { useSwr } from "@/lib/backoffice/swr-cache"
import { swrKeys } from "@/lib/backoffice/swr-keys"
import { useAppUpdateHold } from "@/lib/pwa/update-store"
import {
  activeShiftTemplates,
  addDays,
  applyChoiceToCells,
  baseServerEntries,
  buildCopyPayload,
  buildDraftPayload,
  buildPublishPayload,
  buildShiftLookup,
  computePublishDiff,
  computeWeekStatus,
  entryKey,
  formatShortDay,
  formatWeekRangeLabel,
  isOutletWeekActive,
  isWeekEditable,
  JADWAL_OUTLET_STORAGE_KEY,
  mondayOf,
  timeInTimezone,
  todayInTimezone,
  weekDates,
} from "./-adapter"
import {
  copyPlannerWeek,
  fetchCalendar,
  fetchHolidays,
  fetchPlannerWeek,
  fetchSchedulingContext,
  fetchSchedulingHealth,
  fetchShifts,
  publishPlannerWeek,
  savePlannerDraft,
} from "./-api"
import { type GridTargetCell, JadwalGrid } from "./-grid"
import { JadwalMobileView } from "./-mobile-view"
import { HolidayPanelSheet } from "./-panel-holiday"
import { MinStaffPanelSheet } from "./-panel-min-staff"
import { ShiftPanelSheet } from "./-panel-shift"
import { PublishDialog } from "./-publish-dialog"
import type {
  CalendarData,
  CellChoice,
  HolidayListItem,
  JadwalPanel,
  PlannerEntry,
  PlannerWeek,
  SaveStatus,
  SchedulingContext,
  ShiftTemplate,
} from "./-types"

const AUTOSAVE_DEBOUNCE_MS = 800
const CONFLICT_RELOAD_MESSAGE =
  "Jadwal baru saja diubah orang lain. Periksa lalu ulangi perubahan yang ditandai."

function readStoredOutletId(): number | undefined {
  if (typeof window === "undefined") return undefined
  try {
    const raw = window.localStorage.getItem(JADWAL_OUTLET_STORAGE_KEY)
    const parsed = raw ? Number(raw) : NaN
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
  } catch {
    return undefined
  }
}

function writeStoredOutletId(outletId: number) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(JADWAL_OUTLET_STORAGE_KEY, String(outletId))
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function errorText(caught: unknown, fallback: string) {
  if (caught instanceof ApiError) {
    const first = caught.errors
      ? Object.values(caught.errors).flat()[0]
      : undefined
    return first ?? caught.message
  }
  return caught instanceof Error ? caught.message : fallback
}

export function JadwalPage({
  search = {},
  onSearchChange,
}: {
  search?: { outlet?: number; week?: string }
  onSearchChange?: (next: { outlet?: number; week?: string }) => void
}) {
  const [panel, setPanel] = useState<JadwalPanel>(null)
  const [shiftCreateMode, setShiftCreateMode] = useState(false)

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        className="max-md:min-h-11"
        onClick={() => {
          setShiftCreateMode(false)
          setPanel("shift")
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <Clock3 aria-hidden="true" data-icon="inline-start" />
        Shift
      </Button>
      <Button
        className="max-md:min-h-11"
        onClick={() => setPanel("holiday")}
        size="sm"
        type="button"
        variant="outline"
      >
        <CalendarCog aria-hidden="true" data-icon="inline-start" />
        Hari libur
      </Button>
      <Button
        className="max-md:min-h-11"
        onClick={() => setPanel("min-staff")}
        size="sm"
        type="button"
        variant="outline"
      >
        <Users aria-hidden="true" data-icon="inline-start" />
        Target staf
      </Button>
    </div>
  )

  return (
    <BackofficePage actions={headerActions} activeRoute="jadwal" title="Jadwal">
      <JadwalPageBody
        onOpenPanel={(nextPanel, options) => {
          setShiftCreateMode(Boolean(options?.createShift))
          setPanel(nextPanel)
        }}
        onSearchChange={onSearchChange}
        panel={panel}
        search={search}
        shiftCreateMode={shiftCreateMode}
      />
    </BackofficePage>
  )
}

export function JadwalPageBody({
  search = {},
  onSearchChange,
  panel: controlledPanel,
  shiftCreateMode: controlledCreateShift,
  onOpenPanel,
  autosaveDelayMs = AUTOSAVE_DEBOUNCE_MS,
}: {
  search?: { outlet?: number; week?: string }
  onSearchChange?: (next: { outlet?: number; week?: string }) => void
  panel?: JadwalPanel
  shiftCreateMode?: boolean
  onOpenPanel?: (
    panel: JadwalPanel,
    options?: { createShift?: boolean }
  ) => void
  autosaveDelayMs?: number
}) {
  const session = useBackofficePageSession()
  const isOwner = session.roles.includes("owner")
  const isMobile = useIsMobile()
  const { toast, show: showToast, dismiss, hold } = useBackofficeToast()

  const [internalPanel, setInternalPanel] = useState<JadwalPanel>(null)
  const [internalCreateShift, setInternalCreateShift] = useState(false)
  const activePanel =
    controlledPanel !== undefined ? controlledPanel : internalPanel
  const createShiftMode =
    controlledCreateShift !== undefined
      ? controlledCreateShift
      : internalCreateShift

  const openPanel = useCallback(
    (next: JadwalPanel, options?: { createShift?: boolean }) => {
      if (onOpenPanel) {
        onOpenPanel(next, options)
      } else {
        setInternalCreateShift(Boolean(options?.createShift))
        setInternalPanel(next)
      }
    },
    [onOpenPanel]
  )

  const [context, setContext] = useState<SchedulingContext | null>(null)
  const [templates, setTemplates] = useState<ShiftTemplate[]>([])
  const [contextLoading, setContextLoading] = useState(true)
  const [contextError, setContextError] = useState("")
  const [forbidden, setForbidden] = useState(false)

  const [selectedOutletId, setSelectedOutletId] = useState<number | null>(null)
  const [weekStart, setWeekStart] = useState<string>(
    () => search.week ?? mondayOf(todayInWib())
  )

  const { data: health, refresh: refreshHealth } = useSwr(
    context ? swrKeys.jadwalHealth() : null,
    (signal) => fetchSchedulingHealth(signal)
  )

  const [week, setWeek] = useState<PlannerWeek | null>(null)
  const [calendar, setCalendar] = useState<CalendarData | null>(null)
  const [holidays, setHolidays] = useState<HolidayListItem[]>([])
  const [weekLoading, setWeekLoading] = useState(false)
  const [weekError, setWeekError] = useState("")

  const [entries, setEntries] = useState<PlannerEntry[]>([])
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(() => new Set())
  const [conflictKeys, setConflictKeys] = useState<Set<string>>(() => new Set())
  const [conflictAlert, setConflictAlert] = useState("")
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle")
  const [saveError, setSaveError] = useState("")
  // Hold updates above early returns so hook order stays constant across states.
  useAppUpdateHold(
    saveStatus === "saving" || saveStatus === "unsaved" || dirtyKeys.size > 0
  )

  const [copyBusy, setCopyBusy] = useState(false)
  const [publishDialogOpen, setPublishDialogOpen] = useState(false)
  const [publishBusy, setPublishBusy] = useState(false)
  const [publishConflictError, setPublishConflictError] = useState("")

  const loadGenRef = useRef(0)
  const debounceTimerRef = useRef<number | null>(null)
  const inFlightSaveRef = useRef(false)
  const queuedAfterFlightRef = useRef(false)
  const pendingRetryRef = useRef<{
    outletId: number
    weekStart: string
    key: string
  } | null>(null)

  const latestRef = useRef({
    outletId: selectedOutletId,
    weekStart,
    version: week?.version ?? 0,
    entries,
    dirtyKeys,
  })
  latestRef.current = {
    outletId: selectedOutletId,
    weekStart,
    version: week?.version ?? 0,
    entries,
    dirtyKeys,
  }

  // Sync URL ?week= when search changes externally (browser back/forward).
  useEffect(() => {
    if (search.week && search.week !== weekStart) {
      setWeekStart(search.week)
    }
  }, [search.week])

  const loadContext = useCallback(async () => {
    setContextLoading(true)
    setContextError("")
    setForbidden(false)
    try {
      const [ctx, shiftsResponse] = await Promise.all([
        fetchSchedulingContext(),
        fetchShifts(true).catch(() => null),
      ])
      setContext(ctx)
      setTemplates(shiftsResponse?.shift_templates ?? ctx.shift_templates)

      const storedOutlet = readStoredOutletId()
      const candidateIds = [search.outlet, storedOutlet, ctx.outlets[0]?.id]
      const chosen = candidateIds.find(
        (id): id is number =>
          typeof id === "number" && ctx.outlets.some((o) => o.id === id)
      )
      setSelectedOutletId(chosen ?? null)
      if (chosen) {
        writeStoredOutletId(chosen)
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 403) {
        setForbidden(true)
      } else {
        setContextError(errorText(caught, "Data jadwal belum dapat dimuat."))
      }
    } finally {
      setContextLoading(false)
    }
  }, [search.outlet])

  useEffect(() => {
    void loadContext()
  }, [loadContext])

  // Update selected outlet if ?outlet= changes after initial context load.
  useEffect(() => {
    if (!context || !search.outlet) return
    if (
      context.outlets.some((o) => o.id === search.outlet) &&
      search.outlet !== selectedOutletId
    ) {
      setSelectedOutletId(search.outlet)
      writeStoredOutletId(search.outlet)
    }
  }, [context, search.outlet, selectedOutletId])

  const loadWeek = useCallback(
    async (
      outletId: number,
      targetWeekStart: string,
      options?: { preserveHighlights?: Set<string> }
    ) => {
      const gen = ++loadGenRef.current
      setWeekLoading(true)
      setWeekError("")
      try {
        const rangeEnd = addDays(targetWeekStart, 30)
        const [weekData, calendarData, holidayData] = await Promise.all([
          fetchPlannerWeek(outletId, targetWeekStart),
          fetchCalendar(outletId, targetWeekStart, 7).catch(() => null),
          fetchHolidays(targetWeekStart, rangeEnd).catch(() => null),
        ])
        if (gen !== loadGenRef.current) return
        setWeek(weekData)
        setCalendar(calendarData)
        if (holidayData) setHolidays(holidayData.holidays)
        setEntries(baseServerEntries(weekData))
        setDirtyKeys(new Set())
        if (options?.preserveHighlights) {
          setConflictKeys(options.preserveHighlights)
        } else {
          setConflictKeys(new Set())
          setConflictAlert("")
        }
        setSaveStatus("idle")
        setSaveError("")
      } catch (caught) {
        if (gen !== loadGenRef.current) return
        if (caught instanceof ApiError && caught.status === 403) {
          setForbidden(true)
        } else {
          setWeekError(
            errorText(caught, "Jadwal minggu ini belum dapat dimuat.")
          )
        }
      } finally {
        if (gen === loadGenRef.current) {
          setWeekLoading(false)
        }
      }
    },
    []
  )

  useEffect(() => {
    if (!selectedOutletId) return
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    pendingRetryRef.current = null
    queuedAfterFlightRef.current = false
    void loadWeek(selectedOutletId, weekStart)
  }, [selectedOutletId, weekStart, loadWeek])

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current)
      }
    }
  }, [])

  const executeSave = useCallback(
    async (reusePendingKey = false) => {
      const {
        outletId,
        weekStart: targetWeek,
        version,
        entries: latestEntries,
      } = latestRef.current
      if (!outletId) return

      if (inFlightSaveRef.current) {
        queuedAfterFlightRef.current = true
        return
      }

      const idempotencyKey =
        reusePendingKey &&
        pendingRetryRef.current?.outletId === outletId &&
        pendingRetryRef.current?.weekStart === targetWeek
          ? pendingRetryRef.current.key
          : crypto.randomUUID()

      pendingRetryRef.current = {
        outletId,
        weekStart: targetWeek,
        key: idempotencyKey,
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setSaveStatus("unsaved")
        setSaveError(
          "Koneksi terputus. Perubahan akan disimpan otomatis saat online."
        )
        return
      }

      inFlightSaveRef.current = true
      setSaveStatus("saving")
      setSaveError("")

      try {
        const updated = await savePlannerDraft(
          outletId,
          targetWeek,
          buildDraftPayload({
            expectedVersion: version,
            entries: latestEntries,
          }),
          idempotencyKey
        )
        if (
          latestRef.current.outletId !== outletId ||
          latestRef.current.weekStart !== targetWeek
        ) {
          return
        }
        setWeek(updated)
        if (queuedAfterFlightRef.current) {
          queuedAfterFlightRef.current = false
          inFlightSaveRef.current = false
          void executeSave(false)
          return
        }
        pendingRetryRef.current = null
        setEntries(baseServerEntries(updated))
        setDirtyKeys(new Set())
        setConflictKeys(new Set())
        setConflictAlert("")
        setSaveStatus("saved")
        void refreshHealth()
      } catch (caught) {
        if (
          latestRef.current.outletId !== outletId ||
          latestRef.current.weekStart !== targetWeek
        ) {
          return
        }
        queuedAfterFlightRef.current = false
        if (caught instanceof ApiError && caught.status === 409) {
          pendingRetryRef.current = null
          const unsaved = new Set(latestRef.current.dirtyKeys)
          setConflictAlert(CONFLICT_RELOAD_MESSAGE)
          await loadWeek(outletId, targetWeek, {
            preserveHighlights: unsaved,
          })
          return
        }
        setSaveStatus("unsaved")
        setSaveError(
          errorText(
            caught,
            "Perubahan belum tersimpan. Periksa koneksi lalu coba lagi."
          )
        )
      } finally {
        inFlightSaveRef.current = false
      }
    },
    [loadWeek, refreshHealth]
  )

  useEffect(() => {
    function handleOnline() {
      if (saveStatus === "unsaved" && pendingRetryRef.current) {
        void executeSave(true)
      }
    }
    window.addEventListener("online", handleOnline)
    return () => window.removeEventListener("online", handleOnline)
  }, [saveStatus, executeSave])

  const timezone = calendar?.days[0]?.timezone ?? "Asia/Jakarta"
  const today = todayInTimezone(timezone)
  const nowTime = timeInTimezone(timezone)
  const thisMonday = mondayOf(today)
  const nextMonday = addDays(thisMonday, 7)

  const allHealthIssues = useMemo(() => deriveJadwalIssues(health), [health])
  const currentOutletId = selectedOutletId ?? context?.outlets[0]?.id ?? null
  const currentOutletIssues = useMemo(
    () =>
      currentOutletId === null
        ? []
        : allHealthIssues.filter((issue) => issue.outletId === currentOutletId),
    [allHealthIssues, currentOutletId]
  )
  const otherOutletsWithIssues = useMemo(() => {
    const ids = new Set<number>()
    for (const issue of allHealthIssues) {
      if (issue.outletId !== currentOutletId) {
        ids.add(issue.outletId)
      }
    }
    return ids
  }, [allHealthIssues, currentOutletId])

  const dates = useMemo(() => weekDates(weekStart), [weekStart])
  const activeTemplates = useMemo(
    () => activeShiftTemplates(templates),
    [templates]
  )
  const shiftLookup = useMemo(() => buildShiftLookup(templates), [templates])

  const flushPendingOnSwitch = useCallback(() => {
    if (debounceTimerRef.current !== null && latestRef.current.outletId) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
      const {
        outletId,
        weekStart: currentWeek,
        version,
        entries: currentEntries,
      } = latestRef.current
      void savePlannerDraft(
        outletId,
        currentWeek,
        buildDraftPayload({
          expectedVersion: version,
          entries: currentEntries,
        }),
        crypto.randomUUID()
      ).catch(() => undefined)
    }
  }, [])

  function selectOutlet(nextOutletId: number) {
    flushPendingOnSwitch()
    setSelectedOutletId(nextOutletId)
    writeStoredOutletId(nextOutletId)
    onSearchChange?.({ outlet: nextOutletId, week: weekStart })
  }

  function selectWeek(nextWeekStart: string) {
    flushPendingOnSwitch()
    setWeekStart(nextWeekStart)
    onSearchChange?.({
      outlet: selectedOutletId ?? undefined,
      week: nextWeekStart,
    })
  }

  function handleApplyCells(
    targets: GridTargetCell[],
    choice: CellChoice | ((workDate: string) => CellChoice | null)
  ) {
    if (!targets.length) return
    const nextEntries = applyChoiceToCells(entries, targets, choice)
    setEntries(nextEntries)

    const nextDirty = new Set(dirtyKeys)
    const nextConflicts = new Set(conflictKeys)
    for (const target of targets) {
      const k = entryKey(target.employeeId, target.workDate)
      nextDirty.add(k)
      nextConflicts.delete(k)
    }
    setDirtyKeys(nextDirty)
    setConflictKeys(nextConflicts)
    if (nextConflicts.size === 0) setConflictAlert("")
    setSaveStatus("saving")
    setSaveError("")

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null
      void executeSave(false)
    }, autosaveDelayMs)
  }

  async function handleCopyLastWeek() {
    if (!week || !selectedOutletId || copyBusy) return
    const source = week.published_weeks[0]
    if (!source) return
    setCopyBusy(true)
    try {
      const result = await copyPlannerWeek(
        selectedOutletId,
        weekStart,
        buildCopyPayload({ source, expectedVersion: week.version }),
        crypto.randomUUID()
      )
      setWeek(result)
      setEntries(baseServerEntries(result))
      setDirtyKeys(new Set())
      setConflictKeys(new Set())
      setConflictAlert("")
      setSaveStatus("saved")
      const skipped = result.skipped_count ?? 0
      showToast(
        skipped > 0
          ? `Jadwal disalin. ${skipped} karyawan yang tidak lagi ditugaskan dilewati.`
          : "Jadwal minggu lalu disalin ke draf."
      )
    } catch (caught) {
      showToast(errorText(caught, "Gagal menyalin jadwal minggu lalu."))
    } finally {
      setCopyBusy(false)
    }
  }

  async function handlePublishConfirm() {
    if (!week || !selectedOutletId || publishBusy) return
    const activateCutover =
      isOwner &&
      week.outlet.weekly_planner_start_on === null &&
      weekStart === nextMonday

    setPublishBusy(true)
    setPublishConflictError("")
    try {
      const updated = await publishPlannerWeek(
        selectedOutletId,
        weekStart,
        buildPublishPayload({
          version: week.version,
          publishedRevisionId: week.published?.revision_id ?? null,
          deficits: week.staffing_report.deficits,
          checksum: week.staffing_report.checksum,
          activateCutover,
        }),
        crypto.randomUUID()
      )
      setWeek({
        ...updated,
        outlet: activateCutover
          ? {
              ...updated.outlet,
              weekly_planner_start_on:
                updated.outlet.weekly_planner_start_on ?? weekStart,
            }
          : updated.outlet,
      })
      setEntries(baseServerEntries(updated))
      setDirtyKeys(new Set())
      setConflictKeys(new Set())
      setSaveStatus("idle")
      setPublishDialogOpen(false)
      showToast("Jadwal minggu ini terbit.")
      void refreshHealth()
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        const reloaded = await fetchPlannerWeek(
          selectedOutletId,
          weekStart
        ).catch(() => null)
        if (reloaded) {
          setWeek(reloaded)
          setEntries(baseServerEntries(reloaded))
        }
        setPublishConflictError(
          caught.message ||
            "Jadwal atau daftar kekurangan staf baru saja berubah. Periksa lalu konfirmasi lagi."
        )
      } else {
        setPublishConflictError(
          errorText(caught, "Jadwal belum dapat diterbitkan.")
        )
      }
    } finally {
      setPublishBusy(false)
    }
  }

  async function refreshAfterPanelChange(toastMessage: string) {
    showToast(toastMessage)
    const [shiftsResponse] = await Promise.all([
      fetchShifts(true).catch(() => null),
      selectedOutletId
        ? loadWeek(selectedOutletId, weekStart)
        : Promise.resolve(),
    ])
    if (shiftsResponse) {
      setTemplates(shiftsResponse.shift_templates)
    }
  }

  if (forbidden) {
    return (
      <EmptyState
        description="Hubungi Owner organisasi bila Anda perlu mengakses jadwal."
        icon={ShieldAlert}
        title="Anda tidak punya akses ke halaman ini."
        tone="error"
      />
    )
  }

  if (contextLoading) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4" role="status">
        <span className="sr-only">Memuat jadwal…</span>
        <Skeleton className="h-10 w-full rounded-[8px]" />
        <Skeleton className="h-72 w-full rounded-[14px]" />
      </div>
    )
  }

  if (contextError || !context) {
    return (
      <EmptyState
        action={
          <Button
            className="max-md:min-h-11"
            onClick={() => void loadContext()}
            size="sm"
            type="button"
          >
            Coba lagi
          </Button>
        }
        description={
          contextError || "Data jadwal belum dapat dimuat. Coba lagi."
        }
        icon={ShieldAlert}
        title="Jadwal belum dapat dimuat"
        tone="error"
      />
    )
  }

  if (context.outlets.length === 0) {
    return (
      <EmptyState
        action={
          <Button
            className="max-md:min-h-11"
            nativeButton={false}
            render={<a href="/outlet" />}
            size="sm"
            type="button"
            variant="outline"
          >
            Buka Outlet
          </Button>
        }
        description="Tambahkan outlet terlebih dahulu untuk menyusun jadwal."
        icon={CalendarDays}
        title="Belum ada outlet"
      />
    )
  }

  const currentOutlet =
    context.outlets.find((item) => item.id === selectedOutletId) ??
    context.outlets[0]

  const weekStatus = computeWeekStatus({
    week,
    weekStart,
    hasUnsavedLocal: dirtyKeys.size > 0 || saveStatus === "unsaved",
  })

  const editable = Boolean(
    week &&
      activeTemplates.length > 0 &&
      isWeekEditable({
        startOn: week.outlet.weekly_planner_start_on,
        weekStart,
        nextMonday,
        isOwner,
      })
  )

  const isInactiveOutlet = Boolean(
    week && week.outlet.weekly_planner_start_on === null
  )
  const isCutoverWeek = isInactiveOutlet && weekStart === nextMonday
  const isBeforeActivation = Boolean(
    week &&
      !isOutletWeekActive(week.outlet.weekly_planner_start_on, weekStart) &&
      !isCutoverWeek
  )

  const hasUnsavedChanges =
    saveStatus === "saving" || saveStatus === "unsaved" || dirtyKeys.size > 0

  const canCopy = Boolean(editable && week?.published_weeks.length)
  const copyDisabledReason = !editable
    ? "Minggu ini hanya dapat dilihat."
    : !week?.published_weeks.length
      ? "Belum ada minggu terbit sebelumnya."
      : ""

  const activateCutover = isOwner && isCutoverWeek
  const publishLabel = activateCutover
    ? "Terbitkan dan mulai pakai jadwal"
    : "Terbitkan"
  const showPublishButton = Boolean(
    week &&
      week.employees.length > 0 &&
      activeTemplates.length > 0 &&
      (!isInactiveOutlet || (isOwner && isCutoverWeek)) &&
      !isBeforeActivation
  )
  const canPublish = Boolean(
    editable &&
      week?.draft !== null &&
      !hasUnsavedChanges &&
      !copyBusy &&
      !publishBusy
  )

  const publishDiff = computePublishDiff(
    week?.published?.entries ?? [],
    entries,
    week?.employees ?? []
  )

  return (
    <TooltipProvider delay={80}>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-card px-4 py-3 shadow-(--shadow-surface)">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <Select
              onValueChange={(value) => {
                if (value) selectOutlet(Number(value))
              }}
              value={String(currentOutlet.id)}
            >
              <SelectTrigger
                aria-label="Outlet"
                className="max-md:min-h-11"
                id="jadwal-outlet-select"
                size="sm"
              >
                <SelectValue>{currentOutlet.name}</SelectValue>
              </SelectTrigger>
              <SelectContent align="start">
                <SelectGroup>
                  {context.outlets.map((outlet) => {
                    const hasIssue = otherOutletsWithIssues.has(outlet.id)
                    return (
                      <SelectItem key={outlet.id} value={String(outlet.id)}>
                        <span className="flex items-center gap-2">
                          <span>{outlet.name}</span>
                          {hasIssue ? (
                            <>
                              <span
                                aria-hidden="true"
                                className="size-2 shrink-0 rounded-full bg-warning"
                              />
                              <span className="sr-only">perlu dicek</span>
                            </>
                          ) : null}
                        </span>
                      </SelectItem>
                    )
                  })}
                </SelectGroup>
              </SelectContent>
            </Select>

            <div className="flex items-center gap-1">
              <Button
                aria-label="Minggu sebelumnya"
                className="max-md:min-h-11 max-md:min-w-11"
                onClick={() => selectWeek(addDays(weekStart, -7))}
                size="icon-sm"
                type="button"
                variant="outline"
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <span
                className="min-w-[6.5rem] px-2 text-center text-label text-foreground tabular-nums"
                data-week-label=""
              >
                {formatWeekRangeLabel(weekStart)}
              </span>
              <Button
                aria-label="Minggu berikutnya"
                className="max-md:min-h-11 max-md:min-w-11"
                onClick={() => selectWeek(addDays(weekStart, 7))}
                size="icon-sm"
                type="button"
                variant="outline"
              >
                <ChevronRight aria-hidden="true" />
              </Button>
              <Button
                className="max-md:min-h-11"
                disabled={weekStart === thisMonday}
                onClick={() => selectWeek(thisMonday)}
                size="sm"
                type="button"
                variant="outline"
              >
                Minggu ini
              </Button>
            </div>

            {week ? <WeekStatusChip status={weekStatus} /> : null}

            <AutosaveStatus
              error={saveError}
              onRetry={() => void executeSave(true)}
              status={saveStatus}
            />
          </div>

          {!isMobile &&
          week &&
          week.employees.length > 0 &&
          activeTemplates.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {editable ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className="inline-flex">
                        <Button
                          disabled={!canCopy || copyBusy}
                          isLoading={copyBusy}
                          onClick={() => void handleCopyLastWeek()}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          <Copy aria-hidden="true" data-icon="inline-start" />
                          Salin minggu lalu
                        </Button>
                      </span>
                    }
                  />
                  {!canCopy && copyDisabledReason ? (
                    <TooltipContent data-backoffice-motion="">
                      {copyDisabledReason}
                    </TooltipContent>
                  ) : null}
                </Tooltip>
              ) : null}

              {showPublishButton ? (
                <Button
                  disabled={!canPublish}
                  isLoading={publishBusy}
                  onClick={() => {
                    setPublishConflictError("")
                    setPublishDialogOpen(true)
                  }}
                  size="sm"
                  type="button"
                >
                  {publishLabel}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {conflictAlert ? (
          <Alert variant="destructive">
            <AlertTitle>Konflik perubahan jadwal</AlertTitle>
            <AlertDescription>{conflictAlert}</AlertDescription>
          </Alert>
        ) : null}

        {weekLoading && !week ? (
          <div aria-busy="true" className="flex flex-col gap-3" role="status">
            <span className="sr-only">Memuat jadwal minggu ini…</span>
            <Skeleton className="h-64 w-full rounded-[14px]" />
          </div>
        ) : weekError ? (
          <EmptyState
            action={
              <Button
                className="max-md:min-h-11"
                onClick={() => void loadWeek(currentOutlet.id, weekStart)}
                size="sm"
                type="button"
              >
                Coba lagi
              </Button>
            }
            description={weekError}
            icon={ShieldAlert}
            title="Jadwal minggu ini belum dapat dimuat"
            tone="error"
          />
        ) : week ? (
          <>
            {isCutoverWeek ? (
              <Card className="border-brand-200 bg-brand-50/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-lead">
                    Mulai pakai jadwal di {week.outlet.name}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-body text-foreground">
                  {isOwner
                    ? "Susun jadwal Senin depan, lalu terbitkan untuk mulai memakai jadwal di outlet ini."
                    : "Minta Owner mengaktifkan jadwal."}
                </CardContent>
              </Card>
            ) : isBeforeActivation ? (
              <Alert>
                <AlertTitle>
                  Jadwal belum aktif di {week.outlet.name}
                </AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {isInactiveOutlet
                      ? "Outlet ini paling cepat mulai memakai jadwal pada Senin depan."
                      : `Jadwal mulai aktif pada ${formatShortDay(week.outlet.weekly_planner_start_on ?? "")}.`}
                  </span>
                  {isInactiveOutlet ? (
                    <Button
                      className="max-md:min-h-11"
                      onClick={() => selectWeek(nextMonday)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Buka Senin depan
                    </Button>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}

            <JadwalCheckLine
              currentHref={jadwalHref(currentOutlet.id, weekStart)}
              issues={currentOutletIssues}
              onSelectWeek={selectWeek}
            />

            {week.employees.length === 0 ? (
              <Card>
                <CardContent className="py-6">
                  <EmptyState
                    action={
                      <Button
                        className="max-md:min-h-11"
                        nativeButton={false}
                        render={<a href="/karyawan" />}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Buka Karyawan
                      </Button>
                    }
                    description="Tambahkan atau tugaskan karyawan ke outlet ini terlebih dahulu."
                    icon={Users}
                    title="Belum ada karyawan di outlet ini"
                  />
                </CardContent>
              </Card>
            ) : activeTemplates.length === 0 ? (
              <Card>
                <CardContent className="py-6">
                  <EmptyState
                    action={
                      isOwner ? (
                        <Button
                          className="max-md:min-h-11"
                          onClick={() =>
                            openPanel("shift", { createShift: true })
                          }
                          size="sm"
                          type="button"
                        >
                          Buat shift pertama
                        </Button>
                      ) : undefined
                    }
                    description={
                      isOwner
                        ? "Buat template shift terlebih dahulu sebelum mengisi kotak jadwal."
                        : "Minta Owner membuat template shift pertama sebelum jadwal dapat diisi."
                    }
                    icon={Clock3}
                    title="Belum ada template shift"
                  />
                </CardContent>
              </Card>
            ) : isMobile ? (
              <JadwalMobileView
                activeTemplates={activeTemplates}
                calendarDays={calendar?.days ?? []}
                canCopy={canCopy}
                canPublish={canPublish}
                conflictKeys={conflictKeys}
                copyBusy={copyBusy}
                copyDisabledReason={copyDisabledReason}
                dates={dates}
                editable={editable}
                entries={entries}
                isOwner={isOwner}
                nowTime={nowTime}
                onApplyCell={(employeeId, workDate, choice) =>
                  handleApplyCells([{ employeeId, workDate }], choice)
                }
                onCopy={() => void handleCopyLastWeek()}
                onCreateShift={() => openPanel("shift", { createShift: true })}
                onOpenPublish={() => {
                  setPublishConflictError("")
                  setPublishDialogOpen(true)
                }}
                publishBusy={publishBusy}
                publishLabel={publishLabel}
                shiftLookup={shiftLookup}
                showPublishButton={showPublishButton}
                today={today}
                week={week}
              />
            ) : (
              <JadwalGrid
                activeTemplates={activeTemplates}
                calendarDays={calendar?.days ?? []}
                conflictKeys={conflictKeys}
                dates={dates}
                editable={editable}
                entries={entries}
                isOwner={isOwner}
                nowTime={nowTime}
                onApplyCells={handleApplyCells}
                onCreateShift={() => openPanel("shift", { createShift: true })}
                shiftLookup={shiftLookup}
                today={today}
                week={week}
              />
            )}
          </>
        ) : null}

        {week ? (
          <PublishDialog
            activateCutover={activateCutover}
            affectedEmployees={publishDiff.affectedEmployees}
            busy={publishBusy}
            changedCellsCount={publishDiff.changedCellsCount}
            conflictError={publishConflictError}
            deficits={week.staffing_report.deficits}
            onConfirm={() => void handlePublishConfirm()}
            onOpenChange={setPublishDialogOpen}
            open={publishDialogOpen}
            outletName={week.outlet.name}
            weekLabel={formatWeekRangeLabel(weekStart)}
          />
        ) : null}

        <ShiftPanelSheet
          initialCreate={createShiftMode}
          isOwner={isOwner}
          onChanged={(message) => refreshAfterPanelChange(message)}
          onOpenChange={(open) => openPanel(open ? "shift" : null)}
          open={activePanel === "shift"}
          templates={templates}
          today={today}
        />

        <HolidayPanelSheet
          calendar={calendar}
          holidays={holidays}
          isOwner={isOwner}
          onChanged={(message) => refreshAfterPanelChange(message)}
          onOpenChange={(open) => openPanel(open ? "holiday" : null)}
          open={activePanel === "holiday"}
          outletId={currentOutlet.id}
          outletName={currentOutlet.name}
          today={today}
        />

        <MinStaffPanelSheet
          isOwner={isOwner}
          minStaff={week?.outlet.min_staff ?? null}
          onChanged={(message) => refreshAfterPanelChange(message)}
          onOpenChange={(open) => openPanel(open ? "min-staff" : null)}
          open={activePanel === "min-staff"}
          outletId={currentOutlet.id}
          outletName={currentOutlet.name}
        />

        <BackofficeToast onDismiss={dismiss} onHold={hold} toast={toast} />
      </div>
    </TooltipProvider>
  )
}

function AutosaveStatus({
  status,
  error,
  onRetry,
}: {
  status: SaveStatus
  error: string
  onRetry: () => void
}) {
  if (status === "idle") return null
  if (status === "saving") {
    return (
      <span className="text-caption text-muted-foreground" role="status">
        Menyimpan…
      </span>
    )
  }
  if (status === "saved") {
    return (
      <span className="text-caption text-success-strong" role="status">
        Tersimpan
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5" role="alert">
      <span
        className="text-caption font-medium text-danger-strong"
        title={error || undefined}
      >
        Belum tersimpan
      </span>
      <Button
        className="max-md:min-h-11"
        onClick={onRetry}
        size="xs"
        type="button"
        variant="outline"
      >
        <RefreshCw aria-hidden="true" data-icon="inline-start" />
        Coba lagi
      </Button>
    </span>
  )
}
