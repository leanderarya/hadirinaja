import { Edit01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { OutletDayAssignment } from "@/components/outlet-day-assignment"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError, apiRequest } from "@/lib/api"
import type { ShiftTemplate } from "@/lib/shift-templates"
import type { PlannerWeek } from "@/lib/weekly-planner"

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
  templates: _templates,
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
  const [error, setError] = useState("")
  const alive = useRef(true)
  const callbacks = useRef({ onBusyChange, onPublished })
  callbacks.current = { onBusyChange, onPublished }
  const refresh = useCallback(async () => {
    const next = await apiRequest<PlannerWeek>(base)
    if (next.outlet.id !== outletId || next.week_start !== weekStart)
      throw new Error("Konteks roster tidak sesuai. Muat ulang.")
    if (alive.current) setData(next)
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
                .then(() => setError(""))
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
    </section>
  )
}
