import { type FormEvent, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { extractApiFieldErrors, localDate } from "./-labels"

type LeaveCategory = "permission" | "sick" | "annual"
type LeaveField = "category" | "startsOn" | "endsOn" | "reason"

export function LeaveRequestForm({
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
  const [category, setCategory] = useState<LeaveCategory>("permission")
  const [startsOn, setStartsOn] = useState(localDate())
  const [endsOn, setEndsOn] = useState(localDate())
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState<Partial<Record<LeaveField, string>>>({})

  const startsOnRef = useRef<HTMLInputElement>(null)
  const endsOnRef = useRef<HTMLInputElement>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)

  const disabled = busy || uncertainSubmission

  function clearFieldError(field: LeaveField) {
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  function focusFirstInvalid(nextErrors: Partial<Record<LeaveField, string>>) {
    if (nextErrors.startsOn) startsOnRef.current?.focus()
    else if (nextErrors.endsOn) endsOnRef.current?.focus()
    else if (nextErrors.reason) reasonRef.current?.focus()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: Partial<Record<LeaveField, string>> = {}
    if (!startsOn) nextErrors.startsOn = "Pilih tanggal mulai."
    if (!endsOn) nextErrors.endsOn = "Pilih tanggal selesai."
    else if (startsOn && endsOn < startsOn) {
      nextErrors.endsOn = "Tanggal selesai harus sama atau setelah mulai."
    }
    if (!reason.trim()) nextErrors.reason = "Isi alasan permintaan."

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      focusFirstInvalid(nextErrors)
      return
    }

    setErrors({})
    await onSubmitPayload(
      {
        type: "leave",
        category,
        starts_on: startsOn,
        ends_on: endsOn,
        reason: reason.trim(),
      },
      (apiErrors) => {
        const mapped = extractApiFieldErrors(apiErrors, {
          category: "category",
          starts_on: "startsOn",
          ends_on: "endsOn",
          reason: "reason",
        }) as Partial<Record<LeaveField, string>>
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
      <FieldSet>
        <FieldLegend variant="label">Jenis</FieldLegend>
        <RadioGroup
          className="gap-2"
          disabled={disabled}
          onValueChange={(value) => {
            if (
              value === "permission" ||
              value === "sick" ||
              value === "annual"
            ) {
              setCategory(value)
              clearFieldError("category")
              onDirty()
            }
          }}
          value={category}
        >
          {(
            [
              ["permission", "Izin"],
              ["sick", "Sakit"],
              ["annual", "Cuti"],
            ] as const
          ).map(([value, label]) => (
            <Field key={value} orientation="horizontal">
              <RadioGroupItem
                className="border-muted-foreground data-checked:border-primary"
                id={`${formId}-cat-${value}`}
                value={value}
              />
              <FieldLabel
                className="min-h-11 flex-1 cursor-pointer items-center font-normal"
                htmlFor={`${formId}-cat-${value}`}
              >
                {label}
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
        {errors.category ? <FieldError>{errors.category}</FieldError> : null}
      </FieldSet>

      <FieldGroup className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field data-invalid={Boolean(errors.startsOn) || undefined}>
          <FieldLabel htmlFor="starts-on">Mulai</FieldLabel>
          <Input
            aria-describedby={
              errors.startsOn ? `${formId}-starts-error` : undefined
            }
            aria-invalid={Boolean(errors.startsOn) || undefined}
            className="min-h-11 text-base md:text-sm"
            disabled={disabled}
            id="starts-on"
            onChange={(event) => {
              const nextStart = event.target.value
              setStartsOn(nextStart)
              if (nextStart && (!endsOn || endsOn < nextStart)) {
                setEndsOn(nextStart)
                clearFieldError("endsOn")
              }
              clearFieldError("startsOn")
              onDirty()
            }}
            ref={startsOnRef}
            required
            type="date"
            value={startsOn}
          />
          {errors.startsOn ? (
            <FieldError id={`${formId}-starts-error`}>
              {errors.startsOn}
            </FieldError>
          ) : null}
        </Field>

        <Field data-invalid={Boolean(errors.endsOn) || undefined}>
          <FieldLabel htmlFor="ends-on">Sampai</FieldLabel>
          <Input
            aria-describedby={
              errors.endsOn ? `${formId}-ends-error` : undefined
            }
            aria-invalid={Boolean(errors.endsOn) || undefined}
            className="min-h-11 text-base md:text-sm"
            disabled={disabled}
            id="ends-on"
            min={startsOn || undefined}
            onChange={(event) => {
              setEndsOn(event.target.value)
              clearFieldError("endsOn")
              onDirty()
            }}
            ref={endsOnRef}
            required
            type="date"
            value={endsOn}
          />
          {errors.endsOn ? (
            <FieldError id={`${formId}-ends-error`}>{errors.endsOn}</FieldError>
          ) : null}
        </Field>
      </FieldGroup>

      <Field data-invalid={Boolean(errors.reason) || undefined}>
        <FieldLabel htmlFor="request-reason">Alasan</FieldLabel>
        <Textarea
          aria-describedby={
            [
              category === "sick" ? `${formId}-sick-note` : null,
              errors.reason ? `${formId}-reason-error` : null,
            ]
              .filter(Boolean)
              .join(" ") || undefined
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
        {category === "sick" ? (
          <FieldDescription id={`${formId}-sick-note`}>
            Tidak perlu menulis diagnosis.
          </FieldDescription>
        ) : null}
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
