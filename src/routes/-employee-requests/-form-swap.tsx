import {
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ApiError, apiRequest } from "@/lib/api"
import { isError, useSwr } from "@/lib/backoffice/swr-cache"
import {
  fetchPersonalWeek,
  type PublishedShiftDay,
  personalWeekKey,
  type RecipientOption,
} from "./-data"
import {
  extractApiFieldErrors,
  formatShiftRange,
  formatShortDate,
  jakartaDate,
  mondayOf,
  requestErrorMessage,
  shiftDate,
} from "./-labels"

type SwapField = "source" | "recipient" | "target" | "reason"

export function SwapRequestForm({
  sessionScope,
  weekParam,
  serverOffsetMs,
  busy,
  uncertainSubmission,
  onDirty,
  onSubmitPayload,
}: {
  sessionScope: string
  weekParam?: string
  serverOffsetMs: number
  busy: boolean
  uncertainSubmission: boolean
  onDirty: () => void
  onSubmitPayload: (
    body: Record<string, unknown>,
    onValidationErrors: (errors: Record<string, string[]> | undefined) => void
  ) => Promise<void>
}) {
  const formId = useId()
  const baseMonday = useMemo(
    () => mondayOf(jakartaDate(Date.now() + serverOffsetMs)),
    [serverOffsetMs]
  )
  const nextMonday = useMemo(() => shiftDate(baseMonday, 7), [baseMonday])
  const preferredMonday = useMemo(
    () => (weekParam ? mondayOf(weekParam) : null),
    [weekParam]
  )

  const preferredSwr = useSwr(
    preferredMonday &&
      preferredMonday !== baseMonday &&
      preferredMonday !== nextMonday
      ? personalWeekKey(sessionScope, preferredMonday)
      : null,
    (signal) => fetchPersonalWeek(preferredMonday as string, signal),
    { staleTime: 0 }
  )
  const thisWeekSwr = useSwr(
    personalWeekKey(sessionScope, baseMonday),
    (signal) => fetchPersonalWeek(baseMonday, signal),
    { staleTime: 0 }
  )
  const nextWeekSwr = useSwr(
    personalWeekKey(sessionScope, nextMonday),
    (signal) => fetchPersonalWeek(nextMonday, signal),
    { staleTime: 0 }
  )

  const eligibleShifts = useMemo(() => {
    const orderedBuckets: Array<PublishedShiftDay[] | undefined> = []
    if (preferredMonday === nextMonday) {
      orderedBuckets.push(nextWeekSwr.data?.days, thisWeekSwr.data?.days)
    } else if (preferredMonday && preferredMonday !== baseMonday) {
      orderedBuckets.push(
        preferredSwr.data?.days,
        thisWeekSwr.data?.days,
        nextWeekSwr.data?.days
      )
    } else {
      orderedBuckets.push(thisWeekSwr.data?.days, nextWeekSwr.data?.days)
    }

    const serverTimeRaw =
      preferredSwr.data?.server_time ??
      thisWeekSwr.data?.server_time ??
      nextWeekSwr.data?.server_time
    const nowMs =
      serverTimeRaw && Number.isFinite(Date.parse(serverTimeRaw))
        ? Date.parse(serverTimeRaw)
        : Date.now() + serverOffsetMs

    const seen = new Set<number>()
    const list: PublishedShiftDay[] = []
    for (const bucket of orderedBuckets) {
      if (!bucket) continue
      for (const day of bucket) {
        const entryId = day.provenance.entry_id
        if (
          day.status !== "scheduled" ||
          day.provenance.source !== "published_roster" ||
          !entryId ||
          !day.scheduled_start ||
          Date.parse(day.scheduled_start) <= nowMs ||
          seen.has(entryId)
        ) {
          continue
        }
        seen.add(entryId)
        list.push(day)
      }
    }
    return list
  }, [
    baseMonday,
    nextMonday,
    nextWeekSwr.data,
    preferredMonday,
    preferredSwr.data,
    serverOffsetMs,
    thisWeekSwr.data,
  ])

  const [sourceId, setSourceId] = useState("")
  const [kind, setKind] = useState<"swap" | "replacement">("swap")
  const [recipients, setRecipients] = useState<RecipientOption[]>([])
  const [optionsLoading, setOptionsLoading] = useState(false)
  const [optionsError, setOptionsError] = useState("")
  const [recipientId, setRecipientId] = useState("")
  const [targetId, setTargetId] = useState("")
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState<Partial<Record<SwapField, string>>>({})

  const optionsGeneration = useRef(0)
  const userPickedSourceRef = useRef(false)
  const sourceRef = useRef<HTMLSelectElement>(null)
  const recipientRef = useRef<HTMLSelectElement>(null)
  const targetRef = useRef<HTMLSelectElement>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)

  const needPreferred = Boolean(
    preferredMonday &&
      preferredMonday !== baseMonday &&
      preferredMonday !== nextMonday
  )
  const weeksSettled =
    !thisWeekSwr.isLoading &&
    !nextWeekSwr.isLoading &&
    (!needPreferred || !preferredSwr.isLoading)

  useEffect(() => {
    if (
      !weeksSettled ||
      userPickedSourceRef.current ||
      eligibleShifts.length === 0
    ) {
      return
    }
    const firstId = String(eligibleShifts[0].provenance.entry_id ?? "")
    setSourceId(firstId)
  }, [eligibleShifts, weeksSettled])

  useEffect(() => {
    if (!sourceId) return
    const generation = ++optionsGeneration.current
    const controller = new AbortController()
    setOptionsLoading(true)
    setOptionsError("")
    setRecipients([])
    setRecipientId("")
    setTargetId("")

    void apiRequest<{ recipients: RecipientOption[] }>(
      `/management/scheduling/me/changes/options?entry_id=${sourceId}`,
      { signal: controller.signal }
    )
      .then((result) => {
        if (generation !== optionsGeneration.current) return
        setRecipients(result.recipients ?? [])
      })
      .catch((caught) => {
        if (
          generation !== optionsGeneration.current ||
          (caught instanceof Error && caught.name === "AbortError")
        ) {
          return
        }
        setOptionsError(
          caught instanceof ApiError
            ? requestErrorMessage(caught)
            : "Daftar rekan belum dapat dimuat."
        )
      })
      .finally(() => {
        if (generation === optionsGeneration.current) {
          setOptionsLoading(false)
        }
      })

    return () => {
      controller.abort()
    }
  }, [sourceId])

  const weeksLoading = !weeksSettled
  const hasAnyWeekData = Boolean(
    thisWeekSwr.data || nextWeekSwr.data || preferredSwr.data
  )
  const anyWeekFailed =
    isError(thisWeekSwr.error) ||
    isError(nextWeekSwr.error) ||
    (needPreferred && isError(preferredSwr.error))
  const schedulingUnavailable = Boolean(
    thisWeekSwr.data?.unavailable &&
      nextWeekSwr.data?.unavailable &&
      (!preferredSwr.data || preferredSwr.data.unavailable)
  )

  const disabled = busy || uncertainSubmission

  function clearFieldError(field: SwapField) {
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  function focusFirstInvalid(nextErrors: Partial<Record<SwapField, string>>) {
    if (nextErrors.source) sourceRef.current?.focus()
    else if (nextErrors.recipient) {
      // An empty colleague list is disabled, so send focus to the field that can change it.
      if (recipientRef.current?.disabled) sourceRef.current?.focus()
      else recipientRef.current?.focus()
    } else if (nextErrors.target) targetRef.current?.focus()
    else if (nextErrors.reason) reasonRef.current?.focus()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: Partial<Record<SwapField, string>> = {}
    if (!sourceId) nextErrors.source = "Pilih shift yang akan ditukar."
    if (!recipientId) {
      nextErrors.recipient =
        !optionsLoading && !optionsError && recipients.length === 0
          ? "Belum ada rekan yang bisa mengambil shift ini. Pilih shift lain."
          : "Pilih rekan untuk menukar shift."
    }
    if (kind === "swap" && !targetId) {
      nextErrors.target = "Pilih shift rekan."
    }
    if (!reason.trim()) nextErrors.reason = "Isi alasan pertukaran shift."

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      focusFirstInvalid(nextErrors)
      return
    }

    setErrors({})
    await onSubmitPayload(
      {
        kind,
        source_entry_id: Number(sourceId),
        recipient_id: Number(recipientId),
        ...(kind === "swap" ? { target_entry_id: Number(targetId) } : {}),
        reason: reason.trim(),
      },
      (apiErrors) => {
        const mapped = extractApiFieldErrors(apiErrors, {
          source_entry_id: "source",
          recipient_id: "recipient",
          target_entry_id: "target",
          reason: "reason",
        }) as Partial<Record<SwapField, string>>
        if (Object.keys(mapped).length > 0) {
          setErrors(mapped)
          focusFirstInvalid(mapped)
        }
      }
    )
  }

  if (weeksLoading && !hasAnyWeekData) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4" role="status">
        <span className="sr-only">Memuat jadwal shift…</span>
        <Skeleton className="h-11 w-full rounded-md" />
        <Skeleton className="h-11 w-full rounded-md" />
      </div>
    )
  }

  if (weeksSettled && eligibleShifts.length === 0 && anyWeekFailed) {
    return (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="text-body text-danger-strong">
          Jadwal shift belum dapat dimuat.
        </p>
        <Button
          className="min-h-11"
          onClick={() => {
            void thisWeekSwr.refresh()
            void nextWeekSwr.refresh()
            if (preferredMonday) void preferredSwr.refresh()
          }}
          type="button"
          variant="outline"
        >
          Coba lagi
        </Button>
      </div>
    )
  }

  if (weeksSettled && (schedulingUnavailable || eligibleShifts.length === 0)) {
    return (
      <p className="text-body text-muted-foreground">
        Belum ada shift terjadwal yang bisa ditukar pada minggu ini atau minggu
        depan.
      </p>
    )
  }

  const noRecipients =
    Boolean(sourceId) &&
    !optionsLoading &&
    !optionsError &&
    recipients.length === 0
  const selectedRecipient = recipients.find(
    (person) => person.id === Number(recipientId)
  )

  return (
    <form
      className="flex flex-col gap-6"
      id="employee-request-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <Field data-invalid={Boolean(errors.source) || undefined}>
        <FieldLabel htmlFor="change-source">Shift saya</FieldLabel>
        <NativeSelect
          aria-describedby={
            errors.source ? `${formId}-source-error` : undefined
          }
          aria-invalid={Boolean(errors.source) || undefined}
          className="w-full [&_select]:text-base md:[&_select]:text-sm"
          disabled={disabled}
          id="change-source"
          onChange={(event) => {
            userPickedSourceRef.current = true
            setSourceId(event.target.value)
            clearFieldError("source")
            clearFieldError("recipient")
            clearFieldError("target")
            onDirty()
          }}
          ref={sourceRef}
          value={sourceId}
        >
          {!sourceId ? (
            <NativeSelectOption value="">
              {weeksSettled ? "Pilih shift" : "Memuat shift…"}
            </NativeSelectOption>
          ) : null}
          {eligibleShifts.map((day) => {
            const entryId = String(day.provenance.entry_id ?? "")
            const shiftText = formatShiftRange(day.shift, day.work_date)
            return (
              <NativeSelectOption key={entryId} value={entryId}>
                {formatShortDate(day.work_date)}
                {day.outlet?.name ? ` · ${day.outlet.name}` : ""}
                {shiftText ? ` · ${shiftText}` : ""}
              </NativeSelectOption>
            )
          })}
        </NativeSelect>
        {errors.source ? (
          <FieldError id={`${formId}-source-error`}>{errors.source}</FieldError>
        ) : null}
      </Field>

      <FieldSet>
        <FieldLegend variant="label">Jenis perubahan</FieldLegend>
        <RadioGroup
          className="gap-2"
          disabled={disabled}
          onValueChange={(value) => {
            if (value === "swap" || value === "replacement") {
              setKind(value)
              setTargetId("")
              clearFieldError("target")
              onDirty()
            }
          }}
          value={kind}
        >
          {(
            [
              ["swap", "Tukar shift"],
              ["replacement", "Minta pengganti"],
            ] as const
          ).map(([value, label]) => (
            <Field key={value} orientation="horizontal">
              <RadioGroupItem
                className="border-muted-foreground data-checked:border-primary"
                id={`${formId}-kind-${value}`}
                value={value}
              />
              <FieldLabel
                className="min-h-11 flex-1 cursor-pointer items-center font-normal"
                htmlFor={`${formId}-kind-${value}`}
              >
                {label}
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </FieldSet>

      <Field data-invalid={Boolean(errors.recipient) || undefined}>
        <FieldLabel htmlFor="change-recipient">Rekan</FieldLabel>
        <NativeSelect
          aria-describedby={
            errors.recipient ? `${formId}-recipient-error` : undefined
          }
          aria-invalid={Boolean(errors.recipient) || undefined}
          className="w-full [&_select]:text-base md:[&_select]:text-sm"
          disabled={disabled || optionsLoading || noRecipients}
          id="change-recipient"
          onChange={(event) => {
            setRecipientId(event.target.value)
            setTargetId("")
            clearFieldError("recipient")
            clearFieldError("target")
            onDirty()
          }}
          ref={recipientRef}
          value={recipientId}
        >
          <NativeSelectOption value="">
            {optionsLoading
              ? "Memuat rekan…"
              : noRecipients
                ? "Belum ada rekan yang tersedia"
                : "Pilih rekan"}
          </NativeSelectOption>
          {recipients.map((person) => (
            <NativeSelectOption key={person.id} value={person.id}>
              {person.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {optionsError ? (
          <FieldError>{optionsError}</FieldError>
        ) : errors.recipient ? (
          <FieldError id={`${formId}-recipient-error`}>
            {errors.recipient}
          </FieldError>
        ) : null}
      </Field>

      {kind === "swap" ? (
        <Field data-invalid={Boolean(errors.target) || undefined}>
          <FieldLabel htmlFor="change-target">Shift rekan</FieldLabel>
          <NativeSelect
            aria-describedby={
              errors.target ? `${formId}-target-error` : undefined
            }
            aria-invalid={Boolean(errors.target) || undefined}
            className="w-full [&_select]:text-base md:[&_select]:text-sm"
            disabled={disabled || !recipientId}
            id="change-target"
            onChange={(event) => {
              setTargetId(event.target.value)
              clearFieldError("target")
              onDirty()
            }}
            ref={targetRef}
            value={targetId}
          >
            <NativeSelectOption value="">
              {selectedRecipient?.shifts.length === 0
                ? "Rekan ini belum punya shift"
                : "Pilih shift rekan"}
            </NativeSelectOption>
            {selectedRecipient?.shifts.map((shift) => (
              <NativeSelectOption key={shift.entry_id} value={shift.entry_id}>
                {formatShortDate(shift.date)} ·{" "}
                {formatShiftRange(shift.shift, shift.date)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {errors.target ? (
            <FieldError id={`${formId}-target-error`}>
              {errors.target}
            </FieldError>
          ) : null}
        </Field>
      ) : null}

      <Field data-invalid={Boolean(errors.reason) || undefined}>
        <FieldLabel htmlFor="change-reason">Alasan</FieldLabel>
        <Textarea
          aria-describedby={
            errors.reason ? `${formId}-reason-error` : undefined
          }
          aria-invalid={Boolean(errors.reason) || undefined}
          className="text-base md:text-sm"
          disabled={disabled}
          id="change-reason"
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
