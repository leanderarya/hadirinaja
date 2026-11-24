import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ApiError, apiRequest } from "@/lib/api"
import {
  type PlannerEntry,
  type PlannerWeek,
  plannerDateLabel,
  plannerDates,
} from "@/lib/weekly-planner"

type Shift = {
  id: number
  version_id: number
  name: string
  start: string
  end: string
  crosses_midnight: boolean
  target: number | null
  weekdays: number[]
}
type SavedWeek = PlannerWeek & {
  staffing_report?: { deficits?: unknown[]; checksum?: string | null }
}

function errorMessage(error: unknown) {
  if (error instanceof ApiError && error.errors)
    return Object.values(error.errors).flat().join(" ")
  return error instanceof Error ? error.message : "Permintaan belum berhasil."
}

function isoWeekday(date: string) {
  return new Date(`${date}T12:00:00Z`).getUTCDay() || 7
}

export function OutletDayAssignment({
  outletId,
  week,
  shifts,
  weekStart,
  onSaved,
}: {
  outletId: number
  week: PlannerWeek | null
  shifts: Shift[]
  weekStart: string
  onSaved?: () => void
}) {
  const [assignments, setAssignments] = useState<Map<string, number>>(() => {
    const result = new Map<string, number>()
    for (const entry of (week?.draft ?? week?.published)?.entries ?? []) {
      if (entry.status === "work" && entry.shift_template_version_id != null)
        result.set(
          `${entry.work_date}:${entry.employee_id}`,
          entry.shift_template_version_id
        )
    }
    return result
  })
  const [status, setStatus] = useState("")
  const [saving, setSaving] = useState(false)
  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [editingShift, setEditingShift] = useState<number | null>(null)
  const [view, setView] = useState("days")
  const [dayDraft, setDayDraft] = useState<Map<string, number>>(new Map())
  const dayTrigger = useRef<HTMLButtonElement | null>(null)
  const lock = useRef(false)
  const attempt = useRef<{ draft: string; publish: string } | null>(null)
  const base = `/management/scheduling/planner/outlets/${outletId}/weeks/${weekStart}`
  useEffect(() => {
    const result = new Map<string, number>()
    for (const entry of (week?.draft ?? week?.published)?.entries ?? []) {
      if (entry.status === "work" && entry.shift_template_version_id != null)
        result.set(
          `${entry.work_date}:${entry.employee_id}`,
          entry.shift_template_version_id
        )
    }
    setAssignments(result)
  }, [week])

  async function save() {
    if (!week || lock.current) return
    lock.current = true
    setSaving(true)
    setStatus("")
    const reason = "Jadwal disimpan dari halaman Jadwal"
    const currentEntries = (week.draft ?? week.published)?.entries ?? []
    const dates = plannerDates(weekStart)
    const dateEntries: PlannerEntry[] = dates.flatMap((workDate) =>
      week.employees.map((employee) => {
        const version = assignments.get(`${workDate}:${employee.id}`)
        const previous = currentEntries.find(
          (entry) =>
            entry.employee_id === employee.id && entry.work_date === workDate
        )
        return version
          ? {
              employee_id: employee.id,
              work_date: workDate,
              status: "work",
              shift_template_version_id: version,
            }
          : {
              employee_id: employee.id,
              work_date: workDate,
              status:
                previous?.status === "unscheduled" ? "unscheduled" : "rest",
              shift_template_version_id: null,
            }
      })
    )
    const keys = attempt.current ?? {
      draft: crypto.randomUUID(),
      publish: crypto.randomUUID(),
    }
    attempt.current = keys
    try {
      const staffing = week.draft?.staffing ?? week.published?.staffing ?? null
      const saved = await apiRequest<SavedWeek>(`${base}/draft`, {
        method: "PUT",
        headers: { "Idempotency-Key": keys.draft },
        body: {
          expected_version: week.version,
          reason,
          ...(staffing ? { staffing } : {}),
          entries: [
            ...currentEntries.filter(
              (entry) => !dates.includes(entry.work_date)
            ),
            ...dateEntries,
          ],
        },
      })
      await apiRequest(`${base}/publish`, {
        method: "POST",
        headers: { "Idempotency-Key": keys.publish },
        body: {
          expected_version: saved.version,
          expected_published_revision_id: saved.published?.revision_id ?? null,
          warnings_checksum: saved.staffing_report?.deficits?.length
            ? saved.staffing_report.checksum
            : null,
          reason,
        },
      })
      attempt.current = null
      setStatus("Jadwal tersimpan dan langsung berlaku.")
      onSaved?.()
    } catch (caught) {
      const uncertain = !(caught instanceof ApiError) || caught.status >= 500
      toast.error(
        uncertain ? "Hasil simpan belum pasti." : errorMessage(caught),
        {
          action: { label: "Coba lagi", onClick: () => void save() },
        }
      )
      if (!uncertain) attempt.current = null
    } finally {
      lock.current = false
      setSaving(false)
    }
  }

  if (week === null)
    return (
      <div role="status" aria-label="Memuat penugasan">
        <Skeleton className="h-40 w-full" />
      </div>
    )
  if (!week) return null
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Penugasan per tanggal</CardTitle>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <ToggleGroup
          aria-label="Tampilan penugasan"
          value={[view]}
          onValueChange={(value) => {
            if (value.length) setView(value[0])
          }}
        >
          <ToggleGroupItem
            value="days"
            aria-label="Daftar hari"
            className="min-h-11"
          >
            Daftar hari
          </ToggleGroupItem>
          <ToggleGroupItem
            value="matrix"
            aria-label="Matriks minggu"
            className="min-h-11"
          >
            Matriks minggu
          </ToggleGroupItem>
        </ToggleGroup>
        {view === "matrix" ? (
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[720px] table-fixed border-collapse text-caption">
              <caption className="sr-only">
                Penugasan dan target per shift dan hari
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="p-2 text-start">
                    Shift
                  </th>
                  {plannerDates(weekStart).map((date) => (
                    <th key={date} scope="col" className="p-2 text-center">
                      {plannerDateLabel(date)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shifts.map((shift) => (
                  <tr key={shift.id} className="border-t">
                    <th scope="row" className="p-2 text-start">
                      {shift.name}
                      <span className="block font-normal text-muted-foreground">
                        {shift.start.slice(0, 5)}–{shift.end.slice(0, 5)}
                      </span>
                    </th>
                    {plannerDates(weekStart).map((date) => {
                      const applicable = shift.weekdays.includes(
                        isoWeekday(date)
                      )
                      const assigned = applicable
                        ? week.employees.filter(
                            (employee) =>
                              assignments.get(`${date}:${employee.id}`) ===
                              shift.version_id
                          ).length
                        : null
                      const deficit =
                        assigned !== null &&
                        shift.target !== null &&
                        assigned < shift.target
                      const deficitCount = deficit
                        ? (shift.target ?? 0) - (assigned ?? 0)
                        : 0
                      return (
                        <td key={date} className="p-1 text-center">
                          {applicable ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11 w-full whitespace-normal"
                              aria-label={`${plannerDateLabel(date)}, ${shift.name}, ${assigned}/${shift.target ?? "—"}${deficit ? ` kurang ${deficitCount}` : ""}. Ubah penugasan`}
                              onClick={(event) => {
                                dayTrigger.current = event.currentTarget
                                setDayDraft(new Map(assignments))
                                setEditingDate(date)
                                setEditingShift(shift.version_id)
                              }}
                            >
                              {shift.target === null
                                ? `${assigned} orang`
                                : `${assigned}/${shift.target}`}
                              {deficit ? (
                                <span className="block">
                                  kurang {deficitCount}
                                </span>
                              ) : null}
                            </Button>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          plannerDates(weekStart).map((date) => {
            const applicable = shifts.filter((shift) =>
              shift.weekdays.includes(isoWeekday(date))
            )
            return (
              <section
                key={date}
                aria-label={`Jadwal ${plannerDateLabel(date)}`}
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border p-3"
              >
                <div className="min-w-0">
                  <h3 className="text-label">{plannerDateLabel(date)}</h3>
                  <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
                    {applicable.length === 0 ? (
                      <li className="text-caption text-muted-foreground">
                        Belum ada shift.
                      </li>
                    ) : (
                      applicable.map((shift) => {
                        const assigned = week.employees.filter(
                          (employee) =>
                            assignments.get(`${date}:${employee.id}`) ===
                            shift.version_id
                        ).length
                        const staffing =
                          shift.target === null
                            ? `${assigned} orang`
                            : `${assigned} dari ${shift.target}${assigned < shift.target ? `, kurang ${shift.target - assigned}` : ""}`
                        return (
                          <li key={shift.id} className="text-caption">
                            <span className="font-medium">{shift.name}</span>{" "}
                            {shift.start.slice(0, 5)}–{shift.end.slice(0, 5)} ·{" "}
                            {staffing}
                          </li>
                        )
                      })
                    )}
                  </ul>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0"
                  disabled={applicable.length === 0}
                  onClick={(event) => {
                    dayTrigger.current = event.currentTarget
                    setDayDraft(new Map(assignments))
                    setEditingDate(date)
                    setEditingShift(null)
                  }}
                >
                  Ubah hari
                </Button>
              </section>
            )
          })
        )}
        <p aria-live="polite" className="text-body">
          {status}
        </p>
        <Button
          className="min-h-11 w-full sm:w-fit"
          disabled={saving}
          onClick={() => void save()}
        >
          Simpan jadwal
        </Button>
        <Dialog
          open={editingDate !== null}
          onOpenChange={(open) => {
            if (!open) setEditingDate(null)
          }}
        >
          <DialogContent
            className="max-h-[85dvh] overflow-y-auto"
            finalFocus={() => dayTrigger.current}
          >
            <DialogHeader>
              <DialogTitle>
                Penugasan {editingDate ? plannerDateLabel(editingDate) : ""}
              </DialogTitle>
            </DialogHeader>
            {editingDate ? (
              <div className="flex flex-col gap-3">
                {shifts
                  .filter(
                    (shift) =>
                      shift.weekdays.includes(isoWeekday(editingDate)) &&
                      (editingShift === null ||
                        shift.version_id === editingShift)
                  )
                  .map((shift) => {
                    const assigned = week.employees.filter(
                      (employee) =>
                        dayDraft.get(`${editingDate}:${employee.id}`) ===
                        shift.version_id
                    )
                    return (
                      <fieldset
                        key={shift.id}
                        className="flex min-w-0 flex-col gap-2 rounded-md border p-3"
                      >
                        <legend className="px-1 text-label">
                          {shift.name} · {shift.start.slice(0, 5)}–
                          {shift.end.slice(0, 5)}
                          {shift.target === null
                            ? ""
                            : ` · Target ${shift.target}`}
                        </legend>
                        <p className="text-caption text-muted-foreground">
                          {assigned.length} orang dijadwalkan
                          {shift.target !== null &&
                          assigned.length < shift.target
                            ? ` · kurang ${shift.target - assigned.length} orang`
                            : ""}
                        </p>
                        <ul className="flex flex-col">
                          {week.employees.map((employee) => {
                            const key = `${editingDate}:${employee.id}`
                            const checked =
                              dayDraft.get(key) === shift.version_id
                            return (
                              <li key={employee.id}>
                                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2">
                                  <input
                                    type="checkbox"
                                    className="size-5 shrink-0 accent-primary"
                                    checked={checked}
                                    aria-label={`${employee.name}, ${shift.name}`}
                                    onChange={() =>
                                      setDayDraft((current) => {
                                        const next = new Map(current)
                                        if (checked) next.delete(key)
                                        else {
                                          next.delete(key)
                                          next.set(key, shift.version_id)
                                        }
                                        return next
                                      })
                                    }
                                  />
                                  {employee.name}
                                </label>
                              </li>
                            )
                          })}
                        </ul>
                      </fieldset>
                    )
                  })}
              </div>
            ) : null}
            <DialogFooter className="flex-row justify-end">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setEditingDate(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  setAssignments((current) => {
                    const next = new Map(current)
                    for (const key of next.keys())
                      if (editingDate && key.startsWith(`${editingDate}:`))
                        next.delete(key)
                    for (const [key, version] of dayDraft)
                      if (editingDate && key.startsWith(`${editingDate}:`))
                        next.set(key, version)
                    return next
                  })
                  setEditingDate(null)
                }}
              >
                Terapkan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
