import { useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { AttendanceTimeline } from "../dev-backoffice-perlu-ditindak/detail/-timeline"
import {
  type Employee,
  formatDay,
  fromInputTime,
  outletOf,
  type Session,
  toInputTime,
  toMinutes,
} from "./-data"

export type CorrectionKind = "close" | "record"

export type CorrectionInput = {
  checkIn: string
  checkOut: string
  reason: string
}

const timeInputClass =
  "h-8 w-full rounded-[8px] border border-border bg-card px-2 text-[12px] tabular-nums focus-visible:border-primary focus-visible:outline-none aria-invalid:border-danger-strong"

/**
 * Inline administrative correction (Owner). "close" fills the missing checkout
 * of an existing session; "record" creates a session for an empty day.
 * Reason is always required.
 */
export function CorrectionForm({
  kind,
  employee,
  date,
  session,
  onCancel,
  onSave,
}: {
  kind: CorrectionKind
  employee: Employee
  date: string
  session?: Session
  onCancel: () => void
  onSave: (input: CorrectionInput) => void
}) {
  const outlet = outletOf(employee.outletId)
  const [checkIn, setCheckIn] = useState(session?.checkIn ?? outlet.opensAt)
  const [checkOut, setCheckOut] = useState(outlet.closesAt)
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState<{ time?: string; reason?: string }>({})
  const firstField = useRef<HTMLInputElement>(null)
  const reasonField = useRef<HTMLTextAreaElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const id = useId()

  useEffect(() => {
    firstField.current?.focus({ preventScroll: true })
    // Reveal the whole form once the 180 ms expand has finished.
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches
    const timer = setTimeout(
      () =>
        formRef.current?.scrollIntoView?.({
          block: "nearest",
          behavior: reduced ? "auto" : "smooth",
        }),
      reduced ? 0 : 190
    )
    return () => clearTimeout(timer)
  }, [])

  function submit() {
    const next: typeof errors = {}
    if (!checkIn || !checkOut) next.time = "Isi jam masuk dan keluar."
    else if (toMinutes(checkOut) <= toMinutes(checkIn))
      next.time = "Jam keluar harus setelah jam masuk."
    if (!reason.trim()) next.reason = "Tulis alasan koreksi."
    setErrors(next)
    if (next.time) {
      firstField.current?.focus()
      return
    }
    if (next.reason) {
      reasonField.current?.focus()
      return
    }
    onSave({ checkIn, checkOut, reason: reason.trim() })
  }

  const title = kind === "close" ? "Tutup absen keluar" : "Catat presensi"
  return (
    // Height + opacity expand, 180 ms ease-out; reduced motion: none.
    <div
      className="grid grid-rows-[1fr] opacity-100 transition-[grid-template-rows,opacity] duration-180 ease-out starting:grid-rows-[0fr] starting:opacity-0 motion-reduce:transition-none"
      data-backoffice-motion=""
    >
      <div className="min-h-0 overflow-hidden">
        <form
          ref={formRef}
          aria-label={`${title}, ${formatDay(date)}`}
          className="mt-2 flex flex-col gap-3 rounded-[8px] border border-border bg-canvas p-3"
          noValidate
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation()
              onCancel()
            }
          }}
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <p className="text-caption">
            Koreksi administratif. Catatan presensi langsung diperbarui dan
            tercatat atas nama Owner.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {kind === "close" ? (
              <div className="flex flex-col gap-1">
                <span className="text-caption">Masuk</span>
                <span className="flex h-8 items-center text-label tabular-nums">
                  {session?.checkIn}
                  <span className="ml-1 text-caption">(tercatat)</span>
                </span>
              </div>
            ) : (
              <label className="flex flex-col gap-1" htmlFor={`${id}-in`}>
                <span className="text-caption">Masuk</span>
                <input
                  aria-describedby={
                    errors.time ? `${id}-time-error` : undefined
                  }
                  aria-invalid={Boolean(errors.time) || undefined}
                  className={timeInputClass}
                  id={`${id}-in`}
                  onChange={(event) =>
                    setCheckIn(fromInputTime(event.target.value))
                  }
                  ref={firstField}
                  type="time"
                  value={toInputTime(checkIn)}
                />
              </label>
            )}
            <label className="flex flex-col gap-1" htmlFor={`${id}-out`}>
              <span className="text-caption">Keluar</span>
              <input
                aria-describedby={`${id}-out-hint${errors.time ? ` ${id}-time-error` : ""}`}
                aria-invalid={Boolean(errors.time) || undefined}
                className={timeInputClass}
                id={`${id}-out`}
                onChange={(event) =>
                  setCheckOut(fromInputTime(event.target.value))
                }
                ref={kind === "close" ? firstField : undefined}
                type="time"
                value={toInputTime(checkOut)}
              />
            </label>
          </div>
          <p className="-mt-2 text-caption" id={`${id}-out-hint`}>
            Saran: jam tutup {outlet.name} {outlet.closesAt}
          </p>
          {errors.time && (
            <p
              className="-mt-2 text-caption text-danger-strong"
              id={`${id}-time-error`}
              role="alert"
            >
              {errors.time}
            </p>
          )}
          <AttendanceTimeline
            item={{
              id: `${employee.id}-${date}-preview`,
              type: "correction",
              title,
              employee: employee.name,
              outlet: outlet.name,
              date: formatDay(date),
              age: "",
              reason,
              recordedIn: session?.checkIn ?? "—",
              recordedOut: session?.checkOut ?? "—",
              proposedIn: checkIn || "—",
              proposedOut: checkOut || "—",
              permission: true,
              employeeRequest: false,
              status: "pending",
              finalized: false,
            }}
          />
          <label className="flex flex-col gap-1" htmlFor={`${id}-reason`}>
            <span className="text-caption">
              Alasan koreksi <span className="text-danger-strong">*</span>
            </span>
            <Textarea
              aria-describedby={
                errors.reason ? `${id}-reason-error` : undefined
              }
              aria-invalid={Boolean(errors.reason) || undefined}
              aria-required="true"
              className="min-h-16 text-[12px]"
              id={`${id}-reason`}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Contoh: karyawan lupa absen keluar, dikonfirmasi lewat telepon"
              ref={reasonField}
              rows={2}
              value={reason}
            />
          </label>
          {errors.reason && (
            <p
              className="-mt-2 text-caption text-danger-strong"
              id={`${id}-reason-error`}
              role="alert"
            >
              {errors.reason}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={onCancel} size="sm" type="button" variant="ghost">
              Batal
            </Button>
            <Button size="sm" type="submit">
              Simpan koreksi
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
