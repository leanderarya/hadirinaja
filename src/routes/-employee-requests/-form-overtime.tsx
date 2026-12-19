import { type FormEvent, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { extractApiFieldErrors, localDate, shiftDate } from "./-labels"

type OvertimeField = "workDate" | "startsAt" | "endsAt" | "reason"

export function OvertimeRequestForm({
  busy,
  uncertainSubmission,
  onDirty,
  onSubmitPayload,
}: {
  busy: boolean
  uncertainSubmission: boolean
  onDirty: () => void
  onSubmitPayload: (
    body: Record<string, unknown>,
    onValidationErrors: (errors: Record<string, string[]> | undefined) => void
  ) => Promise<void>
}) {
  const formId = useId()
  const [workDate, setWorkDate] = useState(localDate())
  const [startsAt, setStartsAt] = useState("17:00")
  const [endsAt, setEndsAt] = useState("19:00")
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState<Partial<Record<OvertimeField, string>>>(
    {}
  )

  const workDateRef = useRef<HTMLInputElement>(null)
  const startsAtRef = useRef<HTMLInputElement>(null)
  const endsAtRef = useRef<HTMLInputElement>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)

  const disabled = busy || uncertainSubmission

  function clearFieldError(field: OvertimeField) {
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  function focusFirstInvalid(
    nextErrors: Partial<Record<OvertimeField, string>>
  ) {
    if (nextErrors.workDate) workDateRef.current?.focus()
    else if (nextErrors.startsAt) startsAtRef.current?.focus()
    else if (nextErrors.endsAt) endsAtRef.current?.focus()
    else if (nextErrors.reason) reasonRef.current?.focus()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: Partial<Record<OvertimeField, string>> = {}
    if (!workDate) nextErrors.workDate = "Pilih tanggal lembur."
    if (!startsAt) nextErrors.startsAt = "Isi jam mulai."
    if (!endsAt) nextErrors.endsAt = "Isi jam selesai."
    if (!reason.trim()) nextErrors.reason = "Isi alasan lembur."

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      focusFirstInvalid(nextErrors)
      return
    }

    setErrors({})
    const endDate = endsAt <= startsAt ? shiftDate(workDate, 1) : workDate
    await onSubmitPayload(
      {
        type: "overtime",
        work_date: workDate,
        starts_at: `${workDate}T${startsAt}`,
        ends_at: `${endDate}T${endsAt}`,
        reason: reason.trim(),
      },
      (apiErrors) => {
        const mapped = extractApiFieldErrors(apiErrors, {
          work_date: "workDate",
          starts_at: "startsAt",
          ends_at: "endsAt",
          reason: "reason",
        }) as Partial<Record<OvertimeField, string>>
        if (Object.keys(mapped).length > 0) {
          setErrors(mapped)
          focusFirstInvalid(mapped)
        }
      }
    )
  }

  return (
    <form
      className="flex flex-col gap-6"
      id="employee-request-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <Field data-invalid={Boolean(errors.workDate) || undefined}>
        <FieldLabel htmlFor="overtime-date">Tanggal</FieldLabel>
        <Input
          aria-describedby={
            errors.workDate ? `${formId}-date-error` : undefined
          }
          aria-invalid={Boolean(errors.workDate) || undefined}
          className="min-h-11 text-base md:text-sm"
          disabled={disabled}
          id="overtime-date"
          onChange={(event) => {
            setWorkDate(event.target.value)
            clearFieldError("workDate")
            onDirty()
          }}
          ref={workDateRef}
          required
          type="date"
          value={workDate}
        />
        {errors.workDate ? (
          <FieldError id={`${formId}-date-error`}>{errors.workDate}</FieldError>
        ) : null}
      </Field>

      <FieldGroup className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field data-invalid={Boolean(errors.startsAt) || undefined}>
          <FieldLabel htmlFor="overtime-start">Mulai</FieldLabel>
          <Input
            aria-describedby={
              errors.startsAt ? `${formId}-start-error` : undefined
            }
            aria-invalid={Boolean(errors.startsAt) || undefined}
            className="min-h-11 text-base md:text-sm"
            disabled={disabled}
            id="overtime-start"
            onChange={(event) => {
              setStartsAt(event.target.value)
              clearFieldError("startsAt")
              onDirty()
            }}
            ref={startsAtRef}
            required
            type="time"
            value={startsAt}
          />
          {errors.startsAt ? (
            <FieldError id={`${formId}-start-error`}>
              {errors.startsAt}
            </FieldError>
          ) : null}
        </Field>

        <Field data-invalid={Boolean(errors.endsAt) || undefined}>
          <FieldLabel htmlFor="overtime-end">Selesai</FieldLabel>
          <Input
            aria-describedby={errors.endsAt ? `${formId}-end-error` : undefined}
            aria-invalid={Boolean(errors.endsAt) || undefined}
            className="min-h-11 text-base md:text-sm"
            disabled={disabled}
            id="overtime-end"
            onChange={(event) => {
              setEndsAt(event.target.value)
              clearFieldError("endsAt")
              onDirty()
            }}
            ref={endsAtRef}
            required
            type="time"
            value={endsAt}
          />
          {errors.endsAt ? (
            <FieldError id={`${formId}-end-error`}>{errors.endsAt}</FieldError>
          ) : null}
        </Field>
      </FieldGroup>

      <Field data-invalid={Boolean(errors.reason) || undefined}>
        <FieldLabel htmlFor="request-reason">Alasan</FieldLabel>
        <Textarea
          aria-describedby={
            errors.reason ? `${formId}-reason-error` : undefined
          }
          aria-invalid={Boolean(errors.reason) || undefined}
          className="text-base md:text-sm"
          disabled={disabled}
          id="request-reason"
          maxLength={1000}
          onChange={(event) => {
            setReason(event.target.value)
            clearFieldError("reason")
            onDirty()
          }}
          ref={reasonRef}
          required
          value={reason}
        />
        {errors.reason ? (
          <FieldError id={`${formId}-reason-error`}>{errors.reason}</FieldError>
        ) : null}
      </Field>

      <Button
        className="min-h-11 w-full"
        disabled={busy || uncertainSubmission}
        type="submit"
      >
        {busy ? "Mengirim…" : "Kirim permintaan"}
      </Button>
    </form>
  )
}
