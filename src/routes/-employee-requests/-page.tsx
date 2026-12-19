import { useBlocker, useCanGoBack, useRouter } from "@tanstack/react-router"
import { ChevronLeft } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  revalidateEmployeeSession,
  useEmployeeSession,
} from "@/components/employee/employee-session-store"
import { EmployeeChromePublisher } from "@/components/employee/employee-shell-bridge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { ApiError, apiRequest } from "@/lib/api"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import { isError, resetSwrCache, useSwr } from "@/lib/backoffice/swr-cache"
import { notifications } from "@/lib/notifications"
import {
  canSubmitPersonalRequests,
  requestEligibilityCopy,
} from "@/lib/personal-eligibility"
import {
  attendanceRequestsKey,
  fetchAttendanceRequests,
  fetchShiftChanges,
  groupRequests,
  invalidateEffectiveAndWeeks,
  type RequestsSearch,
  requestsSessionScope,
  shiftChangesKey,
  type UnifiedRequestItem,
} from "./-data"
import { RequestDetailOverlay } from "./-detail"
import { CorrectionRequestForm } from "./-form-correction"
import { LeaveRequestForm } from "./-form-leave"
import { OvertimeRequestForm } from "./-form-overtime"
import { SwapRequestForm } from "./-form-swap"
import {
  type BuatStep,
  formatShiftRange,
  formatShortDate,
  pageTitleForStep,
  REQUEST_FORM_STEPS,
  type RequestRecord,
  requestErrorMessage,
  type ShiftChangeRecord,
  type ShiftChangeStatus,
} from "./-labels"
import { RequestsList, UncertainSubmissionNotice } from "./-list"
import { useIdempotentSubmit } from "./-submit"

export type RequestsNavigate = (options: {
  to: "/requests"
  search: RequestsSearch
  replace?: boolean
}) => Promise<void> | void

function unexpectedStatusMessage(status: ShiftChangeStatus): string {
  switch (status) {
    case "expired":
      return "Permintaan sudah kedaluwarsa."
    case "accepted":
      return "Permintaan sudah diterima."
    case "rejected":
      return "Permintaan sudah ditolak."
    case "cancelled":
      return "Permintaan sudah dibatalkan."
    case "pending":
      return "Permintaan masih menunggu jawaban."
  }
}

