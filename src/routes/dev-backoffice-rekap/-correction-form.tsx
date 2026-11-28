import { useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { AttendanceTimeline } from "../dev-backoffice-perlu-ditindak/detail/-timeline"
import {
  type CorrectionActor,
  type CorrectionKind,
  correctionClassification,
  correctionDiff,
  type Employee,
  formatDay,
  fromInputTime,
  outletForEmployee,
  type Session,
  TODAY,
  toInputTime,
  toMinutes,
} from "./-data"

export type { CorrectionActor, CorrectionKind } from "./-data"

export type CorrectionInput = {
  checkIn: string
  checkOut: string
  checkOutNextDay: boolean
  reason: string
}

export const REASON_CHIPS = [
  "Lupa absen keluar",
  "Absen keluar terlambat dicatat",
  "Salah outlet",
]

const TITLES: Record<CorrectionKind, string> = {
  close: "Tutup absen keluar",
  record: "Catat presensi",
  adjust: "Ubah jam",
}

const timeInputClass =
  "h-8 w-full rounded-[8px] border border-border bg-card px-2 text-[12px] tabular-nums focus-visible:border-primary focus-visible:outline-none aria-invalid:border-danger-strong"

function initialTimes(
  kind: CorrectionKind,
  session: Session | undefined,
  opensAt: string,
  closingTime: string | undefined
) {
  if (kind === "adjust" && session)
    return {
      checkIn: session.checkIn,
      checkOut: session.checkOut ?? "",
      checkOutNextDay: session.checkOutNextDay ?? false,
    }
  return {
    checkIn: session?.checkIn ?? opensAt,
    checkOut: closingTime ?? "",
    checkOutNextDay: false,
  }
}

/**
 * Inline administrative correction. "close" fills a missing checkout,
 * "adjust" changes the recorded times of a session, "record" creates a
 * session for an empty day. Reason is always required.
 *
 * `onSave` may return a promise: while it is pending the submit button is
 * disabled, and a rejection is shown inline (the API's 422 message).
 */
export function CorrectionForm({
  actor,
  kind,
  employee,
  date,
  session,
  today = TODAY,
  reviewExpected = false,
  onCancel,
  onSave,
}: {
  actor: CorrectionActor
  kind: CorrectionKind
  employee: Employee
  date: string
  session?: Session
  /** The current WIB day; a correction cannot land in the future. */
  today?: string
  /**
   * Production Supervisor: whether the server will classify this correction as
   * routine is unknown before it is sent, so the copy must not promise
   * immediate effect.
   */
  reviewExpected?: boolean
  onCancel: () => void
  onSave: (input: CorrectionInput) => void | Promise<void>
}) {
  const outlet = outletForEmployee(employee)
  const initial = initialTimes(
    kind,
    session,
    outlet.opensAt,
    outlet.closingTime
  )
  const [checkIn, setCheckIn] = useState(initial.checkIn)
  const [checkOut, setCheckOut] = useState(initial.checkOut)
  const [checkOutNextDay, setCheckOutNextDay] = useState(
    initial.checkOutNextDay
  )
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState<{
    time?: string
    reason?: string
    submit?: string
  }>({})
  const [busy, setBusy] = useState(false)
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

  const diff =
    kind === "record" || !session
      ? ""
      : correctionDiff(
          session,
          checkIn,
          checkOut,
          checkOutNextDay,
          outlet.timezone
        )
  // Without `reviewExpected` (the preview) the fixture heuristic predicts the
  // outcome. In production the server decides, so the copy and label stay
  // neutral and the toast reports what actually happened.
  const appliesImmediately =
    actor === "owner" ||
    (!reviewExpected &&
      correctionClassification(employee.id, date, session, kind, {
        checkIn,
        checkOut,
        checkOutNextDay,
      }) === "routine")
  const checkoutEarlier =
    Boolean(checkIn && checkOut) && toMinutes(checkOut) < toMinutes(checkIn)

  async function submit() {
    if (busy) return
    const next: typeof errors = {}
    const normalizedReason = reason.trim()
    if (!checkIn || !checkOut) next.time = "Isi jam masuk dan keluar."
    else if (checkoutEarlier && !checkOutNextDay)
      next.time =
        "Tandai keluar keesokan hari untuk jam yang melewati tengah malam."
    else if (!checkoutEarlier && toMinutes(checkOut) <= toMinutes(checkIn))
      next.time = "Jam keluar harus setelah jam masuk."
    else if (kind === "adjust" && !diff)
      next.time = "Jam belum berubah. Ubah jam masuk atau keluar."
    else if (checkOut && checkOutNextDay && today && date >= today)
      next.time = "Keluar keesokan hari hanya untuk hari yang sudah lewat."
    if (!normalizedReason) next.reason = "Tulis alasan koreksi."
    else if (normalizedReason.length > 1000)
      next.reason = "Alasan koreksi maksimal 1.000 karakter."
    setErrors(next)
    if (next.time) {
      firstField.current?.focus()
      return
    }
    if (next.reason) {
      reasonField.current?.focus()
      return
    }
    setBusy(true)
    try {
      await onSave({
        checkIn,
        checkOut,
        checkOutNextDay,
        reason: normalizedReason,
      })
    } catch (caught) {
      setErrors({
        submit:
          caught instanceof Error ? caught.message : "Koreksi belum tersimpan.",
      })
      return
    } finally {
      setBusy(false)
    }
  }

  const title = TITLES[kind]
  const checkInEditable = kind !== "close"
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
          aria-busy={busy || undefined}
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
            void submit()
          }}
        >
          <p className="text-caption">
            {actor === "owner"
              ? "Koreksi administratif oleh Owner. Catatan presensi langsung diperbarui."
              : actor === "supervisor"
                ? reviewExpected
                  ? "Koreksi Supervisor. Koreksi rutin langsung berlaku; koreksi sensitif menunggu keputusan Owner di Perlu ditindak."
                  : appliesImmediately
                    ? "Koreksi rutin oleh Supervisor. Catatan presensi langsung diperbarui."
                    : "Koreksi sensitif oleh Supervisor. Catatan presensi tetap sampai keputusan Owner di Perlu ditindak."
                : "Koreksi administratif. Catatan presensi langsung diperbarui."}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {checkInEditable ? (
              <label className="flex flex-col gap-1" htmlFor={`${id}-in`}>
                <span className="text-caption">Masuk</span>
                <input
                  aria-describedby={
                    errors.time ? `${id}-time-error` : undefined
                  }
                  aria-invalid={Boolean(errors.time) || undefined}
                  className={timeInputClass}
                  disabled={busy}
                  id={`${id}-in`}
                  onChange={(event) => {
                    const nextCheckIn = fromInputTime(event.target.value)
                    setCheckIn(nextCheckIn)
                    if (
                      checkOut &&
                      toMinutes(checkOut) >= toMinutes(nextCheckIn)
                    )
                      setCheckOutNextDay(false)
                  }}
                  ref={firstField}
                  type="time"
                  value={toInputTime(checkIn)}
                />
              </label>
            ) : (
              <div className="flex flex-col gap-1">
                <span className="text-caption">Masuk</span>
                <span className="flex h-8 items-center text-label tabular-nums">
                  {session?.checkIn}
                  <span className="ml-1 text-caption">(tercatat)</span>
                </span>
              </div>
            )}
            <label className="flex flex-col gap-1" htmlFor={`${id}-out`}>
              <span className="text-caption">Keluar</span>
              <input
                aria-describedby={errors.time ? `${id}-time-error` : undefined}
                aria-invalid={Boolean(errors.time) || undefined}
                className={timeInputClass}
                disabled={busy}
                id={`${id}-out`}
                onChange={(event) => {
                  const nextCheckOut = fromInputTime(event.target.value)
                  setCheckOut(nextCheckOut)
                  if (
                    nextCheckOut &&
                    toMinutes(nextCheckOut) >= toMinutes(checkIn)
                  )
                    setCheckOutNextDay(false)
                }}
                ref={checkInEditable ? undefined : firstField}
                type="time"
                value={toInputTime(checkOut)}
              />
            </label>
          </div>
          {checkoutEarlier && (
            <label className="-mt-1 flex items-center gap-2 text-caption">
              <Checkbox
                checked={checkOutNextDay}
                disabled={busy}
                onCheckedChange={(checked) =>
                  setCheckOutNextDay(checked === true)
                }
              />
              Keluar keesokan hari
            </label>
          )}
          {outlet.closingTime && checkOut !== outlet.closingTime && (
            // closingTime is fixture-only [BELUM PASTI]: the helper hides without it.
            <Button
              className="-mt-1 self-start"
              disabled={busy}
              onClick={() => setCheckOut(outlet.closingTime ?? checkOut)}
              size="xs"
              type="button"
              variant="ghost"
            >
              Samakan dengan jam tutup outlet ({outlet.closingTime})
            </Button>
          )}
          {diff && (
            <p
              aria-live="polite"
              className="-mt-1 rounded-[6px] bg-brand-50 px-2 py-1 text-caption text-brand-700 tabular-nums"
              data-testid="correction-diff"
            >
              {diff}
            </p>
          )}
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
          <div className="flex flex-col gap-1">
            <label className="text-caption" htmlFor={`${id}-reason`}>
              Alasan koreksi <span className="text-danger-strong">*</span>
            </label>
            <div
              aria-label="Alasan cepat"
              className="flex flex-wrap gap-1"
              role="group"
            >
              {REASON_CHIPS.map((chip) => (
                <Button
                  aria-pressed={reason === chip}
                  className="rounded-full"
                  disabled={busy}
                  key={chip}
                  onClick={() => {
                    setReason(chip)
                    setErrors((current) => ({ ...current, reason: undefined }))
                  }}
                  size="xs"
                  type="button"
                  variant={reason === chip ? "secondary" : "outline"}
                >
                  {chip}
                </Button>
              ))}
            </div>
            <Textarea
              aria-describedby={
                errors.reason ? `${id}-reason-error` : undefined
              }
              aria-invalid={Boolean(errors.reason) || undefined}
              aria-required="true"
              className="mt-1 min-h-16 text-[12px]"
              disabled={busy}
              id={`${id}-reason`}
              maxLength={1000}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Contoh: karyawan lupa absen keluar, dikonfirmasi lewat telepon"
              ref={reasonField}
              rows={2}
              value={reason}
            />
          </div>
          {errors.reason && (
            <p
              className="-mt-2 text-caption text-danger-strong"
              id={`${id}-reason-error`}
              role="alert"
            >
              {errors.reason}
            </p>
          )}
          {errors.submit && (
            <p className="text-caption text-danger-strong" role="alert">
              {errors.submit}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              disabled={busy}
              onClick={onCancel}
              size="sm"
              type="button"
              variant="ghost"
            >
              Batal
            </Button>
            <Button disabled={busy} size="sm" type="submit">
              {busy
                ? "Menyimpan…"
                : actor === "owner" && kind === "record"
                  ? "Catat presensi"
                  : actor === "owner" || appliesImmediately || reviewExpected
                    ? "Simpan koreksi"
                    : "Kirim koreksi"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
