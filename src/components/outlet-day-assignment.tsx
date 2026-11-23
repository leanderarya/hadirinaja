import { useEffect, useRef, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { ApiError, apiRequest } from "@/lib/api"
import type { PlannerEntry, PlannerWeek } from "@/lib/weekly-planner"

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

function datesInWeek(start: string) {
  return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(`${start}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + offset)
    return date.toISOString().slice(0, 10)
  })
}

function isoWeekday(date: string) {
  return new Date(`${date}T12:00:00Z`).getUTCDay() || 7
}

function selectedEntries(entries: PlannerEntry[]) {
  const assignments = new Map<number, number>()
  for (const entry of entries) {
    if (entry.status === "work" && entry.shift_template_version_id != null)
      assignments.set(entry.employee_id, entry.shift_template_version_id)
  }
  return assignments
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
  const [date, setDate] = useState(weekStart)
  const [assignments, setAssignments] = useState<Map<number, number>>(() =>
    selectedEntries(
      (week?.draft ?? week?.published)?.entries.filter(
        (entry) => entry.work_date === weekStart
      ) ?? []
    )
  )
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const attempt = useRef<{ draft: string; publish: string } | null>(null)
  const base = `/management/scheduling/planner/outlets/${outletId}/weeks/${weekStart}`
  useEffect(() => {
    setAssignments(
      selectedEntries(
        (week?.draft ?? week?.published)?.entries.filter(
          (entry) => entry.work_date === date
        ) ?? []
      )
    )
  }, [week, date])

  async function save() {
    if (!week || lock.current) return
    lock.current = true
    setSaving(true)
    setError("")
    setStatus("")
    const reason = "Jadwal disimpan dari halaman Jadwal"
    const currentEntries = (week.draft ?? week.published)?.entries ?? []
    const previousDateEntries = currentEntries.filter(
      (entry) => entry.work_date === date
    )
    const dateEntries: PlannerEntry[] = week.employees.map((employee) => {
      const assignedVersion = assignments.get(employee.id)
      const previous = previousDateEntries.find(
        (entry) => entry.employee_id === employee.id
      )
      return assignedVersion
        ? {
            employee_id: employee.id,
            work_date: date,
            status: "work",
            shift_template_version_id: assignedVersion,
          }
        : {
            employee_id: employee.id,
            work_date: date,
            status: previous?.status === "unscheduled" ? "unscheduled" : "rest",
            shift_template_version_id: null,
          }
    })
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
            ...currentEntries.filter((entry) => entry.work_date !== date),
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
      const label = new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${date}T12:00:00Z`))
      setStatus(`Jadwal ${label} tersimpan dan langsung berlaku.`)
      onSaved?.()
    } catch (caught) {
      const uncertain = !(caught instanceof ApiError) || caught.status >= 500
      setError(
        uncertain
          ? "Hasil simpan belum pasti. Muat ulang halaman dan periksa jadwal sebelum mencoba lagi."
          : errorMessage(caught)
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
  const applicable = shifts.filter((shift) =>
    shift.weekdays.includes(isoWeekday(date))
  )
  const entries = (week.draft ?? week.published)?.entries ?? []
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Penugasan per tanggal</CardTitle>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <Field>
          <FieldLabel htmlFor="outlet-assignment-date">
            Tanggal jadwal
          </FieldLabel>
          <NativeSelect
            id="outlet-assignment-date"
            value={date}
            onChange={(event) => {
              const nextDate = event.target.value
              setDate(nextDate)
              setAssignments(
                selectedEntries(
                  entries.filter((entry) => entry.work_date === nextDate)
                )
              )
            }}
          >
            {datesInWeek(weekStart).map((day) => (
              <NativeSelectOption key={day} value={day}>
                {new Intl.DateTimeFormat("id-ID", {
                  weekday: "long",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }).format(new Date(`${day}T12:00:00Z`))}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {shifts.length === 0 || applicable.length === 0 ? (
          <p className="text-body">Belum ada shift untuk tanggal ini.</p>
        ) : (
          applicable.map((shift) => {
            const assigned = week.employees.filter(
              (employee) => assignments.get(employee.id) === shift.version_id
            )
            return (
              <section
                key={shift.id}
                className="flex min-w-0 flex-col gap-3 rounded-md border p-3"
                aria-label={`${shift.name} ${shift.start.slice(0, 5)}–${shift.end.slice(0, 5)}`}
              >
                <h3 className="text-label">
                  {shift.name} · {shift.start.slice(0, 5)}–
                  {shift.end.slice(0, 5)}
                </h3>
                <FieldGroup className="gap-1">
                  {week.employees.map((employee) => {
                    const checked =
                      assignments.get(employee.id) === shift.version_id
                    return (
                      <Field
                        key={employee.id}
                        orientation="horizontal"
                        className="min-h-11 items-center gap-3 rounded-md px-2 data-[checked=true]:bg-input/40"
                        data-checked={checked ? "true" : "false"}
                      >
                        <input
                          id={`assignment-${shift.id}-${employee.id}`}
                          type="checkbox"
                          className="size-5 shrink-0 accent-primary"
                          checked={checked}
                          aria-label={`${employee.name}, ${shift.name}`}
                          onChange={() =>
                            setAssignments((current) => {
                              const next = new Map(current)
                              if (checked) next.delete(employee.id)
                              else next.set(employee.id, shift.version_id)
                              return next
                            })
                          }
                        />
                        <FieldLabel
                          htmlFor={`assignment-${shift.id}-${employee.id}`}
                          className="min-h-11 flex-1 cursor-pointer items-center py-2 font-medium"
                        >
                          {employee.name}
                        </FieldLabel>
                      </Field>
                    )
                  })}
                </FieldGroup>
                {shift.target !== null ? (
                  <p className="text-caption text-muted-foreground">
                    {assigned.length} dari {shift.target} orang dijadwalkan
                    {assigned.length < shift.target
                      ? ` · kurang ${shift.target - assigned.length} orang`
                      : ""}
                  </p>
                ) : null}
              </section>
            )
          })
        )}
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Jadwal belum tersimpan</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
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
