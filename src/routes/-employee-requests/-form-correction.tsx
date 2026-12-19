import {
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ApiError } from "@/lib/api"
import {
  type CorrectionOption,
  matchingCorrection,
  type PersonalCorrectionOptions,
} from "@/lib/attendance-correction-navigation"
import { formatAttendanceTime } from "@/lib/attendance-presentation"
import { isError, useSwr } from "@/lib/backoffice/swr-cache"
import {
  canSubmitPersonalRequests,
  requestEligibilityCopy,
} from "@/lib/personal-eligibility"
import {
  type EffectiveSession,
  effectiveAttendanceKey,
  fetchEffectiveAttendance,
  type RequestsSearch,
} from "./-data"
import {
  correctionAvailabilityLabel,
  extractApiFieldErrors,
  formatShortDate,
  formatTimeInZone,
  localDate,
  requestErrorMessage,
} from "./-labels"

type CorrectionField = "date" | "option" | "checkIn" | "checkOut" | "reason"

type DateGroup = {
  date: string
  mode: "session" | "reconstruction"
  options: CorrectionOption[]
  selectable: boolean
  unavailableReason: string
}

function optionKey(option: CorrectionOption): string {
  return option.session_id !== undefined
    ? `s:${option.session_id}`
    : `r:${option.work_date}:${option.outlet.id}`
}

function buildDateGroups(
  options: PersonalCorrectionOptions | undefined
): DateGroup[] {
  if (!options) return []
  const byDate = new Map<
    string,
    { sessions: CorrectionOption[]; reconstructions: CorrectionOption[] }
  >()
  const ensure = (date: string) => {
    let entry = byDate.get(date)
    if (!entry) {
      entry = { sessions: [], reconstructions: [] }
      byDate.set(date, entry)
    }
    return entry
  }

  for (const item of options.sessions) {
    ensure(item.work_date).sessions.push(item)
  }
  for (const item of options.reconstructions) {
    ensure(item.work_date).reconstructions.push(item)
  }

  const dates = [...byDate.keys()].sort((a, b) => b.localeCompare(a))
  return dates.map((date) => {
    const entry = byDate.get(date)
    const hasSessions = (entry?.sessions.length ?? 0) > 0
    const list = hasSessions
      ? (entry?.sessions ?? [])
      : (entry?.reconstructions ?? [])
    const selectable = list.some((item) => item.can_start)
    const firstUnavailable = list.find((item) => !item.can_start)
    return {
      date,
      mode: hasSessions ? "session" : "reconstruction",
      options: list,
      selectable,
      unavailableReason: firstUnavailable
        ? correctionAvailabilityLabel(firstUnavailable, options.evaluated_at)
        : "",
    }
  })
}

