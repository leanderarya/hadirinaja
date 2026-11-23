import { Edit01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { OutletDayAssignment } from "@/components/outlet-day-assignment"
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
type OutletShiftPattern = {
  id: number
  version_id: number
  name: string
  start: string
  end: string
  crosses_midnight: boolean
  target: number | null
  weekdays: number[]
}

const patternWeekdays = [
  ["Senin", 1],
  ["Selasa", 2],
  ["Rabu", 3],
  ["Kamis", 4],
  ["Jumat", 5],
  ["Sabtu", 6],
  ["Minggu", 7],
] as const

function weekdayLabel(days: number[]) {
  if (days.length === 7) return "Setiap hari"
  const sorted = [...days].sort((a, b) => a - b)
  if (sorted.join(",") === "1,2,3,4") return "Senin–Kamis"
  if (sorted.join(",") === "5,6,7") return "Jumat–Minggu"
  return sorted.map((day) => patternWeekdays[day - 1]?.[0]).join(", ")
}

function OutletShiftPatternEditor({
  outletId,
  isOwner,
  shifts,
  loading,
  loadError,
  onRetry,
  onShiftsChange,
}: {
  outletId: number
  isOwner: boolean
  shifts: OutletShiftPattern[]
  loading: boolean
  loadError: string
  onRetry: () => void
  onShiftsChange: (shifts: OutletShiftPattern[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<OutletShiftPattern | null>(null)
  const [name, setName] = useState("")
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [target, setTarget] = useState("")
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState("")
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notice, setNotice] = useState("")
  const opener = useRef<HTMLElement | null>(null)
  const nameInput = useRef<HTMLInputElement | null>(null)
  const startInput = useRef<HTMLInputElement | null>(null)
  const endInput = useRef<HTMLInputElement | null>(null)
  const targetInput = useRef<HTMLInputElement | null>(null)
  const daysInput = useRef<HTMLDivElement | null>(null)
  const path = `/management/scheduling/outlets/${outletId}/shift-pattern`

  const reload = onRetry

  function openEditor(shift: OutletShiftPattern | null, element: HTMLElement) {
    opener.current = element
    setEditing(shift)
    setName(shift?.name ?? "")
    setStart(shift?.start ?? "")
    setEnd(shift?.end ?? "")
    setTarget(shift?.target == null ? "" : String(shift.target))
    setWeekdays(shift?.weekdays ?? [])
    setErrors({})
    setServerError("")
    setConfirmDelete(false)
    setOpen(true)
  }

  function closeEditor() {
    setOpen(false)
    setConfirmDelete(false)
  }

  function validate() {
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = "Masukkan nama shift."
    if (!start) next.start = "Pilih waktu mulai."
    if (!end) next.end = "Pilih waktu selesai."
    if (start && end && start === end)
      next.end = "Waktu selesai harus berbeda dari waktu mulai."
    if (
      target !== "" &&
      (!Number.isInteger(Number(target)) || Number(target) < 0)
    )
      next.target = "Masukkan target berupa angka bulat nol atau lebih."
    if (weekdays.length === 0) next.weekdays = "Pilih minimal satu hari."
    setErrors(next)
    if (next.name) nameInput.current?.focus()
    else if (next.start) startInput.current?.focus()
    else if (next.end) endInput.current?.focus()
    else if (next.target) targetInput.current?.focus()
    else if (next.weekdays) daysInput.current?.querySelector("button")?.focus()
    return Object.keys(next).length === 0
  }

  async function save(nextShifts: OutletShiftPattern[]) {
    setSaving(true)
    setServerError("")
    try {
      const response = await apiRequest<{ shifts: OutletShiftPattern[] }>(
        path,
        {
          method: "PUT",
          body: {
            reason: "Pola shift diperbarui dari halaman Jadwal",
            shifts: nextShifts.map((shift) => ({
              name: shift.name,
              start_time: shift.start,
              end_time: shift.end,
              crosses_midnight: shift.crosses_midnight,
              target: shift.target,
              weekdays: shift.weekdays,
            })),
          },
        }
      )
      onShiftsChange(response.shifts)
      closeEditor()
      setNotice("Pola shift tersimpan.")
    } catch (caught) {
      setServerError(message(caught))
    } finally {
      setSaving(false)
    }
  }

  const invalid = (field: string) =>
    errors[field] ? (
      <p
        id={`pattern-${field}-error`}
        className="text-caption text-destructive"
      >
        {errors[field]}
      </p>
    ) : null

  return (
    <section
      className="flex min-w-0 flex-col gap-3"
      aria-labelledby="shift-pattern-title"
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 id="shift-pattern-title" className="text-title">
          Pola shift
        </h2>
        {isOwner ? (
          <Button
            className="min-h-11 shrink-0"
            onClick={(event) => openEditor(null, event.currentTarget)}
          >
            Tambah shift
          </Button>
        ) : null}
      </div>
      {notice ? (
        <p role="status" className="text-caption">
          {notice}
        </p>
      ) : null}
      {loading ? (
        <div role="status" aria-label="Memuat pola shift">
          <Skeleton className="h-16 w-full" />
        </div>
      ) : loadError ? (
        <Alert variant="destructive">
          <AlertTitle>Pola shift belum tersedia</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            <span>{loadError}</span>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => reload()}
            >
              Coba lagi
            </Button>
          </AlertDescription>
        </Alert>
      ) : shifts.length === 0 ? (
        <p className="rounded-md border p-3 text-body">Belum ada pola shift.</p>
      ) : (
        <ul className="flex min-w-0 flex-col divide-y rounded-md border">
          {shifts.map((shift) => (
            <li
              key={shift.id}
              className="flex min-w-0 items-center justify-between gap-2 p-3"
            >
              <div className="min-w-0">
                <p className="text-label truncate">{shift.name}</p>
                <p className="text-caption text-muted-foreground">
                  {shift.start.slice(0, 5)}–{shift.end.slice(0, 5)}
                  {" · "}
                  {weekdayLabel(shift.weekdays)}
                  {shift.target === null
                    ? ""
                    : ` · Target ${shift.target} karyawan`}
                </p>
              </div>
              {isOwner ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0"
                  aria-label={`Ubah shift ${shift.name}`}
                  title={`Ubah shift ${shift.name}`}
                  onClick={(event) => openEditor(shift, event.currentTarget)}
                >
                  <HugeiconsIcon icon={Edit01Icon} aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value && !saving) closeEditor()
        }}
      >
        <DialogContent
          className="max-h-[85dvh] overflow-y-auto"
          finalFocus={() => opener.current}
          showCloseButton={false}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-3 right-3 size-11"
            aria-label="Tutup"
            title="Tutup"
            onClick={closeEditor}
          >
            ×
          </Button>
          <DialogHeader className="pr-12">
            <DialogTitle>
              {confirmDelete
                ? `Hapus shift ${editing?.name}?`
                : editing
                  ? `Ubah shift ${editing.name}`
                  : "Tambah shift"}
            </DialogTitle>
          </DialogHeader>
          {serverError ? (
            <Alert variant="destructive">
              <AlertTitle>Perubahan belum tersimpan</AlertTitle>
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}
          {confirmDelete ? (
            <div className="flex flex-col gap-3">
              <p className="text-body">
                Hari shift ini akan dihapus. Penugasan tersimpan tetap ada.
              </p>
              <DialogFooter className="flex-row justify-end">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setConfirmDelete(false)}
                >
                  Batal hapus
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11"
                  disabled={saving}
                  onClick={() => {
                    if (editing)
                      void save(
                        shifts.filter((shift) => shift.id !== editing.id)
                      )
                  }}
                >
                  Konfirmasi hapus shift
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form
              className="flex flex-col gap-4"
              noValidate
              onSubmit={(event) => {
                event.preventDefault()
                if (!validate()) return
                const next: OutletShiftPattern = {
                  id: editing?.id ?? 0,
                  version_id: editing?.version_id ?? 0,
                  name: name.trim(),
                  start,
                  end,
                  crosses_midnight: end < start,
                  target: target === "" ? null : Number(target),
                  weekdays: [...weekdays].sort((a, b) => a - b),
                }
                void save(
                  editing
                    ? shifts.map((shift) =>
                        shift.id === editing.id ? next : shift
                      )
                    : [...shifts, next]
                )
              }}
            >
              <FieldGroup>
                <Field data-invalid={Boolean(errors.name)}>
                  <FieldLabel htmlFor="pattern-name">Nama shift</FieldLabel>
                  <Input
                    ref={nameInput}
                    id="pattern-name"
                    value={name}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={
                      errors.name ? "pattern-name-error" : undefined
                    }
                    onChange={(event) => setName(event.target.value)}
                  />
                  {invalid("name")}
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field data-invalid={Boolean(errors.start)}>
                    <FieldLabel htmlFor="pattern-start">Mulai</FieldLabel>
                    <Input
                      ref={startInput}
                      id="pattern-start"
                      type="time"
                      value={start}
                      aria-invalid={Boolean(errors.start)}
                      aria-describedby={
                        errors.start ? "pattern-start-error" : undefined
                      }
                      onChange={(event) => setStart(event.target.value)}
                    />
                    {invalid("start")}
                  </Field>
                  <Field data-invalid={Boolean(errors.end)}>
                    <FieldLabel htmlFor="pattern-end">Selesai</FieldLabel>
                    <Input
                      ref={endInput}
                      id="pattern-end"
                      type="time"
                      value={end}
                      aria-invalid={Boolean(errors.end)}
                      aria-describedby={
                        errors.end ? "pattern-end-error" : undefined
                      }
                      onChange={(event) => setEnd(event.target.value)}
                    />
                    {invalid("end")}
                  </Field>
                </div>
                <Field data-invalid={Boolean(errors.target)}>
                  <FieldLabel htmlFor="pattern-target">
                    Target karyawan
                  </FieldLabel>
                  <Input
                    ref={targetInput}
                    id="pattern-target"
                    type="number"
                    min="0"
                    step="1"
                    value={target}
                    aria-invalid={Boolean(errors.target)}
                    aria-describedby={
                      errors.target ? "pattern-target-error" : undefined
                    }
                    onChange={(event) => setTarget(event.target.value)}
                  />
                  {invalid("target")}
                </Field>
                <Field data-invalid={Boolean(errors.weekdays)}>
                  <FieldLabel>Hari</FieldLabel>
                  <div
                    ref={daysInput}
                    role="group"
                    aria-label="Hari"
                    aria-describedby={
                      errors.weekdays ? "pattern-weekdays-error" : undefined
                    }
                    className="flex flex-wrap gap-1"
                  >
                    {patternWeekdays.map(([label, day]) => {
                      const selected = weekdays.includes(day)
                      return (
                        <Button
                          key={day}
                          type="button"
                          variant={selected ? "default" : "outline"}
                          className="min-h-11 min-w-11 px-2"
                          aria-label={label}
                          aria-pressed={selected}
                          aria-invalid={Boolean(errors.weekdays)}
                          onClick={() => {
                            setWeekdays((current) =>
                              selected
                                ? current.filter((value) => value !== day)
                                : [...current, day]
                            )
                          }}
                        >
                          {label.slice(0, 3)}
                        </Button>
                      )
                    })}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => setWeekdays([1, 2, 3, 4])}
                    >
                      Senin–Kamis
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => setWeekdays([5, 6, 7])}
                    >
                      Jumat–Minggu
                    </Button>
                  </div>
                  {errors.weekdays ? (
                    <p
                      id="pattern-weekdays-error"
                      className="text-caption text-destructive"
                    >
                      {errors.weekdays}
                    </p>
                  ) : null}
                </Field>
              </FieldGroup>
              <DialogFooter className="flex-row flex-wrap justify-between">
                {editing ? (
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-11"
                    onClick={() => {
                      setServerError("")
                      setConfirmDelete(true)
                    }}
                  >
                    Hapus shift
                  </Button>
                ) : (
                  <span />
                )}
                <Button type="submit" className="min-h-11" disabled={saving}>
                  Simpan shift
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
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
  const [patternShifts, setPatternShifts] = useState<OutletShiftPattern[]>([])
  const [patternLoading, setPatternLoading] = useState(true)
  const [patternError, setPatternError] = useState("")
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
  const patternPath = `/management/scheduling/outlets/${outletId}/shift-pattern`
  const loadPattern = useCallback(async () => {
    setPatternLoading(true)
    setPatternError("")
    try {
      const response = await apiRequest<{ shifts: OutletShiftPattern[] }>(
        patternPath
      )
      if (!Array.isArray(response?.shifts))
        throw new Error("Data pola shift tidak sesuai. Coba lagi.")
      if (alive.current) setPatternShifts(response.shifts)
    } catch (caught) {
      if (alive.current) setPatternError(message(caught))
    } finally {
      if (alive.current) setPatternLoading(false)
    }
  }, [patternPath])
  useEffect(() => {
    void loadPattern()
  }, [loadPattern])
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
    const earliestUsableMatching = matchingHours
      .filter((version) => !version.crosses_midnight)
      .map((version) => version.effective_from)
      .sort()[0]
    const formatDate = (value: string) =>
      new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${value}T12:00:00Z`))
    const sameStartHours = [
      ...new Set(
        versions
          .filter(
            (version) =>
              !version.crosses_midnight &&
              version.start_time.slice(0, 5) === start &&
              version.end_time.slice(0, 5) !== end
          )
          .map(
            (version) =>
              `${version.start_time.slice(0, 5)}–${version.end_time.slice(0, 5)}`
          )
      ),
    ]
    const reason =
      available.length > 0
        ? ""
        : !matchingHours.length
          ? sameStartHours.length
            ? `Template tersedia ${sameStartHours.join(", ")}, tetapi minggu ini perlu ${start}–${end}.`
            : `Belum ada template ${start}–${end}.`
          : !earliestUsableMatching
            ? `Template ${start}–${end} yang tersedia melintasi tengah malam dan tidak dapat dipakai untuk roster ini.`
            : earliestUsableMatching > weekStart
              ? `Template ${start}–${end} baru berlaku ${formatDate(earliestUsableMatching)}, sedangkan minggu ini mulai ${formatDate(weekStart)}.`
              : `Versi shift ${start}–${end} yang berlaku untuk minggu ini tidak tersedia.`
    return { role, start, end, available, reason }
  })
  const blockedStaffingRows = staffingRows.filter(
    ({ role, available }) =>
      available.length === 0 ||
      !available.some((version) => version.id === configuration[role])
  )
  const staffingMappingIncomplete = blockedStaffingRows.length > 0
  const blockedRoleLabels = blockedStaffingRows.map(
    ({ role }) => staffingLabels[role]
  )
  const blockedRolesText =
    blockedRoleLabels.length > 2
      ? `${blockedRoleLabels.slice(0, -1).join(", ")} dan ${blockedRoleLabels.at(-1)}`
      : blockedRoleLabels.join(" dan ")
  const staffingSubmitDescription = staffingMappingIncomplete
    ? `Sediakan versi shift yang sesuai dan pilih untuk ${blockedRolesText} sebelum menyimpan.`
    : ""
  const savedStaffingMappingInvalidRows = staffingRows.filter(
    ({ role, available }) =>
      !staffing || !available.some((version) => version.id === staffing[role])
  )
  const entryNeedsStaffingSetup = savedStaffingMappingInvalidRows.length > 0
  const allStaffingRowsEmpty = staffingRows.every(
    (row) => row.available.length === 0
  )
  const formatPlannerDate = (value: string) =>
    new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}T12:00:00Z`))
  const staffingUnavailableMessage = staffingRows
    .filter(({ available }) => available.length === 0)
    .map(({ role, reason }) => `${staffingLabels[role]}: ${reason}`)
    .join(" ")
  const dayUnavailableRows = plannerVisibleRoles(date, plannerSettings)
    .map((role) => {
      const [start, end] = plannerShiftTimes(
        role,
        plannerSettings,
        role === "evening" && isPlannerWeekend(date, plannerSettings)
      )
      const allVersions = templates.flatMap((template) => template.versions)
      const matching = allVersions.filter(
        (version) =>
          version.start_time.slice(0, 5) === start &&
          version.end_time.slice(0, 5) === end
      )
      const earliestUsable = matching
        .filter((version) => !version.crosses_midnight)
        .map((version) => version.effective_from)
        .sort()[0]
      const sameStartHours = [
        ...new Set(
          allVersions
            .filter(
              (version) =>
                !version.crosses_midnight &&
                version.start_time.slice(0, 5) === start &&
                version.end_time.slice(0, 5) !== end
            )
            .map(
              (version) =>
                `${version.start_time.slice(0, 5)}–${version.end_time.slice(0, 5)}`
            )
        ),
      ]
      return {
        role,
        start,
        end,
        available: staffingOptions(
          templates,
          role,
          date,
          plannerSettings,
          role === "evening" && isPlannerWeekend(date, plannerSettings)
        ),
        reason: !matching.length
          ? sameStartHours.length
            ? `Template tersedia ${sameStartHours.join(", ")}, tetapi tanggal ini perlu ${start}–${end}.`
            : `Belum ada template ${start}–${end}.`
          : !earliestUsable
            ? `Template ${start}–${end} yang tersedia melintasi tengah malam dan tidak dapat dipakai untuk roster ini.`
            : earliestUsable > date
              ? `Template ${start}–${end} baru berlaku ${formatPlannerDate(earliestUsable)}.`
              : `Versi shift ${start}–${end} yang berlaku pada tanggal ini tidak tersedia.`,
      }
    })
    .filter(({ available }) => available.length === 0)
  const eligibleDayShiftIds = plannerVisibleRoles(
    date,
    plannerSettings
  ).flatMap((role) =>
    staffingOptions(
      templates,
      role,
      date,
      plannerSettings,
      role === "evening" && isPlannerWeekend(date, plannerSettings)
    ).map((version) => version.id)
  )
  const invalidDayEntries = dayEntries.filter(
    (entry) =>
      entry.status === "work" &&
      !eligibleDayShiftIds.includes(entry.shift_template_version_id ?? 0)
  )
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
      <OutletShiftPatternEditor
        outletId={outletId}
        isOwner={isOwner}
        shifts={patternShifts}
        loading={patternLoading}
        loadError={patternError}
        onRetry={() => void loadPattern()}
        onShiftsChange={setPatternShifts}
      />
      <OutletDayAssignment
        outletId={outletId}
        week={data}
        shifts={patternShifts}
        weekStart={weekStart}
        onSaved={onPublished}
      />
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
              Jam shift minggu ini belum diatur. Atur dulu untuk bisa mengatur
              roster.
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
              disabled={disabled || (publishedOnly && !canSavePublished)}
              aria-describedby={
                allStaffingRowsEmpty
                  ? "planner-staffing-unavailable"
                  : undefined
              }
              onClick={() => open("staffing")}
            >
              Atur jam shift
            </Button>
            {allStaffingRowsEmpty ? (
              <p
                id="planner-staffing-unavailable"
                className="text-caption text-muted-foreground self-center"
              >
                Minggu {formatPlannerDate(weekStart)} belum dapat disiapkan.
                {staffingUnavailableMessage}{" "}
                {isOwner ? (
                  <a
                    className="underline underline-offset-4"
                    href="/settings/shift-templates"
                  >
                    Atur template shift
                  </a>
                ) : (
                  "Minta Owner menyiapkan template shift dengan jam tersebut."
                )}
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
          <AlertTitle>Konflik jadwal shift</AlertTitle>
          <AlertDescription>
            {data.staffing_report.conflicts.join(" ")}
          </AlertDescription>
        </Alert>
      ) : null}
      {data.staffing_report?.deficits.length ? (
        <p id="planner-staffing-deficits-status" className="text-body">
          Minggu {formatPlannerDate(weekStart)} memiliki{" "}
          {data.staffing_report.deficits.length} kebutuhan shift yang belum
          terpenuhi.
        </p>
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
                ? "Atur jam shift"
                : modal === "copy"
                  ? "Pratinjau salinan minggu lalu"
                  : modal === "publish"
                    ? "Tinjau publikasi"
                    : "Atur penugasan"}
            </DialogTitle>
            <DialogDescription>
              {outletName} · minggu {weekStart}.{" "}
              {modal === "staffing"
                ? "Pilih template shift untuk menetapkan jam Pagi, Tengah, dan Sore. Penugasan karyawan diatur per tanggal melalui Atur roster hari ini."
                : "Perubahan dicatat beserta alasan."}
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
                  .getElementById(
                    `planner-${blockedStaffingRows.find(({ available }) => available.length > 0)?.role ?? ""}`
                  )
                  ?.focus()
                return
              }
              if (
                modal === "entry" &&
                (entryNeedsStaffingSetup || invalidDayEntries.length > 0)
              )
                return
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
                  <AlertTitle>Jam shift belum tersedia</AlertTitle>
                  <AlertDescription>
                    Minggu {formatPlannerDate(weekStart)} belum dapat disiapkan.
                    {staffingUnavailableMessage}{" "}
                    {isOwner ? (
                      <a href="/settings/shift-templates">
                        Atur template shift
                      </a>
                    ) : (
                      "Minta Owner menyiapkan template shift dengan jam tersebut."
                    )}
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
                            !available.some(
                              (version) => version.id === configuration[role]
                            ) &&
                            (staffingSubmitAttempted ||
                              touchedStaffingRows.has(role))
                              ? "true"
                              : undefined
                          }
                          aria-describedby={
                            [
                              reason ? `planner-${role}-reason` : "",
                              available.length > 0 &&
                              !available.some(
                                (version) => version.id === configuration[role]
                              ) &&
                              (staffingSubmitAttempted ||
                                touchedStaffingRows.has(role))
                                ? `planner-${role}-error`
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" ") || undefined
                          }
                          disabled={disabled || available.length === 0}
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
                            {available.length
                              ? "Pilih template shift"
                              : "Belum tersedia"}
                          </NativeSelectOption>
                          {configuration[role] &&
                          !available.some(
                            (version) => version.id === configuration[role]
                          ) ? (
                            <NativeSelectOption
                              value={configuration[role]}
                              disabled
                            >
                              Pilihan sebelumnya tidak tersedia
                            </NativeSelectOption>
                          ) : null}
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
                        !available.some(
                          (version) => version.id === configuration[role]
                        ) &&
                        (staffingSubmitAttempted ||
                          touchedStaffingRows.has(role)) ? (
                          <p
                            id={`planner-${role}-error`}
                            className="text-caption text-destructive"
                          >
                            Pilih template shift untuk {staffingLabels[role]}.
                          </p>
                        ) : null}
                      </Field>
                    )
                  )
                : null}
              {modal === "staffing" &&
              staffingRows.some(({ available }) => available.length === 0) ? (
                <p className="text-caption">
                  {isOwner
                    ? "Buat atau revisi template dengan jam yang tercantum dan tanggal berlaku paling lambat awal minggu ini."
                    : "Minta Owner membuat atau merevisi template dengan jam yang tercantum dan tanggal berlaku paling lambat awal minggu ini."}
                  {isOwner ? (
                    <>
                      {" "}
                      <a
                        className="underline underline-offset-4"
                        href="/settings/shift-templates"
                      >
                        Atur template shift
                      </a>
                    </>
                  ) : null}
                </p>
              ) : null}
              {modal === "entry" ? (
                <>
                  {dayUnavailableRows.length > 0 ? (
                    <Alert>
                      <AlertTitle>
                        Jam shift tidak tersedia untuk tanggal ini
                      </AlertTitle>
                      <AlertDescription>
                        {dayUnavailableRows
                          .map(
                            ({ role, reason: unavailableReason }) =>
                              `${staffingLabels[role]}: ${unavailableReason}`
                          )
                          .join(" ")}{" "}
                        {isOwner ? (
                          <a href="/settings/shift-templates">
                            Atur template shift
                          </a>
                        ) : (
                          "Minta Owner menyiapkan template shift dengan jam tersebut."
                        )}
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  {entryNeedsStaffingSetup ? (
                    <div className="flex min-w-0 flex-col gap-3">
                      <p className="text-body" id="planner-entry-blocked">
                        Jam shift minggu ini belum lengkap atau tidak lagi
                        sesuai. Atur kembali jam Pagi, Tengah, dan Sore sebelum
                        mengubah roster.
                      </p>
                      <Button
                        type="button"
                        className="min-h-11"
                        onClick={() => open("staffing")}
                      >
                        Atur jam shift
                      </Button>
                    </div>
                  ) : null}
                  {staffing && !entryNeedsStaffingSetup ? (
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
                          const eligibleDayShifts = plannerVisibleRoles(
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
                            )
                          )
                          const currentShift = templates
                            .flatMap((template) =>
                              template.versions.map((version) => ({
                                ...version,
                                name: template.name,
                              }))
                            )
                            .find(
                              (version) =>
                                version.id === entry.shift_template_version_id
                            )
                          return (
                            <div
                              key={entry.employee_id}
                              className="flex flex-col gap-2 rounded-md border p-2"
                            >
                              <span className="text-label">{name}</span>
                              {entry.status === "work" &&
                              !eligibleDayShifts.some(
                                (version) =>
                                  version.id === entry.shift_template_version_id
                              ) ? (
                                <p className="text-caption text-destructive">
                                  Shift tersimpan tidak tersedia untuk tanggal
                                  ini. Pilih shift lain, Istirahat, atau Tidak
                                  dijadwalkan.
                                </p>
                              ) : null}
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
                                {entry.status === "work" &&
                                !eligibleDayShifts.some(
                                  (version) =>
                                    version.id ===
                                    entry.shift_template_version_id
                                ) ? (
                                  <NativeSelectOption
                                    value={
                                      entry.shift_template_version_id ?? ""
                                    }
                                    disabled
                                  >
                                    {currentShift
                                      ? `Shift tersimpan tidak tersedia · ${currentShift.name}`
                                      : "Shift tersimpan tidak tersedia"}
                                  </NativeSelectOption>
                                ) : null}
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
                              const mappedShift = staffingOptions(
                                templates,
                                role,
                                date,
                                plannerSettings
                              ).find(
                                (version) => version.id === staffing?.[role]
                              )
                              return (
                                <NativeSelectOption
                                  key={role}
                                  value={mappedShift?.id ?? ""}
                                  disabled={!mappedShift}
                                >
                                  {staffingLabels[role]} ·{" "}
                                  {plannerShiftTimes(
                                    role,
                                    plannerSettings
                                  ).join("–")}
                                  {mappedShift ? "" : " · belum tersedia"}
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
                          "Periksa jam shift sebelum meninjau lagi."}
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
                      Semua kebutuhan shift terpenuhi.
                    </p>
                  )}
                </>
              ) : null}
              {modal !== "copy" || copyPreview?.can_copy ? (
                (modal === "entry" && entryNeedsStaffingSetup) ||
                (modal === "staffing" && staffingMappingIncomplete) ? null : (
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
                    disabled ||
                    editBaseChanged ||
                    entryNeedsStaffingSetup ||
                    invalidDayEntries.length > 0 ||
                    reason.trim().length < 3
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
              {modal === "entry" && entryNeedsStaffingSetup ? null : (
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
                    (modal === "staffing" && staffingMappingIncomplete) ||
                    (modal === "entry" && entryNeedsStaffingSetup) ||
                    (modal === "entry" && invalidDayEntries.length > 0) ||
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
