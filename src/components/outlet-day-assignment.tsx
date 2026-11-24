import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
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
        {plannerDates(weekStart).map((date) => {
          const applicable = shifts.filter((shift) =>
            shift.weekdays.includes(isoWeekday(date))
          )
          return (
            <section
              key={date}
              aria-label={`Jadwal ${plannerDateLabel(date)}`}
              className="flex min-w-0 flex-col gap-3 rounded-md border p-3"
            >
              <h3 className="text-label">{plannerDateLabel(date)}</h3>
              {applicable.length === 0 ? (
                <p className="text-body">Belum ada shift.</p>
              ) : (
                applicable.map((shift) => {
                  const assigned = week.employees.filter(
                    (employee) =>
                      assignments.get(`${date}:${employee.id}`) ===
                      shift.version_id
                  )
                  return (
                    <section
                      key={shift.id}
                      className="flex min-w-0 flex-col gap-3 rounded-md border p-3"
                      aria-label={`${shift.name} ${shift.start.slice(0, 5)}–${shift.end.slice(0, 5)}`}
                    >
                      <h4 className="text-label">
                        {shift.name} · {shift.start.slice(0, 5)}–
                        {shift.end.slice(0, 5)}
                      </h4>
                      <ul className="flex flex-col gap-1">
                        {week.employees.map((employee) => {
                          const key = `${date}:${employee.id}`
                          const checked =
                            assignments.get(key) === shift.version_id
                          return (
                            <li key={employee.id}>
                              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2">
                                <input
                                  id={`assignment-${shift.id}-${employee.id}`}
                                  type="checkbox"
                                  className="size-5 shrink-0 accent-primary"
                                  checked={checked}
                                  aria-label={`${employee.name}, ${shift.name}`}
                                  onChange={() =>
                                    setAssignments((current) => {
                                      const next = new Map(current)
                                      if (checked) next.delete(key)
                                      else {
                                        for (const [assignedKey] of next)
                                          if (
                                            assignedKey.startsWith(
                                              `${date}:`
                                            ) &&
                                            next.get(assignedKey) ===
                                              shift.version_id
                                          )
                                            next.delete(assignedKey)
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
                      {shift.target !== null ? (
                        <p className="text-caption text-muted-foreground">
                          {assigned.length} dari {shift.target} orang
                          dijadwalkan
                          {assigned.length < shift.target
                            ? ` · kurang ${shift.target - assigned.length} orang`
                            : ""}
                        </p>
                      ) : null}
                    </section>
                  )
                })
              )}
            </section>
          )
        })}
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
      </CardContent>
    </Card>
  )
}
