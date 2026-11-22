import { useCallback, useEffect, useRef, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { WeeklyPlannerBoard } from "@/components/weekly-planner-board"
import { ApiError, apiRequest } from "@/lib/api"
import type { ShiftTemplate } from "@/lib/shift-templates"
import { useConfigurationDraft } from "@/lib/use-configuration-draft"
import {
  isPlannerWeekend,
  type PlannerEntry,
  type PlannerWeek,
  plannerDateLabel,
  plannerShiftTimes,
  plannerVisibleRoles,
  replacePlannerEntry,
  type Staffing,
  type StaffingReport,
  staffingLabels,
  staffingOptions,
  staffingRoles,
} from "@/lib/weekly-planner"

type Command = { path: string; method: string; body: unknown; key: string }
type Modal = "staffing" | "entry" | "copy" | "publish" | null
type CopyPreview = {
  available: boolean
  can_copy: boolean
  source_week_start: string
  source_revision_id: number | null
  candidate_entries: PlannerEntry[]
  conflicts: Array<{ code: string; message: string }>
  staffing_report?: StaffingReport
}
type SaveCandidate = {
  expected_version: number
  expected_published_revision_id: number
  entries: PlannerEntry[]
  staffing: Staffing
}
type SaveReview = {
  valid: boolean
  version: number
  published_revision_id: number
  staffing_report: StaffingReport
  warnings_acknowledgement: string
}
function message(error: unknown) {
  if (error instanceof ApiError && error.errors)
    return Object.values(error.errors).flat().join(" ")
  return error instanceof Error ? error.message : "Permintaan belum berhasil."
}

export function WeeklyPlanner({
  outletId,
  outletName,
  weekStart,
  templates,
  isOwner = false,
  onBusyChange,
  onPublished,
}: {
  outletId: number
  outletName: string
  weekStart: string
  templates: ShiftTemplate[]
  isOwner?: boolean
  onBusyChange: (busy: boolean) => void
  onPublished: () => void
}) {
  const base = `/management/scheduling/planner/outlets/${outletId}/weeks/${weekStart}`
  const [data, setData] = useState<PlannerWeek | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [stale, setStale] = useState(false)
  const [writeBlocked, setWriteBlocked] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [modal, setModal] = useState<Modal>(null)
  const [editingPublished, setEditingPublished] = useState(false)
  const [reason, setReason] = useState("")
  const [configuration, setConfiguration] = useState<Staffing>({
    morning: 0,
    middle: 0,
    evening: 0,
  })
  const [touchedStaffingRows, setTouchedStaffingRows] = useState<
    Set<(typeof staffingRoles)[number]>
  >(() => new Set())
  const [staffingSubmitAttempted, setStaffingSubmitAttempted] = useState(false)
  const [editingExisting, setEditingExisting] = useState(false)
  const [employeeId, setEmployeeId] = useState("")
  const [date, setDate] = useState(weekStart)
  const [assignment, setAssignment] = useState("rest")
  const [dayEntries, setDayEntries] = useState<PlannerEntry[]>([])
  const [copyPreview, setCopyPreview] = useState<CopyPreview | null>(null)
  const [directReview, setDirectReview] = useState<{
    candidate: SaveCandidate
    result: SaveReview
  } | null>(null)
  const [preview, setPreview] = useState<{
    version: number
    staffing_report: StaffingReport
  } | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const pending = useRef<Command | null>(null)
  const alive = useRef(true)
  const actionLock = useRef(false)
  const guard = useConfigurationDraft(busy || uncertain)
  const callbacks = useRef({ onBusyChange, onPublished })
  callbacks.current = { onBusyChange, onPublished }
  const refresh = useCallback(async () => {
    const next = await apiRequest<PlannerWeek>(base)
    if (next.outlet.id !== outletId || next.week_start !== weekStart)
      throw new Error("Konteks roster tidak sesuai. Muat ulang.")
    if (alive.current) {
      setData(next)
      setPreview(null)
      setDirectReview(null)
      setCopyPreview(null)
      setAcknowledged(false)
      setStale(false)
    }
  }, [base, outletId, weekStart])
  useEffect(() => {
    alive.current = true
    void refresh()
      .catch((caught) => {
        if (alive.current) setError(message(caught))
      })
      .finally(() => {
        if (alive.current) setLoading(false)
      })
    return () => {
      alive.current = false
      callbacks.current.onBusyChange(false)
    }
  }, [refresh])
  useEffect(() => {
    callbacks.current.onBusyChange(busy || uncertain || modal !== null)
  }, [busy, uncertain, modal])
  const current = data?.draft ?? data?.published
  const entries = current?.entries ?? []
  const staffing = current?.staffing
  const plannerSettings = data?.planner_settings
  const staffingRows = staffingRoles.map((role) => {
    const [start, end] = plannerShiftTimes(role, plannerSettings)
    const versions = templates.flatMap((template) =>
      template.versions.map((version) => ({ ...version, name: template.name }))
    )
    const matchingHours = versions.filter(
      (version) =>
        version.start_time.slice(0, 5) === start &&
        version.end_time.slice(0, 5) === end
    )
    const available = staffingOptions(
      templates,
      role,
      weekStart,
      plannerSettings
    )
    const earliestMatching = matchingHours
      .map((version) => version.effective_from)
      .sort()[0]
    const earliestUsableMatching = matchingHours
      .filter((version) => !version.crosses_midnight)
      .map((version) => version.effective_from)
      .sort()[0]
    const earliestEffective = versions
      .map((version) => version.effective_from)
      .sort()[0]
    const formatDate = (value: string) =>
      new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${value}T12:00:00Z`))
    const reason =
      available.length > 0
        ? ""
        : !matchingHours.length
          ? `Belum ada template ${start}–${end}.`
          : earliestUsableMatching && earliestUsableMatching > weekStart
            ? `Template ${start}–${end} baru berlaku ${formatDate(earliestUsableMatching)}, sedangkan minggu ini mulai ${formatDate(weekStart)}.`
            : `Template shift paling awal baru berlaku ${formatDate(earliestMatching ?? earliestEffective ?? weekStart)}.`
    return { role, start, end, available, reason }
  })
  const missingStaffingRows = staffingRows.filter(
    ({ role, available }) => available.length > 0 && !configuration[role]
  )
  const staffingMappingIncomplete = missingStaffingRows.length > 0
  const staffingSubmitDescription = staffingMappingIncomplete
    ? `Lengkapi ${missingStaffingRows.map(({ role }) => staffingLabels[role]).join(" dan ")} sebelum menyimpan.`
    : ""
  const allStaffingRowsEmpty = staffingRows.every(
    (row) => row.available.length === 0
  )
  const earliestTemplateDate = templates
    .flatMap((template) =>
      template.versions.map((version) => version.effective_from)
    )
    .sort()[0]
  const formatPlannerDate = (value: string) =>
    new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}T12:00:00Z`))
  const staffingUnavailableMessage = earliestTemplateDate
    ? `Pemetaan shift untuk minggu ${formatPlannerDate(weekStart)} belum bisa disiapkan. Template shift paling awal baru berlaku ${formatPlannerDate(earliestTemplateDate)}.`
    : `Pemetaan shift untuk minggu ${formatPlannerDate(weekStart)} belum bisa disiapkan karena belum ada versi Template shift.`
  const disabled = loading || busy || stale || uncertain || writeBlocked
  const publishedOnly = Boolean(data?.published && !data.draft)
  const canSavePublished = Boolean(
    publishedOnly &&
      isOwner &&
      data?.outlet.weekly_planner_start_on &&
      data.outlet.weekly_planner_start_on <= weekStart
  )
  const directEdit =
    editingPublished && (modal === "entry" || modal === "staffing")
  const editBaseChanged = directEdit && !canSavePublished
  const directReady = Boolean(
    directReview?.result.valid &&
      (!directReview.result.staffing_report.deficits.length || acknowledged)
  )
  const report = directEdit
    ? directReview?.result.staffing_report
    : preview?.staffing_report
  const dayReport = data?.staffing_report?.days.find(
    (day) => day.work_date === date
  )
  const employeeNames = Object.fromEntries(
    (data?.employees ?? []).map((employee) => [employee.id, employee.name])
  )
  const currentPublishedEntry =
    directEdit && modal === "entry"
      ? data?.published?.entries.find(
          (entry) =>
            entry.employee_id === Number(employeeId) && entry.work_date === date
        )
      : undefined
  const shiftLabels = Object.fromEntries(
    templates.flatMap((template) =>
      template.versions.map((version) => [
        version.id,
        `${template.name} · ${version.start_time.slice(0, 5)}–${version.end_time.slice(0, 5)} · v${version.revision}`,
      ])
    )
  )

  function close() {
    setModal(null)
    guard.clear()
    setReason("")
    clearReview()
    setCopyPreview(null)
  }
  function clearReview() {
    setDirectReview(null)
    setAcknowledged(false)
  }
  function open(next: Modal) {
    setError("")
    setNotice("")
    setReason("")
    setAcknowledged(false)
    setConfiguration(staffing ?? { morning: 0, middle: 0, evening: 0 })
    setTouchedStaffingRows(new Set())
    setStaffingSubmitAttempted(false)
    setEditingPublished(
      canSavePublished && (next === "entry" || next === "staffing")
    )
    setModal(next)
  }
  async function send(command: Command) {
    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setError("")
    pending.current = command
    try {
      await apiRequest(command.path, {
        method: command.method,
        body: command.body,
        headers: { "Idempotency-Key": command.key },
      })
      if (!alive.current) return
      pending.current = null
      setUncertain(false)
      close()
      setNotice("Perubahan roster tersimpan.")
      if (
        command.path.endsWith("/publish") ||
        command.path.endsWith("/save-changes")
      )
        callbacks.current.onPublished()
      await refresh()
    } catch (caught) {
      if (!alive.current) return
      setError(message(caught))
      if (!pending.current) setStale(true)
      if (
        caught instanceof ApiError &&
        caught.status >= 400 &&
        caught.status < 500
      ) {
        pending.current = null
        setUncertain(false)
        if ([403, 404].includes(caught.status)) setWriteBlocked(true)
        if (caught.status === 422 && command.path.endsWith("/save-changes"))
          clearReview()
        if (caught.status === 409) {
          setStale(true)
          setPreview(null)
          setDirectReview(null)
          setCopyPreview(null)
          setAcknowledged(false)
        }
      } else if (pending.current) {
        setUncertain(true)
      }
    } finally {
      actionLock.current = false
      if (alive.current) setBusy(false)
    }
  }
  function save(nextEntries: PlannerEntry[], nextStaffing: Staffing) {
    if (!data || editBaseChanged) return
    if (publishedOnly) {
      if (directEdit && data.published) {
        const candidate = {
          expected_version: data.version,
          expected_published_revision_id: data.published.revision_id,
          entries: nextEntries,
          staffing: nextStaffing,
        }
        void reviewPublished(candidate)
      }
      return
    }
    void send({
      path: `${base}/draft`,
      method: "PUT",
      key: crypto.randomUUID(),
      body: {
        expected_version: data.version,
        entries: nextEntries,
        staffing: nextStaffing,
        reason,
      },
    })
  }
  async function reviewPublished(candidate: SaveCandidate) {
    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setError("")
    clearReview()
    try {
      const result = await apiRequest<SaveReview>(
        `${base}/save-changes/review`,
        {
          method: "POST",
          body: candidate,
        }
      )
      if (!alive.current) return
      if (
        result.version !== candidate.expected_version ||
        result.published_revision_id !==
          candidate.expected_published_revision_id
      ) {
        setStale(true)
        setError("Muat jadwal terbaru sebelum meninjau perubahan lagi.")
        return
      }
      setDirectReview({ candidate, result })
    } catch (caught) {
      if (!alive.current) return
      setError(message(caught))
      if (caught instanceof ApiError) {
        if (caught.status === 409) setStale(true)
        if ([403, 404].includes(caught.status)) setWriteBlocked(true)
      }
    } finally {
      actionLock.current = false
      if (alive.current) setBusy(false)
    }
  }
  async function loadCopyPreview() {
    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setError("")
    setCopyPreview(null)
    try {
      const next = await apiRequest<CopyPreview>(`${base}/copy-preview`)
      if (alive.current) setCopyPreview(next)
    } catch (caught) {
      if (alive.current) {
        setError(message(caught))
        if (caught instanceof ApiError && [403, 404].includes(caught.status))
          setWriteBlocked(true)
      }
    } finally {
      actionLock.current = false
      if (alive.current) setBusy(false)
    }
  }
  async function checkPublication() {
    if (!data?.draft || actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setError("")
    setAcknowledged(false)
    try {
      const result = await apiRequest<{
        version: number
        staffing_report: StaffingReport
      }>(`${base}/validate`, {
        method: "POST",
        body: { expected_version: data.version },
      })
      if (alive.current) {
        setPreview(result)
        open("publish")
      }
    } catch (caught) {
      if (alive.current) {
        setError(message(caught))
        if (caught instanceof ApiError && caught.status === 409) setStale(true)
      }
    } finally {
      actionLock.current = false
      if (alive.current) setBusy(false)
    }
  }
  if (loading)
    return (
      <div role="status" aria-label="Memuat planner">
        <Skeleton className="h-24 w-full" />
      </div>
    )
  if (!data)
    return (
      <Alert variant="destructive">
        <AlertTitle>Planner belum tersedia</AlertTitle>
        <AlertDescription>
          {error}
          <Button
            variant="outline"
            onClick={() => {
              setLoading(true)
              void refresh()
                .catch((caught) => setError(message(caught)))
                .finally(() => setLoading(false))
            }}
          >
            Coba lagi
          </Button>
        </AlertDescription>
      </Alert>
    )

  return (
    <section
      className="flex min-w-0 flex-col gap-4"
      aria-label={`Planner ${outletName}`}
    >
      {guard.dialog}
      <Card>
        <CardHeader>
          <CardTitle>Planner mingguan</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-caption text-muted-foreground">
            {data.published
              ? `Published #${data.published.revision_id}`
              : "Belum diterbitkan"}
            {data.draft ? ` · Draf #${data.draft.revision_id}` : ""}
            {` · Versi ${data.version}`}
          </p>
          {!staffing ? (
            <p
              className="text-caption text-muted-foreground"
              id="planner-staffing-required"
            >
              Konfigurasi shift minggu ini belum ada. Siapkan dulu untuk bisa
              mengatur roster.
            </p>
          ) : null}
          {!data.outlet.weekly_planner_start_on ||
          data.outlet.weekly_planner_start_on > weekStart ? (
            <p className="text-caption text-muted-foreground">
              Roster belum berlaku untuk minggu ini. Aktivasi sumber absensi
              memerlukan langkah Owner terpisah.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="min-h-11"
              disabled={
                disabled ||
                (publishedOnly && !canSavePublished) ||
                allStaffingRowsEmpty
              }
              aria-describedby={
                allStaffingRowsEmpty
                  ? "planner-staffing-unavailable"
                  : undefined
              }
              onClick={() => open("staffing")}
            >
              {staffing ? "Konfigurasi shift" : "Siapkan shift staffing"}
            </Button>
            {allStaffingRowsEmpty ? (
              <p
                id="planner-staffing-unavailable"
                className="text-caption text-muted-foreground self-center"
              >
                {staffingUnavailableMessage}{" "}
                <a
                  className="underline underline-offset-4"
                  href="/settings/shift-templates"
                >
                  Buka Template shift
                </a>
              </p>
            ) : null}
            <Button
              variant="outline"
              className="min-h-11"
              disabled={disabled || Boolean(current)}
              onClick={() => {
                open("copy")
                void loadCopyPreview()
              }}
            >
              Salin minggu lalu
            </Button>
            <Button
              className="min-h-11"
              disabled={disabled || !data.draft || !staffing}
              onClick={() => void checkPublication()}
            >
              Tinjau publikasi
            </Button>
          </div>
        </CardContent>
      </Card>
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>
            {stale
              ? "Versi roster berubah"
              : uncertain
                ? "Hasil perubahan belum pasti"
                : "Perubahan belum dapat dilanjutkan"}
          </AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {uncertain ? (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (pending.current) void send(pending.current)
          }}
        >
          Periksa hasil dengan kunci yang sama
        </Button>
      ) : null}
      {stale ? (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            close()
            void refresh().catch((caught) => setError(message(caught)))
          }}
        >
          Muat versi terbaru
        </Button>
      ) : null}
      {notice ? (
        <p role="status" className="text-body">
          {notice}
        </p>
      ) : null}
      {data.staffing_report?.conflicts.length ? (
        <Alert variant="destructive">
          <AlertTitle>Konflik staffing</AlertTitle>
          <AlertDescription>
            {data.staffing_report.conflicts.join(" ")}
          </AlertDescription>
        </Alert>
      ) : null}
      {data.staffing_report?.deficits.length ? (
        <Alert>
          <AlertTitle>
            {data.staffing_report.deficits.length} kebutuhan shift belum
            terpenuhi
          </AlertTitle>
          <AlertDescription>
            Kekurangan staf tidak menghalangi publikasi setelah ditinjau dan
            diakui. Penugasan tidak valid tetap ditolak.
          </AlertDescription>
        </Alert>
      ) : null}
      <WeeklyPlannerBoard
        weekStart={weekStart}
        entries={entries}
        employees={data.employees}
        report={data.staffing_report}
        shiftLabels={shiftLabels}
        plannerSettings={plannerSettings}
        disabled={disabled || (publishedOnly && !canSavePublished)}
        onEdit={(day, entry) => {
          setDate(day)
          setDayEntries(entries.filter((item) => item.work_date === day))
          setEditingExisting(false)
          setEmployeeId(entry ? String(entry.employee_id) : "")
          setAssignment(
            entry?.status === "work"
              ? String(entry.shift_template_version_id)
              : (entry?.status ?? "rest")
          )
          open("entry")
        }}
      />
      <Dialog
        open={modal !== null}
        onOpenChange={(value) => {
          if (!value && !busy && !uncertain) guard.attempt(close)
        }}
      >
        <DialogContent
          className="max-h-[85dvh] overflow-y-auto"
          showCloseButton={false}
        >
          {!busy && !uncertain ? (
            <Button
              type="button"
              variant="ghost"
              className="absolute top-4 right-4 min-h-11 min-w-11"
              onClick={() => guard.attempt(close)}
            >
              Tutup
            </Button>
          ) : null}
          <DialogHeader>
            <DialogTitle>
              {modal === "staffing"
                ? "Pemetaan shift staffing"
                : modal === "copy"
                  ? "Pratinjau salinan minggu lalu"
                  : modal === "publish"
                    ? "Tinjau publikasi"
                    : "Atur penugasan"}
            </DialogTitle>
            <DialogDescription>
              {outletName} · minggu {weekStart}. Perubahan dicatat beserta
              alasan.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Periksa kembali</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {editBaseChanged ? (
            <Alert variant="destructive">
              <AlertTitle>Jadwal ini tidak dapat langsung diubah</AlertTitle>
              <AlertDescription>
                Tutup editor dan periksa status jadwal terbaru.
              </AlertDescription>
            </Alert>
          ) : null}
          {stale ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                if (!directEdit) close()
                setBusy(true)
                try {
                  await refresh()
                  setError("")
                  if (directEdit)
                    setNotice(
                      "Jadwal terbaru dimuat. Tinjau penugasan lagi sebelum menyimpan."
                    )
                } catch (caught) {
                  setError(message(caught))
                } finally {
                  if (alive.current) setBusy(false)
                }
              }}
            >
              Muat versi terbaru
            </Button>
          ) : null}
          {uncertain ? (
            <Alert>
              <AlertTitle>Jangan kirim perubahan baru</AlertTitle>
              <AlertDescription>
                Periksa hasil permintaan yang sama sebelum melanjutkan.
              </AlertDescription>
            </Alert>
          ) : null}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (modal === "staffing" && staffingMappingIncomplete) {
                setStaffingSubmitAttempted(true)
                document
                  .getElementById(`planner-${missingStaffingRows[0].role}`)
                  ?.focus()
                return
              }
              if (disabled || editBaseChanged || reason.trim().length < 3)
                return
              if (directEdit && directReview?.result.valid) {
                if (!directReady) return
                void send({
                  path: `${base}/save-changes`,
                  method: "POST",
                  key: crypto.randomUUID(),
                  body: {
                    ...directReview.candidate,
                    reason: reason.trim(),
                    ...(acknowledged
                      ? {
                          warnings_acknowledgement:
                            directReview.result.warnings_acknowledgement,
                        }
                      : {}),
                  },
                })
                return
              }
              if (modal === "staffing") save(entries, configuration)
              if (modal === "entry" && staffing)
                save(
                  [
                    ...entries.filter((entry) => entry.work_date !== date),
                    ...dayEntries,
                  ],
                  staffing
                )
              if (modal === "copy") {
                if (
                  copyPreview?.can_copy &&
                  copyPreview.source_revision_id !== null
                )
                  void send({
                    path: `${base}/copy`,
                    method: "POST",
                    key: crypto.randomUUID(),
                    body: {
                      expected_version: data.version,
                      source_week_start: copyPreview.source_week_start,
                      source_revision_id: copyPreview.source_revision_id,
                      reason,
                    },
                  })
              }
              if (
                modal === "publish" &&
                preview?.version === data.version &&
                (!preview.staffing_report.deficits.length || acknowledged)
              )
                void send({
                  path: `${base}/publish`,
                  method: "POST",
                  key: crypto.randomUUID(),
                  body: {
                    expected_version: data.version,
                    expected_published_revision_id:
                      data.published?.revision_id ?? null,
                    warnings_checksum: acknowledged
                      ? preview.staffing_report.checksum
                      : null,
                    reason,
                  },
                })
            }}
          >
            <FieldGroup>
              {modal === "staffing" && allStaffingRowsEmpty ? (
                <Alert>
                  <AlertTitle>Pemetaan belum tersedia</AlertTitle>
                  <AlertDescription>
                    Minggu {formatPlannerDate(weekStart)} belum dapat dipetakan.
                    {earliestTemplateDate
                      ? ` Template shift paling awal baru berlaku ${formatPlannerDate(earliestTemplateDate)}. `
                      : " Belum ada versi Template shift. "}
                    <a href="/settings/shift-templates">Buka Template shift</a>
                  </AlertDescription>
                </Alert>
              ) : null}
              {modal === "staffing"
                ? staffingRows.map(
                    ({ role, start, end, available, reason }) => (
                      <Field key={role}>
                        <FieldLabel htmlFor={`planner-${role}`}>
                          {staffingLabels[role]} · {[start, end].join("–")}
                        </FieldLabel>
                        <NativeSelect
                          id={`planner-${role}`}
                          aria-invalid={
                            available.length > 0 &&
                            !configuration[role] &&
                            (staffingSubmitAttempted ||
                              touchedStaffingRows.has(role))
                              ? "true"
                              : undefined
                          }
                          aria-describedby={
                            [
                              reason ? `planner-${role}-reason` : "",
                              available.length > 0 &&
                              !configuration[role] &&
                              (staffingSubmitAttempted ||
                                touchedStaffingRows.has(role))
                                ? `planner-${role}-error`
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" ") || undefined
                          }
                          disabled={disabled}
                          value={configuration[role] || ""}
                          onChange={(event) => {
                            setTouchedStaffingRows((current) =>
                              new Set(current).add(role)
                            )
                            clearReview()
                            setConfiguration((current) => ({
                              ...current,
                              [role]: Number(event.target.value),
                            }))
                            guard.mark()
                          }}
                        >
                          <NativeSelectOption value="">
                            Pilih versi shift
                          </NativeSelectOption>
                          {available.map((version) => (
                            <NativeSelectOption
                              value={version.id}
                              key={version.id}
                            >
                              {version.name} · v{version.revision}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                        {reason ? (
                          <p
                            id={`planner-${role}-reason`}
                            className="text-caption text-muted-foreground"
                          >
                            {reason}
                          </p>
                        ) : null}
                        {available.length > 0 &&
                        !configuration[role] &&
                        (staffingSubmitAttempted ||
                          touchedStaffingRows.has(role)) ? (
                          <p
                            id={`planner-${role}-error`}
                            className="text-caption text-destructive"
                          >
                            Pilih versi shift untuk {staffingLabels[role]}.
                          </p>
                        ) : null}
                      </Field>
                    )
                  )
                : null}
              {modal === "staffing" && !allStaffingRowsEmpty ? (
                <p className="text-caption">
                  Jika versi yang sesuai belum tersedia, Owner perlu
                  menyiapkannya melalui Template shift.
                </p>
              ) : null}
              {modal === "entry" ? (
                <>
                  {!staffing ? (
                    <div className="flex min-w-0 flex-col gap-3">
                      <p className="text-body" id="planner-entry-blocked">
                        Konfigurasi shift minggu ini belum ada, jadi penugasan
                        belum bisa dibuat. Siapkan pemetaan Pagi, Tengah, dan
                        Sore lebih dulu.
                      </p>
                      <Button
                        type="button"
                        className="min-h-11"
                        onClick={() => open("staffing")}
                      >
                        Siapkan shift staffing
                      </Button>
                    </div>
                  ) : null}
                  {staffing ? (
                    <>
                      <section
                        aria-label={`Target shift ${date}`}
                        className="flex flex-col gap-2"
                      >
                        <h3 className="text-label">Target shift</h3>
                        {Object.entries(dayReport?.targets ?? {}).map(
                          ([role, target]) => {
                            const assigned = dayEntries.filter(
                              (entry) =>
                                entry.status === "work" &&
                                entry.shift_template_version_id ===
                                  staffing?.[role as keyof Staffing]
                            ).length
                            return (
                              <div
                                key={role}
                                className="flex min-h-11 items-center justify-between gap-2"
                              >
                                <span>
                                  {staffingLabels[role as keyof Staffing]}{" "}
                                  {assigned}/{target}
                                </span>
                                {assigned < Number(target) ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="min-h-11"
                                    onClick={() => {
                                      setEmployeeId("")
                                      setAssignment(
                                        String(
                                          staffing?.[role as keyof Staffing] ??
                                            ""
                                        )
                                      )
                                    }}
                                  >
                                    Tambah
                                  </Button>
                                ) : null}
                              </div>
                            )
                          }
                        )}
                      </section>
                      <section
                        aria-label={`Roster ${date}`}
                        className="flex flex-col gap-2"
                      >
                        <h3 className="text-label">Roster hari ini</h3>
                        {dayEntries.map((entry) => {
                          const name =
                            employeeNames[entry.employee_id] ??
                            `Karyawan #${entry.employee_id}`
                          return (
                            <div
                              key={entry.employee_id}
                              className="flex flex-col gap-2 rounded-md border p-2"
                            >
                              <span className="text-label">{name}</span>
                              <NativeSelect
                                aria-label={`Shift ${name}`}
                                value={String(
                                  entry.shift_template_version_id ??
                                    entry.status
                                )}
                                onChange={(event) => {
                                  const value = event.target.value
                                  setDayEntries((current) =>
                                    replacePlannerEntry(current, {
                                      ...entry,
                                      status:
                                        value === "rest" ||
                                        value === "unscheduled"
                                          ? value
                                          : "work",
                                      shift_template_version_id:
                                        value === "rest" ||
                                        value === "unscheduled"
                                          ? null
                                          : Number(value),
                                    })
                                  )
                                  clearReview()
                                  guard.mark()
                                }}
                              >
                                <NativeSelectOption value="rest">
                                  Istirahat
                                </NativeSelectOption>
                                <NativeSelectOption value="unscheduled">
                                  Tidak dijadwalkan
                                </NativeSelectOption>
                                {plannerVisibleRoles(
                                  date,
                                  plannerSettings
                                ).flatMap((role) =>
                                  staffingOptions(
                                    templates,
                                    role,
                                    date,
                                    plannerSettings,
                                    role === "evening" &&
                                      isPlannerWeekend(date, plannerSettings)
                                  ).map((version) => (
                                    <NativeSelectOption
                                      key={version.id}
                                      value={version.id}
                                    >
                                      {version.name} · v{version.revision}
                                    </NativeSelectOption>
                                  ))
                                )}
                              </NativeSelect>
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11"
                                onClick={() => {
                                  setDayEntries((current) =>
                                    current.filter(
                                      (item) =>
                                        item.employee_id !== entry.employee_id
                                    )
                                  )
                                  clearReview()
                                  guard.mark()
                                }}
                              >
                                Hapus {name}
                              </Button>
                            </div>
                          )
                        })}
                      </section>
                      <Field>
                        <FieldLabel htmlFor="planner-employee">
                          Tambah karyawan · {plannerDateLabel(date)}
                        </FieldLabel>
                        <NativeSelect
                          id="planner-employee"
                          value={employeeId}
                          disabled={disabled}
                          onChange={(event) => {
                            clearReview()
                            setEmployeeId(event.target.value)
                            guard.mark()
                          }}
                        >
                          <NativeSelectOption value="">
                            Pilih karyawan
                          </NativeSelectOption>
                          {data.employees.map((employee) => (
                            <NativeSelectOption
                              key={employee.id}
                              value={employee.id}
                            >
                              {employee.name}
                              {dayEntries.some(
                                (entry) => entry.employee_id === employee.id
                              )
                                ? " · sudah dijadwalkan"
                                : ""}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                      </Field>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={
                          disabled ||
                          !employeeId ||
                          !assignment ||
                          dayEntries.some(
                            (entry) => entry.employee_id === Number(employeeId)
                          )
                        }
                        onClick={() => {
                          if (!employeeId || !assignment) return
                          setDayEntries((current) =>
                            replacePlannerEntry(current, {
                              employee_id: Number(employeeId),
                              work_date: date,
                              status:
                                assignment === "rest" ||
                                assignment === "unscheduled"
                                  ? assignment
                                  : "work",
                              shift_template_version_id:
                                assignment === "rest" ||
                                assignment === "unscheduled"
                                  ? null
                                  : Number(assignment),
                            })
                          )
                          setEmployeeId("")
                          clearReview()
                          guard.mark()
                        }}
                      >
                        Tambah karyawan ke roster
                      </Button>
                      {directEdit && employeeId ? (
                        <p className="text-caption">
                          Jadwal terbit saat ini:{" "}
                          {currentPublishedEntry?.status === "work"
                            ? (shiftLabels[
                                currentPublishedEntry.shift_template_version_id ??
                                  0
                              ] ??
                              `Versi shift #${currentPublishedEntry.shift_template_version_id}`)
                            : currentPublishedEntry?.status === "rest"
                              ? "Istirahat"
                              : "Tidak dijadwalkan"}
                        </p>
                      ) : null}
                      <Field>
                        <FieldLabel htmlFor="planner-assignment">
                          Penugasan
                        </FieldLabel>
                        <NativeSelect
                          id="planner-assignment"
                          value={assignment}
                          disabled={disabled}
                          onChange={(event) => {
                            clearReview()
                            setAssignment(event.target.value)
                            guard.mark()
                          }}
                        >
                          <NativeSelectOption value="rest">
                            Istirahat
                          </NativeSelectOption>
                          <NativeSelectOption value="unscheduled">
                            Tidak dijadwalkan
                          </NativeSelectOption>
                          {plannerVisibleRoles(date, plannerSettings).flatMap(
                            (role) => {
                              if (
                                plannerSettings?.custom &&
                                isPlannerWeekend(date, plannerSettings)
                              ) {
                                return staffingOptions(
                                  templates,
                                  role,
                                  date,
                                  plannerSettings,
                                  role === "evening"
                                ).map((version) => (
                                  <NativeSelectOption
                                    value={version.id}
                                    key={version.id}
                                  >
                                    {version.name} · v{version.revision}
                                  </NativeSelectOption>
                                ))
                              }
                              return (
                                <NativeSelectOption
                                  key={role}
                                  value={staffing?.[role] ?? ""}
                                >
                                  {staffingLabels[role]} ·{" "}
                                  {plannerShiftTimes(
                                    role,
                                    plannerSettings
                                  ).join("–")}
                                </NativeSelectOption>
                              )
                            }
                          )}
                        </NativeSelect>
                      </Field>
                    </>
                  ) : null}
                </>
              ) : null}
              {modal === "copy" ? (
                <>
                  {busy && !copyPreview ? (
                    <p role="status">Memuat pratinjau…</p>
                  ) : null}
                  {!busy && !copyPreview && !stale && !uncertain ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => void loadCopyPreview()}
                    >
                      Muat ulang pratinjau
                    </Button>
                  ) : null}
                  {copyPreview ? (
                    <>
                      <p className="text-body">
                        Minggu sumber:{" "}
                        {plannerDateLabel(copyPreview.source_week_start)}.{" "}
                        {copyPreview.available
                          ? "Salinan hanya disimpan sebagai draf setelah Anda mengonfirmasi."
                          : "Belum ada jadwal terbit untuk minggu sumber. Tutup pratinjau untuk mulai dari jadwal kosong."}
                      </p>
                      {copyPreview.available ? (
                        copyPreview.candidate_entries.length ? (
                          <ul
                            aria-label="Penugasan yang akan disalin"
                            className="flex max-h-48 flex-col gap-1 overflow-y-auto text-caption"
                          >
                            {copyPreview.candidate_entries.map((entry) => (
                              <li
                                key={`${entry.employee_id}-${entry.work_date}`}
                                className="break-words"
                              >
                                {plannerDateLabel(entry.work_date)} ·{" "}
                                {employeeNames[entry.employee_id] ??
                                  `Karyawan #${entry.employee_id}`}{" "}
                                ·{" "}
                                {entry.status === "work"
                                  ? (shiftLabels[
                                      entry.shift_template_version_id ?? 0
                                    ] ??
                                    `Versi shift #${entry.shift_template_version_id}`)
                                  : entry.status === "rest"
                                    ? "Istirahat"
                                    : "Tidak dijadwalkan"}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-body">
                            Tidak ada penugasan untuk disalin.
                          </p>
                        )
                      ) : null}
                      {copyPreview.conflicts.some(
                        (item) =>
                          ![
                            "staffing_deficit",
                            "prior_published_revision_unavailable",
                          ].includes(item.code)
                      ) ? (
                        <Alert variant="destructive">
                          <AlertTitle>Salinan belum dapat disimpan</AlertTitle>
                          <AlertDescription>
                            {Array.from(
                              new Set(
                                copyPreview.conflicts
                                  .filter(
                                    (item) => item.code !== "staffing_deficit"
                                  )
                                  .map((item) => item.message)
                              )
                            ).join(" ")}
                          </AlertDescription>
                        </Alert>
                      ) : null}
                      {copyPreview.staffing_report?.deficits.length ? (
                        <ul
                          aria-label="Kekurangan staf"
                          className="flex max-h-36 flex-col gap-1 overflow-y-auto text-caption"
                        >
                          {copyPreview.staffing_report.deficits.map((item) => (
                            <li key={`${item.work_date}-${item.role}`}>
                              {plannerDateLabel(item.work_date)} ·{" "}
                              {staffingLabels[item.role]}: kurang {item.missing}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  ) : null}
                </>
              ) : null}
              {(modal === "publish" || directEdit) && report ? (
                <>
                  <p className="text-body">
                    {directEdit
                      ? "Setelah disimpan, perubahan langsung menggantikan jadwal terbit."
                      : `Validasi penugasan lolos untuk versi ${preview?.version}.`}
                  </p>
                  {directEdit && !directReview?.result.valid ? (
                    <Alert variant="destructive">
                      <AlertTitle>Perubahan belum dapat disimpan</AlertTitle>
                      <AlertDescription>
                        {report.conflicts.join(" ") ||
                          "Periksa pemetaan shift sebelum meninjau lagi."}
                      </AlertDescription>
                    </Alert>
                  ) : report.deficits.length ? (
                    <>
                      <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-caption">
                        {report.deficits.map((item) => (
                          <li key={`${item.work_date}-${item.role}`}>
                            {plannerDateLabel(item.work_date)} ·{" "}
                            {staffingLabels[item.role]}: {item.assigned}/
                            {item.required}, kurang {item.missing}
                          </li>
                        ))}
                      </ul>
                      <Field orientation="horizontal">
                        <Checkbox
                          id="planner-ack"
                          checked={acknowledged}
                          disabled={disabled}
                          onCheckedChange={(value) =>
                            setAcknowledged(value === true)
                          }
                        />
                        <FieldLabel htmlFor="planner-ack">
                          {directEdit
                            ? `Saya memahami ${report.deficits.length} kebutuhan shift yang belum terpenuhi pada minggu ${plannerDateLabel(weekStart)} dan tetap menyimpan perubahan.`
                            : `Saya memahami ${report.deficits.length} kebutuhan shift yang belum terpenuhi pada minggu ${plannerDateLabel(weekStart)} dan tetap memublikasikan roster.`}
                        </FieldLabel>
                      </Field>
                    </>
                  ) : (
                    <p className="text-body">
                      Seluruh target staffing terpenuhi.
                    </p>
                  )}
                </>
              ) : null}
              {modal !== "copy" || copyPreview?.can_copy ? (
                modal === "entry" && !staffing ? null : (
                  <Field>
                    <FieldLabel htmlFor="planner-reason">
                      Alasan perubahan
                    </FieldLabel>
                    <Input
                      id="planner-reason"
                      required={
                        modal !== "staffing" || !staffingMappingIncomplete
                      }
                      minLength={3}
                      maxLength={1000}
                      value={reason}
                      disabled={disabled}
                      onChange={(event) => {
                        setReason(event.target.value)
                        guard.mark()
                      }}
                    />
                  </Field>
                )
              ) : null}
            </FieldGroup>
            <DialogFooter className="mt-4 flex-wrap">
              {modal === "entry" && editingExisting && staffing ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={
                    disabled || editBaseChanged || reason.trim().length < 3
                  }
                  onClick={() =>
                    save(
                      entries.filter(
                        (entry) =>
                          entry.employee_id !== Number(employeeId) ||
                          entry.work_date !== date
                      ),
                      staffing
                    )
                  }
                >
                  {directEdit ? "Tinjau penghapusan" : "Hapus dari draf"}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy || uncertain}
                onClick={() => guard.attempt(close)}
              >
                Batal
              </Button>
              {modal === "entry" && !staffing ? null : (
                <Button
                  type="submit"
                  className="min-h-11"
                  disabled={
                    disabled ||
                    editBaseChanged ||
                    (modal !== "staffing" && reason.trim().length < 3) ||
                    (publishedOnly &&
                      (modal === "entry" || modal === "staffing") &&
                      !canSavePublished) ||
                    (modal === "copy" && !copyPreview?.can_copy) ||
                    (directEdit &&
                      Boolean(directReview?.result.valid) &&
                      !directReady) ||
                    (modal === "publish" &&
                      (!preview ||
                        preview.version !== data.version ||
                        (preview.staffing_report.deficits.length > 0 &&
                          !acknowledged)))
                  }
                  aria-describedby={
                    modal === "staffing" && staffingMappingIncomplete
                      ? "planner-staffing-incomplete"
                      : undefined
                  }
                >
                  {busy
                    ? "Memproses…"
                    : directEdit
                      ? directReview?.result.valid
                        ? "Simpan perubahan"
                        : "Tinjau perubahan"
                      : modal === "copy"
                        ? "Simpan salinan sebagai draf"
                        : modal === "publish"
                          ? "Publikasikan roster"
                          : "Simpan draf"}
                </Button>
              )}
              {modal === "staffing" && staffingMappingIncomplete ? (
                <p
                  id="planner-staffing-incomplete"
                  className="text-caption text-muted-foreground"
                >
                  {staffingSubmitDescription}
                </p>
              ) : null}
            </DialogFooter>
          </form>
          {uncertain ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (pending.current) void send(pending.current)
              }}
            >
              Periksa hasil dengan kunci yang sama
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