export function CorrectionRequestForm({
  sessionScope,
  accessBlocked,
  search,
  tenantId,
  canSubmit,
  busy,
  uncertainSubmission,
  onDirty,
  onDeepLinkInvalid,
  onSubmitPayload,
}: {
  sessionScope: string
  accessBlocked: boolean
  search: RequestsSearch
  tenantId: number | undefined
  canSubmit: boolean
  busy: boolean
  uncertainSubmission: boolean
  onDirty: () => void
  onDeepLinkInvalid: (message: string) => void
  onSubmitPayload: (
    body: Record<string, unknown>,
    onValidationErrors: (errors: Record<string, string[]> | undefined) => void
  ) => Promise<void>
}) {
  const formId = useId()
  const isDeepLink = Boolean(search.correction)
  const outsideDefaultRange =
    search.workDate &&
    (search.workDate < localDate(13) || search.workDate > localDate())
  const from = outsideDefaultRange ? (search.workDate as string) : localDate(13)
  const to = outsideDefaultRange ? (search.workDate as string) : localDate()

  const shouldFetch = !accessBlocked && search.correction !== "invalid"
  const effectiveSwr = useSwr(
    shouldFetch ? effectiveAttendanceKey(sessionScope, from, to) : null,
    (signal) => fetchEffectiveAttendance(from, to, signal),
    { staleTime: 0 }
  )

  const [selectedDate, setSelectedDate] = useState("")
  const [selectedOptionKey, setSelectedOptionKey] = useState("")
  const [effectiveCheckIn, setEffectiveCheckIn] = useState("")
  const [effectiveCheckOut, setEffectiveCheckOut] = useState("")
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState<
    Partial<Record<CorrectionField, string>>
  >({})

  const appliedDeepLinkRef = useRef("")
  const dateRef = useRef<HTMLSelectElement>(null)
  const optionRef = useRef<HTMLSelectElement>(null)
  const checkInRef = useRef<HTMLInputElement>(null)
  const checkOutRef = useRef<HTMLInputElement>(null)
  const reasonRef = useRef<HTMLTextAreaElement>(null)

  const correctionOptions = effectiveSwr.data?.correction_options
  const attendanceDays = effectiveSwr.data?.attendance ?? []

  const sessionsById = useMemo(() => {
    const map = new Map<number, EffectiveSession & { workDate: string }>()
    for (const day of attendanceDays) {
      for (const session of day.sessions) {
        map.set(session.id, { ...session, workDate: day.work_date })
      }
    }
    return map
  }, [attendanceDays])

  const dateGroups = useMemo(
    () => buildDateGroups(correctionOptions),
    [correctionOptions]
  )

  const activeGroup = useMemo(
    () => dateGroups.find((group) => group.date === selectedDate) ?? null,
    [dateGroups, selectedDate]
  )

  const selectedOption = useMemo(() => {
    if (!correctionOptions) return undefined
    const pool = [
      ...correctionOptions.sessions,
      ...correctionOptions.reconstructions,
    ]
    return pool.find((opt) => optionKey(opt) === selectedOptionKey)
  }, [correctionOptions, selectedOptionKey])

  const matchedSession = useMemo(() => {
    if (!selectedOption || selectedOption.session_id === undefined) {
      return undefined
    }
    return sessionsById.get(selectedOption.session_id)
  }, [selectedOption, sessionsById])

  useEffect(() => {
    if (!isDeepLink) return
    const key = JSON.stringify(search)
    if (search.correction === "invalid") {
      if (appliedDeepLinkRef.current !== key) {
        appliedDeepLinkRef.current = key
        onDeepLinkInvalid(
          "Konteks koreksi tidak tersedia atau batas pengajuannya sudah lewat. Pilih kembali dari riwayat kehadiran."
        )
      }
      return
    }
    if (!effectiveSwr.data || appliedDeepLinkRef.current === key) return
    appliedDeepLinkRef.current = key

    const matched = matchingCorrection(search, correctionOptions)
    if (
      !matched ||
      !canSubmit ||
      correctionOptions?.tenant_id !== tenantId ||
      (search.employeeId !== undefined &&
        correctionOptions?.employee_id !== search.employeeId)
    ) {
      onDeepLinkInvalid(
        "Konteks koreksi tidak tersedia atau batas pengajuannya sudah lewat. Pilih kembali dari riwayat kehadiran."
      )
      return
    }

    setSelectedDate(matched.work_date)
    setSelectedOptionKey(optionKey(matched))
    setEffectiveCheckIn("")
    setEffectiveCheckOut("")
    setReason("")
    setErrors({})
  }, [
    canSubmit,
    correctionOptions,
    effectiveSwr.data,
    isDeepLink,
    onDeepLinkInvalid,
    search,
    tenantId,
  ])

  const disabled = busy || uncertainSubmission

  function clearFieldError(field: CorrectionField) {
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  function focusFirstInvalid(
    nextErrors: Partial<Record<CorrectionField, string>>
  ) {
    if (nextErrors.date) dateRef.current?.focus()
    else if (nextErrors.option) optionRef.current?.focus()
    else if (nextErrors.checkIn) checkInRef.current?.focus()
    else if (nextErrors.checkOut) checkOutRef.current?.focus()
    else if (nextErrors.reason) reasonRef.current?.focus()
  }

  function handleDateChange(nextDate: string) {
    setSelectedDate(nextDate)
    clearFieldError("date")
    clearFieldError("option")
    onDirty()
    const group = dateGroups.find((item) => item.date === nextDate)
    if (!group) {
      setSelectedOptionKey("")
      return
    }
    const startable = group.options.filter((opt) => opt.can_start)
    if (group.options.length === 1 && startable.length === 1) {
      setSelectedOptionKey(optionKey(startable[0]))
    } else {
      setSelectedOptionKey("")
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: Partial<Record<CorrectionField, string>> = {}

    if (!selectedDate) {
      nextErrors.date = "Pilih tanggal koreksi."
    } else if (!selectedOption?.can_start) {
      if (activeGroup && activeGroup.options.length > 1) {
        nextErrors.option =
          activeGroup.mode === "session"
            ? "Pilih jam absen yang akan dikoreksi."
            : "Pilih outlet yang akan diajukan."
      } else {
        nextErrors.date = "Tanggal ini tidak dapat diajukan."
      }
    }

    const kind = selectedOption?.correction_type
    const isReconstruction = kind === "reconstruction"
    const needsCheckIn = isReconstruction || kind === "check_in"
    const needsCheckOut = isReconstruction || kind === "missing_checkout"

    if (selectedOption?.can_start) {
      if (needsCheckIn && !effectiveCheckIn) {
        nextErrors.checkIn = "Isi jam masuk."
      }
      if (needsCheckOut && !effectiveCheckOut) {
        nextErrors.checkOut = "Isi jam keluar."
      }
      if (kind === "session" && !effectiveCheckIn && !effectiveCheckOut) {
        nextErrors.checkIn = "Isi jam masuk atau jam keluar yang diajukan."
      }
      if (effectiveCheckIn && effectiveCheckOut) {
        const checkInMs = Date.parse(effectiveCheckIn)
        const checkOutMs = Date.parse(effectiveCheckOut)
        if (
          Number.isFinite(checkInMs) &&
          Number.isFinite(checkOutMs) &&
          checkOutMs <= checkInMs
        ) {
          nextErrors.checkOut = "Jam keluar harus setelah jam masuk."
        }
      }
    }

    if (!reason.trim()) {
      nextErrors.reason = "Isi alasan koreksi."
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      focusFirstInvalid(nextErrors)
      return
    }

    if (!selectedOption) return
    setErrors({})

    let body: Record<string, unknown>
    if (isReconstruction) {
      body = {
        type: "attendance_correction",
        correction_target: "reconstruction",
        work_date: selectedOption.work_date,
        effective_outlet_id: selectedOption.outlet.id,
        effective_check_in_at: new Date(effectiveCheckIn).toISOString(),
        effective_check_out_at: new Date(effectiveCheckOut).toISOString(),
        reason: reason.trim(),
      }
    } else {
      body = {
        type: "attendance_correction",
        attendance_session_id: Number(selectedOption.session_id),
        ...(kind !== "missing_checkout" && effectiveCheckIn
          ? { effective_check_in_at: new Date(effectiveCheckIn).toISOString() }
          : {}),
        ...(kind !== "check_in" && effectiveCheckOut
          ? {
              effective_check_out_at: new Date(effectiveCheckOut).toISOString(),
            }
          : {}),
        reason: reason.trim(),
      }
    }

    await onSubmitPayload(body, (apiErrors) => {
      const mapped = extractApiFieldErrors(apiErrors, {
        work_date: "date",
        effective_outlet_id: "option",
        attendance_session_id: "option",
        effective_check_in_at: "checkIn",
        effective_check_out_at: "checkOut",
        reason: "reason",
      }) as Partial<Record<CorrectionField, string>>
      if (Object.keys(mapped).length > 0) {
        setErrors(mapped)
        focusFirstInvalid(mapped)
      }
    })
  }

  if (effectiveSwr.isLoading) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4" role="status">
        <span className="sr-only">Memuat opsi koreksi…</span>
        <Skeleton className="h-11 w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
      </div>
    )
  }

  const effectiveAccess = effectiveSwr.data?.access
  if (effectiveAccess && !canSubmitPersonalRequests(effectiveAccess)) {
    const copy =
      effectiveAccess.status !== "available"
        ? requestEligibilityCopy(effectiveAccess.status)
        : null
    if (copy) {
      return (
        <Alert>
          <AlertTitle>{copy.title}</AlertTitle>
          <AlertDescription>{copy.description}</AlertDescription>
        </Alert>
      )
    }
  }

  if (isError(effectiveSwr.error) && !effectiveSwr.data) {
    const message =
      effectiveSwr.error instanceof ApiError
        ? requestErrorMessage(effectiveSwr.error)
        : "Opsi koreksi belum dapat dimuat."
    return (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="text-body text-danger-strong">{message}</p>
        <Button
          className="min-h-11"
          onClick={() => void effectiveSwr.refresh()}
          type="button"
          variant="outline"
        >
          Coba lagi
        </Button>
      </div>
    )
  }

  const deviceTimezone =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : ""
  const outletTimezone = selectedOption?.deadline.historical_timezone ?? ""
  const showTimezoneHint = Boolean(
    selectedOption &&
      deviceTimezone &&
      outletTimezone &&
      deviceTimezone !== outletTimezone
  )

  const correctionKind = selectedOption?.correction_type
  const isReconstruction = correctionKind === "reconstruction"
  const showCheckIn =
    Boolean(selectedOption) && correctionKind !== "missing_checkout"
  const showCheckOut = Boolean(selectedOption) && correctionKind !== "check_in"

  return (
    <form
      className="flex flex-col gap-6"
      id="employee-request-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      {!isDeepLink ? (
        <Field data-invalid={Boolean(errors.date) || undefined}>
          <FieldLabel htmlFor="correction-date">Tanggal</FieldLabel>
          <NativeSelect
            aria-describedby={errors.date ? `${formId}-date-error` : undefined}
            aria-invalid={Boolean(errors.date) || undefined}
            className="w-full [&_select]:text-base md:[&_select]:text-sm"
            disabled={disabled || dateGroups.length === 0}
            id="correction-date"
            onChange={(event) => handleDateChange(event.target.value)}
            ref={dateRef}
            value={selectedDate}
          >
            <NativeSelectOption value="">
              {dateGroups.length > 0
                ? "Pilih tanggal"
                : "Belum ada tanggal yang dapat dikoreksi"}
            </NativeSelectOption>
            {dateGroups.map((group) => (
              <NativeSelectOption
                disabled={!group.selectable}
                key={group.date}
                value={group.date}
              >
                {group.selectable
                  ? formatShortDate(group.date)
                  : `${formatShortDate(group.date)} (${group.unavailableReason})`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {errors.date ? (
            <FieldError id={`${formId}-date-error`}>{errors.date}</FieldError>
          ) : null}
        </Field>
      ) : null}

      {!isDeepLink && activeGroup && activeGroup.options.length > 1 ? (
        <Field data-invalid={Boolean(errors.option) || undefined}>
          <FieldLabel htmlFor="correction-option">
            {activeGroup.mode === "session" ? "Jam masuk dan outlet" : "Outlet"}
          </FieldLabel>
          <NativeSelect
            aria-describedby={
              errors.option ? `${formId}-option-error` : undefined
            }
            aria-invalid={Boolean(errors.option) || undefined}
            className="w-full [&_select]:text-base md:[&_select]:text-sm"
            disabled={disabled}
            id="correction-option"
            onChange={(event) => {
              setSelectedOptionKey(event.target.value)
              clearFieldError("option")
              onDirty()
            }}
            ref={optionRef}
            value={selectedOptionKey}
          >
            <NativeSelectOption value="">
              {activeGroup.mode === "session"
                ? "Pilih jam absen"
                : "Pilih outlet"}
            </NativeSelectOption>
            {activeGroup.options.map((opt) => {
              const key = optionKey(opt)
              const session =
                opt.session_id !== undefined
                  ? sessionsById.get(opt.session_id)
                  : undefined
              const checkInText = session
                ? formatTimeInZone(
                    session.original.check_in_at,
                    opt.deadline.historical_timezone
                  )
                : ""
              const baseLabel =
                activeGroup.mode === "session"
                  ? `${checkInText} · ${opt.outlet.name}`
                  : opt.outlet.name
              const reasonText = opt.can_start
                ? ""
                : ` (${correctionAvailabilityLabel(opt, correctionOptions?.evaluated_at)})`
              return (
                <NativeSelectOption
                  disabled={!opt.can_start}
                  key={key}
                  value={key}
                >
                  {baseLabel}
                  {reasonText}
                </NativeSelectOption>
              )
            })}
          </NativeSelect>
          {errors.option ? (
            <FieldError id={`${formId}-option-error`}>
              {errors.option}
            </FieldError>
          ) : null}
        </Field>
      ) : null}

      {selectedOption ? (
        <div className="flex flex-col gap-1 border-y border-border py-3">
          {isDeepLink ? (
            <p className="text-label">
              {formatShortDate(selectedOption.work_date)}
            </p>
          ) : null}
          <p className="text-body">
            {matchedSession
              ? `Tercatat masuk ${
                  matchedSession.original.check_in_at
                    ? formatTimeInZone(
                        matchedSession.original.check_in_at,
                        outletTimezone
                      )
                    : "belum tercatat"
                }, keluar ${
                  matchedSession.original.check_out_at
                    ? formatTimeInZone(
                        matchedSession.original.check_out_at,
                        outletTimezone
                      )
                    : "belum tercatat"
                }. ${selectedOption.outlet.name}`
              : `Belum ada absen tercatat. ${selectedOption.outlet.name}`}
          </p>
          <p className="text-caption text-muted-foreground tabular-nums">
            Batas pengajuan{" "}
            {formatAttendanceTime(
              selectedOption.deadline.exclusive_at,
              outletTimezone
            )}
          </p>
        </div>
      ) : null}

      {showCheckIn || showCheckOut ? (
        <FieldGroup className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {showCheckIn ? (
            <Field data-invalid={Boolean(errors.checkIn) || undefined}>
              <FieldLabel htmlFor="correct-checkin">Jam masuk</FieldLabel>
              <Input
                aria-describedby={
                  [
                    showTimezoneHint ? "correction-timezone-hint" : null,
                    errors.checkIn ? `${formId}-checkin-error` : null,
                  ]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                aria-invalid={Boolean(errors.checkIn) || undefined}
                className="min-h-11 text-base md:text-sm"
                disabled={disabled}
                id="correct-checkin"
                onChange={(event) => {
                  setEffectiveCheckIn(event.target.value)
                  clearFieldError("checkIn")
                  onDirty()
                }}
                ref={checkInRef}
                required={
                  isReconstruction ||
                  correctionKind === "check_in" ||
                  (correctionKind === "session" && !effectiveCheckOut)
                }
                type="datetime-local"
                value={effectiveCheckIn}
              />
              {errors.checkIn ? (
                <FieldError id={`${formId}-checkin-error`}>
                  {errors.checkIn}
                </FieldError>
              ) : null}
            </Field>
          ) : null}

          {showCheckOut ? (
            <Field data-invalid={Boolean(errors.checkOut) || undefined}>
              <FieldLabel htmlFor="correct-checkout">Jam keluar</FieldLabel>
              <Input
                aria-describedby={
                  [
                    showTimezoneHint ? "correction-timezone-hint" : null,
                    errors.checkOut ? `${formId}-checkout-error` : null,
                  ]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                aria-invalid={Boolean(errors.checkOut) || undefined}
                className="min-h-11 text-base md:text-sm"
                disabled={disabled}
                id="correct-checkout"
                onChange={(event) => {
                  setEffectiveCheckOut(event.target.value)
                  clearFieldError("checkOut")
                  onDirty()
                }}
                ref={checkOutRef}
                required={
                  isReconstruction || correctionKind === "missing_checkout"
                }
                type="datetime-local"
                value={effectiveCheckOut}
              />
              {errors.checkOut ? (
                <FieldError id={`${formId}-checkout-error`}>
                  {errors.checkOut}
                </FieldError>
              ) : null}
            </Field>
          ) : null}
        </FieldGroup>
      ) : null}

      {showTimezoneHint ? (
        <FieldDescription id="correction-timezone-hint">
          Isi jam sesuai waktu di HP Anda. Batas pengajuan mengikuti zona waktu
          Outlet ({outletTimezone}).
        </FieldDescription>
      ) : null}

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