export function RequestsPageView({
  search,
  navigate,
}: {
  search: RequestsSearch
  navigate: RequestsNavigate
}) {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const sessionSnapshot = useEmployeeSession()
  const readySession =
    sessionSnapshot.state.status === "ready"
      ? sessionSnapshot.state.session
      : null
  const sessionScope = readySession ? requestsSessionScope(readySession) : null
  const isOwner = Boolean(
    readySession?.active_membership?.roles.includes("owner")
  )

  const lastScopeRef = useRef<string | null>(null)
  useEffect(() => {
    if (
      lastScopeRef.current &&
      sessionScope &&
      lastScopeRef.current !== sessionScope
    ) {
      resetSwrCache()
    }
    if (sessionScope) lastScopeRef.current = sessionScope
  }, [sessionScope])

  useEffect(() => {
    void revalidateEmployeeSession().then((snapshot) => {
      if (
        snapshot.state.status === "ready" &&
        !snapshot.state.session.active_membership
      ) {
        window.location.assign("/select-tenant")
      }
    })
  }, [])

  const attendanceSwr = useSwr(
    sessionScope ? attendanceRequestsKey(sessionScope) : null,
    fetchAttendanceRequests,
    { staleTime: 0 }
  )
  const changesSwr = useSwr(
    sessionScope ? shiftChangesKey(sessionScope) : null,
    fetchShiftChanges,
    { staleTime: 0 }
  )

  const employeeId = changesSwr.data?.employee_id ?? null

  const serverOffsetMs = useMemo(() => {
    const raw = changesSwr.data?.server_now
    if (!raw) return 0
    const parsed = Date.parse(raw)
    return Number.isFinite(parsed) ? parsed - Date.now() : 0
  }, [changesSwr.data?.server_now])

  const [clockMs, setClockMs] = useState(Date.now)
  useEffect(() => {
    const rows = changesSwr.data?.requests ?? []
    const nextExpiry = rows
      .filter((row) => row.status === "pending" && row.expires_at)
      .map((row) => Date.parse(row.expires_at ?? ""))
      .filter((at) => Number.isFinite(at) && at > clockMs + serverOffsetMs)
      .sort((a, b) => a - b)[0]
    if (nextExpiry === undefined) return
    const delay = Math.min(
      Math.max(nextExpiry - Date.now() - serverOffsetMs + 25, 0),
      2_147_483_647
    )
    const timer = window.setTimeout(() => setClockMs(Date.now()), delay)
    return () => window.clearTimeout(timer)
  }, [changesSwr.data?.requests, clockMs, serverOffsetMs])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") setClockMs(Date.now())
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => document.removeEventListener("visibilitychange", onVisibility)
  }, [])

  const { needsAnswer, pending, completed } = useMemo(
    () =>
      groupRequests(
        attendanceSwr.data?.requests ?? [],
        changesSwr.data?.requests ?? [],
        employeeId,
        clockMs,
        serverOffsetMs
      ),
    [
      attendanceSwr.data?.requests,
      changesSwr.data?.requests,
      employeeId,
      clockMs,
      serverOffsetMs,
    ]
  )

  const allItems = useMemo(
    () => [...needsAnswer, ...pending, ...completed],
    [needsAnswer, pending, completed]
  )

  const [deepLinkRejectedMessage, setDeepLinkRejectedMessage] = useState("")
  const [selectedItemKey, setSelectedItemKey] = useState<string | null>(null)
  const [evidenceRequestId, setEvidenceRequestId] = useState<number | null>(
    null
  )
  const [wide, setWide] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [error, setError] = useState("")
  const [detailError, setDetailError] = useState("")
  const [confirmCancelItem, setConfirmCancelItem] =
    useState<UnifiedRequestItem | null>(null)
  const [confirmAcceptSwap, setConfirmAcceptSwap] =
    useState<ShiftChangeRecord | null>(null)

  const actionInFlightRef = useRef(false)
  const openedLinkedRequest = useRef(false)
  const requestOpener = useRef<HTMLButtonElement | null>(null)
  const detailOpener = useRef<HTMLButtonElement | null>(null)
  const composerTitleRef = useRef<HTMLHeadingElement | null>(null)

  const submitter = useIdempotentSubmit()
  const isBusy = submitter.busy || actionBusy

  const isCorrectionLink =
    Boolean(search.correction) && !deepLinkRejectedMessage
  const validBuat =
    search.buat &&
    (REQUEST_FORM_STEPS as readonly string[]).includes(search.buat)
      ? search.buat
      : undefined
  const activeStep: BuatStep | undefined = isCorrectionLink
    ? "koreksi"
    : validBuat

  const dirtyRef = useRef(false)
  const busyRef = useRef(false)
  const allowNavigateRef = useRef(false)
  busyRef.current = isBusy

  const prevStepRef = useRef<BuatStep | undefined>(activeStep)
  if (prevStepRef.current !== activeStep) {
    prevStepRef.current = activeStep
    dirtyRef.current = false
  }

  const shouldBlockNavigation = useCallback(
    () => !allowNavigateRef.current && (dirtyRef.current || busyRef.current),
    []
  )

  const blocker = useBlocker({
    shouldBlockFn: shouldBlockNavigation,
    enableBeforeUnload: shouldBlockNavigation,
    withResolver: true,
  })

  // While a request is in flight, stay silently without offering "Buang".
  useEffect(() => {
    if (blocker.status === "blocked" && isBusy) {
      blocker.reset?.()
    }
  }, [blocker, isBusy])

  const markDirty = useCallback(() => {
    dirtyRef.current = true
  }, [])

  useEffect(() => {
    if (!search.correction) {
      setDeepLinkRejectedMessage("")
    }
  }, [search.correction])

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return
    const media = window.matchMedia("(min-width: 768px)")
    const update = () => setWide(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])

  useEffect(() => {
    if (!activeStep) return
    window.requestAnimationFrame(() => composerTitleRef.current?.focus())
  }, [activeStep])

  useEffect(() => {
    if (selectedItemKey !== null || !detailOpener.current) return
    window.requestAnimationFrame(() => detailOpener.current?.focus())
  }, [selectedItemKey])

  useEffect(() => {
    if (activeStep !== undefined || !requestOpener.current) return
    window.requestAnimationFrame(() => requestOpener.current?.focus())
  }, [activeStep])

  useEffect(() => {
    if (!attendanceSwr.data || openedLinkedRequest.current) return
    openedLinkedRequest.current = true
    const match = /^#request-([1-9]\d*)$/.exec(window.location.hash)
    if (!match) return
    const targetRequest = attendanceSwr.data.requests.find(
      (item) => String(item.id) === match[1]
    )
    if (!targetRequest) return
    window.requestAnimationFrame(() => {
      const button = document.querySelector<HTMLButtonElement>(
        `[data-request-row-id="${targetRequest.id}"]`
      )
      if (button) {
        detailOpener.current = button
        button.focus()
        button.scrollIntoView?.({ block: "start" })
      }
      setDetailError("")
      setSelectedItemKey(`req:${targetRequest.id}`)
    })
  }, [attendanceSwr.data])

  const reloadBothLists = useCallback(async () => {
    // Keep current list/detail visible while force-refreshing both sources so an
    // open detail drawer never unmounts mid-reload and drops its inline error.
    if (sessionScope) invalidateEffectiveAndWeeks(sessionScope)
    await Promise.all([attendanceSwr.refresh(), changesSwr.refresh()])
  }, [attendanceSwr, changesSwr, sessionScope])

  const requestAccess = attendanceSwr.data?.request_access
  const attendanceAccessBlocked =
    requestAccess !== undefined && !canSubmitPersonalRequests(requestAccess)
  const requestAccessCopy =
    attendanceAccessBlocked && requestAccess.status !== "available"
      ? requestEligibilityCopy(requestAccess.status)
      : null

  const attendanceErr = isError(attendanceSwr.error)
  const changesErr = isError(changesSwr.error)
  const hasAttendanceData = Boolean(attendanceSwr.data)
  const hasChangesData = Boolean(changesSwr.data)
  const hasAnyData = hasAttendanceData || hasChangesData
  const bothLoaded =
    !attendanceSwr.isLoading &&
    !changesSwr.isLoading &&
    hasAttendanceData &&
    hasChangesData &&
    !attendanceErr &&
    !changesErr

  const listLoading =
    sessionSnapshot.state.status === "loading" ||
    (!hasAnyData && (attendanceSwr.isLoading || changesSwr.isLoading))
  const fullError =
    !listLoading &&
    !hasAnyData &&
    (attendanceErr || changesErr || sessionSnapshot.state.status === "error")

  const partialError = useMemo(() => {
    if (!hasAnyData) return null
    if (attendanceErr && changesErr) {
      return "Permintaan belum diperbarui."
    }
    if (attendanceErr) {
      return hasAttendanceData
        ? "Sebagian permintaan belum diperbarui."
        : "Riwayat izin, lembur, dan koreksi belum dapat dimuat."
    }
    if (changesErr) {
      return hasChangesData
        ? "Daftar tukar shift belum diperbarui."
        : "Daftar tukar shift belum dapat dimuat."
    }
    return null
  }, [attendanceErr, changesErr, hasAnyData, hasAttendanceData, hasChangesData])

  const selectedItem =
    allItems.find((item) => item.key === selectedItemKey) ?? null

  useEffect(() => {
    if (selectedItemKey && !selectedItem && detailError) {
      setError(detailError)
      setDetailError("")
      setSelectedItemKey(null)
    }
  }, [detailError, selectedItem, selectedItemKey])

  const handleDeepLinkInvalid = useCallback((message: string) => {
    setDeepLinkRejectedMessage(message)
    setError(message)
  }, [])

  function openChooser(trigger: HTMLButtonElement) {
    if (submitter.uncertain) return
    requestOpener.current = trigger
    setError("")
    void navigate({ to: "/requests", search: { buat: "pilih" } })
  }

  function handleBackFromForm() {
    if (isBusy) return
    if (canGoBack && !search.correction) {
      router.history.back()
      return
    }
    void navigate({
      to: "/requests",
      search:
        activeStep === "pilih" || search.correction ? {} : { buat: "pilih" },
      replace: true,
    })
  }

  async function handleFormSubmit(
    endpoint: string,
    body: Record<string, unknown>,
    onValidationErrors: (errors: Record<string, string[]> | undefined) => void
  ) {
    if (!readySession || isBusy) return
    const isSwap = endpoint === "/management/scheduling/me/changes"
    if (!isSwap && attendanceAccessBlocked) return

    setError("")
    const isCorrection =
      endpoint === "/attendance/me/requests" &&
      body.type === "attendance_correction"

    await submitter.submit<{ request?: RequestRecord }>(endpoint, body, {
      onSuccess: async (result, attempt) => {
        dirtyRef.current = false
        allowNavigateRef.current = true
        const tenantId = readySession.active_membership?.tenant.id
        const toastId = `request:${tenantId}:${readySession.user.id}:${attempt.key}:submitted`
        try {
          await navigate({
            to: "/requests",
            search: {},
            replace: true,
          })
        } finally {
          allowNavigateRef.current = false
        }
        if (isSwap) {
          notifications.success(
            "Permintaan dikirim. Jadwal belum berubah sampai rekan menyetujui.",
            { id: toastId }
          )
        } else if (isCorrection && result?.request) {
          setDetailError("")
          setSelectedItemKey(`req:${result.request.id}`)
          setEvidenceRequestId(result.request.id)
          notifications.success(
            "Permintaan koreksi terkirim. Lampiran opsional dapat ditambahkan di detail permintaan.",
            { id: toastId }
          )
        } else if (isCorrection) {
          notifications.success(
            "Pengajuan koreksi terkirim dan menunggu keputusan pengelola.",
            { id: toastId }
          )
        } else {
          notifications.success(
            "Permintaan terkirim dan menunggu keputusan pengelola.",
            { id: toastId }
          )
        }
        await reloadBothLists()
      },
      onConflict: async (message) => {
        dirtyRef.current = false
        setError(message || "Status permintaan berubah. Daftar dimuat ulang.")
        await reloadBothLists()
      },
      onValidationError: (fieldErrors, apiError) => {
        onValidationErrors(fieldErrors)
        if (!fieldErrors || Object.keys(fieldErrors).length === 0) {
          setError(requestErrorMessage(apiError))
        }
      },
      onError: (caught, attempt) => {
        const message =
          caught instanceof ApiError
            ? requestErrorMessage(caught)
            : "Permintaan belum dapat dikirim."
        setError(message)
        if (isCorrection) {
          const tenantId = readySession.active_membership?.tenant.id
          notifications.error(message, {
            id: `correction:${tenantId}:${readySession.user.id}:${attempt.key}:rejected`,
          })
        }
      },
    })
  }

  function surfaceActionError(message: string) {
    if (selectedItemKey !== null) setDetailError(message)
    else setError(message)
  }

  async function executeCancel(item: UnifiedRequestItem) {
    if (actionInFlightRef.current) return
    actionInFlightRef.current = true
    setActionBusy(true)
    setError("")
    setDetailError("")
    try {
      if (item.kind === "attendance") {
        const key = window.crypto.randomUUID()
        await apiRequest(`/attendance/me/requests/${item.id}/cancel`, {
          method: "POST",
          headers: { "Idempotency-Key": key },
        })
        setConfirmCancelItem(null)
        setSelectedItemKey(null)
        notifications.success(
          "Permintaan dibatalkan dan riwayatnya tetap tersimpan.",
          {
            id: `cancel:${readySession?.active_membership?.tenant.id}:${item.id}`,
          }
        )
        await reloadBothLists()
      } else {
        const result = await apiRequest<ShiftChangeRecord>(
          `/management/scheduling/me/changes/${item.id}/respond`,
          {
            method: "POST",
            body: { action: "cancel" },
          }
        )
        setConfirmCancelItem(null)
        if (result.status === "cancelled") {
          setSelectedItemKey(null)
          notifications.success("Permintaan dibatalkan.", {
            id: `swap-cancel:${readySession?.active_membership?.tenant.id}:${item.id}`,
          })
        } else {
          surfaceActionError(unexpectedStatusMessage(result.status))
        }
        await reloadBothLists()
      }
    } catch (caught) {
      const recoveryPath = getAuthRecoveryPath(caught)
      if (recoveryPath) {
        window.location.assign(recoveryPath)
        return
      }
      setConfirmCancelItem(null)
      const outcomeUncertain =
        !(caught instanceof ApiError) || caught.status >= 500
      if (outcomeUncertain) {
        surfaceActionError(
          "Hasil pembatalan belum dapat dipastikan. Periksa status terbaru pada daftar."
        )
        await reloadBothLists()
      } else if (caught instanceof ApiError && caught.status === 409) {
        surfaceActionError(requestErrorMessage(caught))
        await reloadBothLists()
      } else {
        surfaceActionError(
          caught instanceof ApiError
            ? requestErrorMessage(caught)
            : "Permintaan belum dapat dibatalkan."
        )
      }
    } finally {
      actionInFlightRef.current = false
      setActionBusy(false)
    }
  }

  async function respondToSwap(
    change: ShiftChangeRecord,
    action: "accept" | "reject"
  ) {
    if (actionInFlightRef.current) return
    actionInFlightRef.current = true
    setActionBusy(true)
    setError("")
    setDetailError("")
    const expectedStatus: ShiftChangeStatus =
      action === "accept" ? "accepted" : "rejected"
    try {
      const result = await apiRequest<ShiftChangeRecord>(
        `/management/scheduling/me/changes/${change.id}/respond`,
        {
          method: "POST",
          body: { action },
        }
      )
      setConfirmAcceptSwap(null)
      if (result.status === expectedStatus) {
        setSelectedItemKey(null)
        notifications.success(
          action === "accept"
            ? "Tukar shift diterima."
            : "Permintaan tukar shift ditolak.",
          {
            id: `swap-${action}:${readySession?.active_membership?.tenant.id}:${change.id}`,
          }
        )
      } else {
        surfaceActionError(unexpectedStatusMessage(result.status))
      }
      await reloadBothLists()
    } catch (caught) {
      const recoveryPath = getAuthRecoveryPath(caught)
      if (recoveryPath) {
        window.location.assign(recoveryPath)
        return
      }
      setConfirmAcceptSwap(null)
      const outcomeUncertain =
        !(caught instanceof ApiError) || caught.status >= 500
      if (outcomeUncertain) {
        surfaceActionError(
          "Hasil tindakan belum dapat dipastikan. Periksa status terbaru pada daftar."
        )
        await reloadBothLists()
      } else if (caught instanceof ApiError && caught.status === 409) {
        surfaceActionError(requestErrorMessage(caught))
        await reloadBothLists()
      } else {
        surfaceActionError(
          caught instanceof ApiError
            ? requestErrorMessage(caught)
            : "Jawaban belum dapat dikirim."
        )
      }
    } finally {
      actionInFlightRef.current = false
      setActionBusy(false)
    }
  }

  const draftDialogOpen = blocker.status === "blocked" && !isBusy

  return (
    <>
      <EmployeeChromePublisher />

      {!activeStep ? (
        <RequestsList
          bothLoaded={bothLoaded}
          busy={isBusy}
          canShowCreate={!attendanceAccessBlocked}
          completed={completed}
          error={error}
          fullError={fullError}
          hasAnyData={hasAnyData}
          isOwner={isOwner}
          loading={listLoading}
          needsAnswer={needsAnswer}
          onOpenDetail={(item, trigger) => {
            detailOpener.current = trigger
            setDetailError("")
            setSelectedItemKey(item.key)
          }}
          onOpenNew={openChooser}
          onRejectSwap={(change) => void respondToSwap(change, "reject")}
          onRequestAcceptSwap={(change) => setConfirmAcceptSwap(change)}
          onRetryLoad={() => void reloadBothLists()}
          onRetryUncertain={() => void submitter.retryUncertain()}
          partialError={partialError}
          pending={pending}
          requestAccessCopy={requestAccessCopy}
          uncertainSubmission={submitter.uncertain}
        />
      ) : (
        <div
          className="mx-auto flex min-h-0 w-full max-w-2xl flex-col gap-6"
          data-request-composer="true"
        >
          <header className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border pb-3">
            <Button
              aria-label="Kembali"
              className="size-11"
              onClick={handleBackFromForm}
              size="icon"
              type="button"
              variant="ghost"
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <h1
              className="min-w-0 truncate text-center text-subtitle"
              ref={composerTitleRef}
              tabIndex={-1}
            >
              {pageTitleForStep(activeStep, isCorrectionLink)}
            </h1>
            <span aria-hidden="true" className="size-11" />
          </header>

          {error ? (
            <Alert role="alert" variant="destructive">
              <AlertTitle>Permintaan belum berhasil</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {submitter.uncertain ? (
            <UncertainSubmissionNotice
              busy={isBusy}
              onRetry={() => void submitter.retryUncertain()}
            />
          ) : null}

          {activeStep === "pilih" ? (
            <>
              {requestAccessCopy ? (
                <Alert>
                  <AlertTitle>{requestAccessCopy.title}</AlertTitle>
                  <AlertDescription>
                    {requestAccessCopy.description}
                  </AlertDescription>
                </Alert>
              ) : null}
              <nav
                aria-label="Pilih jenis permintaan"
                className="flex flex-col gap-2"
              >
                <Button
                  className="min-h-12 w-full justify-start"
                  disabled={attendanceAccessBlocked || submitter.uncertain}
                  onClick={() => {
                    setError("")
                    void navigate({ to: "/requests", search: { buat: "izin" } })
                  }}
                  type="button"
                  variant="outline"
                >
                  Izin, sakit, atau cuti
                </Button>
                <Button
                  className="min-h-12 w-full justify-start"
                  disabled={attendanceAccessBlocked || submitter.uncertain}
                  onClick={() => {
                    setError("")
                    void navigate({
                      to: "/requests",
                      search: { buat: "lembur" },
                    })
                  }}
                  type="button"
                  variant="outline"
                >
                  Lembur
                </Button>
                <Button
                  className="min-h-12 w-full justify-start"
                  disabled={attendanceAccessBlocked || submitter.uncertain}
                  onClick={() => {
                    setError("")
                    void navigate({
                      to: "/requests",
                      search: { buat: "koreksi" },
                    })
                  }}
                  type="button"
                  variant="outline"
                >
                  Koreksi absen
                </Button>
                {!changesSwr.data?.unavailable ? (
                  <Button
                    className="min-h-12 w-full justify-start"
                    disabled={submitter.uncertain}
                    onClick={() => {
                      setError("")
                      void navigate({
                        to: "/requests",
                        search: { buat: "tukar" },
                      })
                    }}
                    type="button"
                    variant="outline"
                  >
                    Tukar shift
                  </Button>
                ) : null}
              </nav>
            </>
          ) : null}

          {activeStep === "izin" ? (
            attendanceAccessBlocked && requestAccessCopy ? (
              <Alert>
                <AlertTitle>{requestAccessCopy.title}</AlertTitle>
                <AlertDescription>
                  {requestAccessCopy.description}
                </AlertDescription>
              </Alert>
            ) : (
              <LeaveRequestForm
                busy={isBusy}
                onDirty={markDirty}
                onSubmitPayload={(body, onValidationErrors) =>
                  handleFormSubmit(
                    "/attendance/me/requests",
                    body,
                    onValidationErrors
                  )
                }
                uncertainSubmission={submitter.uncertain}
              />
            )
          ) : null}

          {activeStep === "lembur" ? (
            attendanceAccessBlocked && requestAccessCopy ? (
              <Alert>
                <AlertTitle>{requestAccessCopy.title}</AlertTitle>
                <AlertDescription>
                  {requestAccessCopy.description}
                </AlertDescription>
              </Alert>
            ) : (
              <OvertimeRequestForm
                busy={isBusy}
                onDirty={markDirty}
                onSubmitPayload={(body, onValidationErrors) =>
                  handleFormSubmit(
                    "/attendance/me/requests",
                    body,
                    onValidationErrors
                  )
                }
                uncertainSubmission={submitter.uncertain}
              />
            )
          ) : null}

          {activeStep === "koreksi" && sessionScope ? (
            attendanceAccessBlocked && requestAccessCopy ? (
              <Alert>
                <AlertTitle>{requestAccessCopy.title}</AlertTitle>
                <AlertDescription>
                  {requestAccessCopy.description}
                </AlertDescription>
              </Alert>
            ) : (
              <CorrectionRequestForm
                accessBlocked={attendanceAccessBlocked}
                busy={isBusy}
                canSubmit={!attendanceAccessBlocked}
                onDeepLinkInvalid={handleDeepLinkInvalid}
                onDirty={markDirty}
                onSubmitPayload={(body, onValidationErrors) =>
                  handleFormSubmit(
                    "/attendance/me/requests",
                    body,
                    onValidationErrors
                  )
                }
                search={search}
                sessionScope={sessionScope}
                tenantId={readySession?.active_membership?.tenant.id}
                uncertainSubmission={submitter.uncertain}
              />
            )
          ) : null}

          {activeStep === "tukar" && sessionScope ? (
            <SwapRequestForm
              busy={isBusy}
              onDirty={markDirty}
              onSubmitPayload={(body, onValidationErrors) =>
                handleFormSubmit(
                  "/management/scheduling/me/changes",
                  body,
                  onValidationErrors
                )
              }
              serverOffsetMs={serverOffsetMs}
              sessionScope={sessionScope}
              uncertainSubmission={submitter.uncertain}
              weekParam={search.week}
            />
          ) : null}
        </div>
      )}

      {selectedItem ? (
        <RequestDetailOverlay
          busy={isBusy}
          employeeId={employeeId}
          error={detailError}
          evidenceOpen={
            selectedItem.kind === "attendance" &&
            evidenceRequestId === selectedItem.id
          }
          item={selectedItem}
          onClose={() => {
            setDetailError("")
            setSelectedItemKey(null)
          }}
          onRejectSwap={(change) => void respondToSwap(change, "reject")}
          onRequestAcceptSwap={(change) => setConfirmAcceptSwap(change)}
          onRequestCancel={(item) => setConfirmCancelItem(item)}
          onToggleEvidence={() => {
            if (selectedItem.kind !== "attendance") return
            setEvidenceRequestId((current) =>
              current === selectedItem.id ? null : selectedItem.id
            )
          }}
          wide={wide}
        />
      ) : null}

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) {
            blocker.reset?.()
          }
        }}
        open={draftDialogOpen}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Buang isian?</AlertDialogTitle>
            <AlertDialogDescription>
              Isian yang sudah ditulis akan hilang jika Anda keluar sekarang.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">
              Lanjut mengisi
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              onClick={() => {
                dirtyRef.current = false
                blocker.proceed?.()
              }}
              variant="destructive"
            >
              Buang
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !actionBusy) setConfirmCancelItem(null)
        }}
        open={Boolean(confirmCancelItem)}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Batalkan permintaan?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmCancelItem?.kind === "attendance" &&
              confirmCancelItem.request.type === "attendance_correction"
                ? "Batalkan pengajuan koreksi ini? Catatan absen asli tetap tersimpan."
                : "Permintaan yang dibatalkan tidak dapat dikembalikan."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={actionBusy}>
              Kembali
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={actionBusy}
              onClick={() => {
                if (confirmCancelItem) void executeCancel(confirmCancelItem)
              }}
              variant="destructive"
            >
              Batalkan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !actionBusy) setConfirmAcceptSwap(null)
        }}
        open={Boolean(confirmAcceptSwap)}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAcceptSwap?.kind === "swap"
                ? "Terima tukar shift?"
                : "Terima permintaan pengganti?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAcceptSwap
                ? confirmAcceptSwap.kind === "swap"
                  ? `Anda melepas shift Anda pada ${formatShortDate(confirmAcceptSwap.target_date)} (${formatShiftRange(confirmAcceptSwap.target_shift, confirmAcceptSwap.target_date)}) dan menerima shift ${confirmAcceptSwap.requester_name ?? "rekan"} pada ${formatShortDate(confirmAcceptSwap.source_date)} (${formatShiftRange(confirmAcceptSwap.source_shift, confirmAcceptSwap.source_date)}).`
                  : `Anda menerima shift ${confirmAcceptSwap.requester_name ?? "rekan"} pada ${formatShortDate(confirmAcceptSwap.source_date)} (${formatShiftRange(confirmAcceptSwap.source_shift, confirmAcceptSwap.source_date)}).`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={actionBusy}>
              Kembali
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={actionBusy}
              onClick={() => {
                if (confirmAcceptSwap) {
                  void respondToSwap(confirmAcceptSwap, "accept")
                }
              }}
            >
              Terima
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
