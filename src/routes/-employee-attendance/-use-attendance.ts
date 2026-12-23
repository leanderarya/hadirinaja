import { useCallback, useEffect, useRef, useState } from "react"
import { ApiError } from "@/lib/api"
import {
  type AttendancePhotoIdentity,
  attendanceIdentityChangeEventName,
  attendanceIdentityChangeSignalKey,
  removePendingAttendanceMetadata,
  removePendingAttendancePhoto,
} from "@/lib/attendance-photo-recovery"
import type { CrossOutletReason } from "@/lib/attendance-presentation"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import { invalidate } from "@/lib/backoffice/swr-cache"
import { notifications } from "@/lib/notifications"
import { useAppUpdateHold } from "@/lib/pwa/update-store"
import { deriveAttendanceView } from "./-derive"
import {
  runChangeCheckoutDestination,
  runChangeCrossOutletDestination,
} from "./-destinations"
import {
  ATTENDANCE_HOME_KEY,
  loadAttendanceHome,
  loadDefaultAttendanceHome,
  PENDING_DISCARD_NOTICE,
} from "./-home-data"
import { personalLocationAssessment } from "./-location"
import {
  runBootstrap,
  runRecoverStatus,
  runSubmitOperation,
} from "./-operations"
import type {
  AttendanceDraft,
  AttendanceOperation,
  AttendanceOperationState,
  AttendanceReady,
  AttendanceReceipt,
  AttendanceRequestSummary,
  AttendanceState,
  AttendanceVerificationStage,
  CheckoutDestination,
  CheckoutSelection,
  PendingOperation,
  PersonalLocationPolicy,
} from "./-types"
import { useCamera } from "./-use-camera"
import { useLocation } from "./-use-location"

export function useAttendance() {
  const [attendance, setAttendance] = useState<AttendanceState | null>(null)
  const [requestSummary, setRequestSummary] = useState<
    AttendanceRequestSummary[] | null
  >(null)
  const [photoIdentity, setPhotoIdentity] =
    useState<AttendancePhotoIdentity | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [accountName, setAccountName] = useState("Karyawan")
  const [presentationNow, setPresentationNow] = useState(() => new Date())
  const [selectableOutlets, setSelectableOutlets] = useState<
    AttendanceReady["outlets"]
  >([])
  const [crossOutletTargets, setCrossOutletTargets] = useState<
    NonNullable<AttendanceReady["cross_outlet_targets"]>
  >([])
  const [checkoutDestinations, setCheckoutDestinations] = useState<
    CheckoutDestination[]
  >([])
  const [selectedOutletId, setSelectedOutletId] = useState("")
  const [selectedCrossOutletId, setSelectedCrossOutletId] = useState("")
  const [crossOutletTarget, setCrossOutletTarget] =
    useState<CheckoutDestination | null>(null)
  const [crossOutletReason, setCrossOutletReason] =
    useState<CrossOutletReason | null>(null)
  const [crossOutletNote, setCrossOutletNote] = useState("")
  const locationIdentity = `${photoIdentity?.userId}.${photoIdentity?.tenantId}.${photoIdentity?.employeeId}.${attendance?.employee ? (attendance.active_session?.id ?? "") : ""}.${selectedOutletId}.${selectedCrossOutletId}`
  // Effects 1-2: location abort on unmount & reset on identity/outlet change.
  const {
    currentLocation,
    setCurrentLocation,
    locating,
    locationAbortRef,
    locationContext,
    captureLocation: captureLocationForPolicy,
  } = useLocation({ locationIdentity })
  const [pending, setPending] = useState<PendingOperation | null>(null)
  const [preparationFailure, setPreparationFailure] = useState<string | null>(
    null
  )
  const [operationState, setOperationState] =
    useState<AttendanceOperationState>("idle")
  const [loading, setLoading] = useState(true)
  const [photoStorageReady, setPhotoStorageReady] = useState(false)
  const [busy, setBusy] = useState(false)
  useAppUpdateHold(busy)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [attendanceReceipt, setAttendanceReceipt] =
    useState<AttendanceReceipt | null>(null)
  const [stateFresh, setStateFresh] = useState(true)
  const [verificationStage, setVerificationStage] =
    useState<AttendanceVerificationStage>("location")
  const [locationError, setLocationError] = useState("")
  const [draft, setDraft] = useState<AttendanceDraft | null>(null)
  const verificationHeadingRef = useRef<HTMLHeadingElement>(null)
  const verificationTriggerRef = useRef<HTMLElement | null>(null)
  const submissionInFlight = useRef(false)
  const statusCheckInFlight = useRef(false)
  const attendanceRef = useRef<AttendanceState | null>(null)
  const identityChangeInProgress = useRef(false)
  const verificationAttempt = useRef(0)
  const intervalRef = useRef<number | null>(null)
  const cameraIdentityResetRef = useRef<(() => void) | null>(null)

  // Effect 3: header clock tick per minute (pauses updates while tab is hidden).
  useEffect(() => {
    const refresh = () => setPresentationNow(new Date())
    const timeout = window.setTimeout(
      () => {
        refresh()
        const interval = window.setInterval(() => {
          if (document.visibilityState === "visible") refresh()
        }, 60_000)
        intervalRef.current = interval
      },
      60_000 - (Date.now() % 60_000)
    )
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh()
    }
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      window.clearTimeout(timeout)
      if (intervalRef.current !== null)
        window.clearInterval(intervalRef.current)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [])

  const refresh = useCallback(
    async (
      outletId?: number,
      checkout = false,
      expectedCheckout?: CheckoutSelection
    ) => {
      const home =
        outletId === undefined && !checkout
          ? await loadDefaultAttendanceHome()
          : await loadAttendanceHome(outletId, checkout)
      const result = home.attendance
      if (identityChangeInProgress.current) return result
      setAttendance(result)
      setStateFresh(true)
      const sameCheckout =
        !expectedCheckout ||
        (result.employee !== null &&
          result.employee.id === expectedCheckout.employeeId &&
          result.active_session?.id === expectedCheckout.sessionId)
      setSelectedOutletId(sameCheckout ? home.selectedOutletId : "")
      setSelectableOutlets(home.selectableOutlets)
      setCrossOutletTargets(home.crossOutletTargets)
      if (checkout && outletId !== undefined && sameCheckout) {
        setCheckoutDestinations((current) => [
          ...current.filter((destination) => destination.id !== outletId),
          ...home.checkoutDestinations,
        ])
      } else {
        setCheckoutDestinations(sameCheckout ? home.checkoutDestinations : [])
      }
      return result
    },
    []
  )

  // Effect 4: initial session, cached home, requests, and pending recovery bootstrap.
  useEffect(() => {
    let cancelled = false
    void runBootstrap({
      isCancelled: () => cancelled,
      identityChangeInProgress,
      setAccountName,
      setIsOwner,
      setAttendance,
      setCheckoutDestinations,
      setSelectedOutletId,
      setSelectableOutlets,
      setCrossOutletTargets,
      setLoading,
      setRequestSummary,
      setPhotoIdentity,
      setError,
      setPending,
      setPhotoStorageReady,
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Effect 5: abort active verification when identity changes in this tab or another tab.
  // Kept before useCamera so Effect 1-13 order matches the original file; camera cleanup
  // runs through cameraIdentityResetRef populated synchronously after useCamera().
  useEffect(() => {
    const onIdentityChanging = () => {
      identityChangeInProgress.current = true
      verificationAttempt.current += 1
      setAttendance(null)
      setRequestSummary(null)
      cameraIdentityResetRef.current?.()
      setLocationError("")
      setDraft(null)
      setPending((current) =>
        current
          ? {
              ...current,
              location: null,
              photo: undefined,
              photoUnavailable: true,
              needsRecovery: false,
            }
          : null
      )
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === attendanceIdentityChangeSignalKey()) {
        onIdentityChanging()
      }
    }
    const eventName = attendanceIdentityChangeEventName()
    window.addEventListener(eventName, onIdentityChanging)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener(eventName, onIdentityChanging)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  // Effects 6-7: camera stream lifecycle & preview object URL.
  const {
    cameraOpen,
    setCameraOpen,
    cameraMode,
    setCameraMode,
    setCameraAttempt,
    cameraError,
    setCameraError,
    cameraReady,
    setCameraReady,
    photoBlob,
    setPhotoBlob,
    photoUrl,
    videoRef,
    stopCamera,
    updateCameraReadiness,
    retakePhoto,
    capturePhoto,
  } = useCamera({ verificationStage })

  cameraIdentityResetRef.current = () => {
    stopCamera()
    setCameraOpen(false)
    setPhotoBlob(null)
  }

  // Effect 8: kept in controller because it coordinates both camera pause/resume and pending recovery.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        stopCamera()
        if (
          cameraOpen &&
          verificationStage === "photo" &&
          cameraMode === "capture"
        ) {
          setCameraReady(false)
          setCameraError(
            "Kamera dijeda saat halaman tidak aktif. Aktifkan kembali untuk melanjutkan."
          )
        }
        return
      }
      if (
        cameraOpen &&
        verificationStage === "photo" &&
        cameraMode === "capture"
      ) {
        setCameraAttempt((attempt) => attempt + 1)
      }
      if (pending) {
        setPending((current) => current && { ...current, needsRecovery: true })
        setOperationState("checking")
      }
    }

    document.addEventListener("visibilitychange", onVisibilityChange)
    window.addEventListener("pageshow", onVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("pageshow", onVisibilityChange)
    }
  }, [
    cameraMode,
    cameraOpen,
    pending,
    setCameraAttempt,
    setCameraError,
    setCameraReady,
    stopCamera,
    verificationStage,
  ])

  // Effect 9: scroll to #history once loading completes.
  useEffect(() => {
    if (loading || window.location.hash !== "#history") return
    const frame = window.requestAnimationFrame(() => {
      const history = document.getElementById("history")
      history?.focus()
      history?.scrollIntoView()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [loading])

  const refreshLatestState = useCallback(
    async (checkout?: CheckoutSelection, rejection = "") => {
      setStateFresh(false)
      setError(rejection)
      invalidate(ATTENDANCE_HOME_KEY)
      try {
        if (checkout?.outletId != null) {
          try {
            await refresh(checkout.outletId, true, checkout)
          } catch (caught) {
            setSelectedOutletId("")
            if (getAuthRecoveryPath(caught)) throw caught
            await refresh(undefined, true, checkout)
          }
        } else {
          await refresh(undefined, Boolean(checkout), checkout)
        }
      } catch (caught) {
        if (checkout) setSelectedOutletId("")
        const recovery = getAuthRecoveryPath(caught)
        if (recovery) window.location.assign(recovery)
        else {
          const message =
            "Status terbaru belum dapat dimuat. Muat ulang status sebelum mencatat lagi."
          setError(rejection ? `${rejection} ${message}` : message)
        }
      }
    },
    [refresh]
  )

  const clearPendingOperation = useCallback(
    async (operation: PendingOperation): Promise<boolean> => {
      try {
        await removePendingAttendancePhoto(operation.key)
        removePendingAttendanceMetadata(operation)
        return true
      } catch {
        setPending({
          ...operation,
          location: null,
          photo: undefined,
          photoUnavailable: true,
          needsRecovery: false,
        })
        setOperationState("cleanup_failed")
        setError(
          "Status absen sudah diketahui, tetapi foto sementara belum dapat dibersihkan. Absen baru ditunda sampai pembersihan selesai."
        )
        notifications.warning("Foto sementara belum berhasil dibersihkan", {
          id: `attendance:${operation.tenantId}:${operation.employeeId}:${operation.key}:cleanup`,
        })
        return false
      }
    },
    []
  )

  const discardPendingAttendance = useCallback(
    async (operation: PendingOperation) => {
      if (await clearPendingOperation(operation)) {
        setPending(null)
        setOperationState("idle")
        setError("")
        setNotice(PENDING_DISCARD_NOTICE)
        await refreshLatestState()
      }
    },
    [clearPendingOperation, refreshLatestState]
  )

  const leaveVerificationAfterSuccess = useCallback(() => {
    if (draft?.operation === "check_out") setSelectedOutletId("")
    setSelectedCrossOutletId("")
    setCrossOutletTarget(null)
    setCrossOutletReason(null)
    setCrossOutletNote("")
    stopCamera()
    setCameraOpen(false)
    setVerificationStage("location")
    setLocationError("")
    setCameraError("")
    setCameraReady(false)
    setPhotoBlob(null)
    setDraft(null)
  }, [
    draft?.operation,
    setCameraError,
    setCameraOpen,
    setCameraReady,
    setPhotoBlob,
    stopCamera,
  ])

  const recoverStatus = useCallback(
    (operation: PendingOperation) =>
      runRecoverStatus(operation, {
        statusCheckInFlight,
        attendanceRef,
        setOperationState,
        setPending,
        setError,
        setNotice,
        setAttendanceReceipt,
        clearPendingOperation,
        discardPendingAttendance,
        leaveVerificationAfterSuccess,
        refreshLatestState,
      }),
    [
      clearPendingOperation,
      discardPendingAttendance,
      leaveVerificationAfterSuccess,
      refreshLatestState,
    ]
  )

  // Effect 10: mirror freshest attendance into ref for synchronous recovery reads.
  useEffect(() => {
    attendanceRef.current = attendance
  }, [attendance])

  // Effect 11: kick off pending operation status recovery when flagged.
  useEffect(() => {
    if (pending?.needsRecovery) void recoverStatus(pending)
  }, [pending, recoverStatus])

  function submitOperation(next: PendingOperation) {
    return runSubmitOperation(next, {
      submissionInFlight,
      identityChangeInProgress,
      photoIdentity,
      photoStorageReady,
      setBusy,
      setError,
      setNotice,
      setPreparationFailure,
      setOperationState,
      setPending,
      setCameraOpen,
      setPhotoBlob,
      setAttendanceReceipt,
      setStateFresh,
      setVerificationStage,
      setCameraReady,
      setAttendance,
      stopCamera,
      clearPendingOperation,
      leaveVerificationAfterSuccess,
      refreshLatestState,
      refresh,
    })
  }

  function captureLocation(
    policy: PersonalLocationPolicy | null | undefined = locationPolicy
  ) {
    return captureLocationForPolicy(policy)
  }

  async function startAttendance(operation: AttendanceOperation) {
    if (
      !attendance?.employee ||
      !photoIdentity ||
      busy ||
      pending ||
      !stateFresh ||
      !photoStorageReady ||
      identityChangeInProgress.current ||
      (operation === "check_in" ? !canCheckIn : !canCheckOut)
    )
      return
    verificationTriggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const attempt = ++verificationAttempt.current

    if (operation === "check_out") {
      if (!openSession || !checkoutDestinations.length) return
      const retainedDestination = checkoutDestinations.find(
        (destination) => String(destination.id) === selectedOutletId
      )
      const defaultDestination =
        retainedDestination ??
        (openSession.home_outlet
          ? checkoutDestinations.find(
              (destination) => destination.id === openSession.outlet.id
            )
          : undefined)
      if (!defaultDestination) setSelectedOutletId("")
      setCurrentLocation(null)
      setError("")
      setLocationError("")
      setDraft({
        operation,
        userId: photoIdentity.userId,
        tenantId: photoIdentity.tenantId,
        employeeId: photoIdentity.employeeId,
        outletId: null,
        checkoutSessionId: openSession.id,
        outletName: null,
        location: { status: "unavailable" },
      })
      setVerificationStage("destination")
      setCameraMode("capture")
      setCameraError("")
      setCameraReady(false)
      setPhotoBlob(null)
      setCameraOpen(true)
      if (defaultDestination) {
        void changeCheckoutDestination(String(defaultDestination.id))
      }
      return
    }

    if (!locationPolicy || !selectedOutletId || attendance.active_session)
      return
    const context = locationContext.current
    const nextDraft: AttendanceDraft = {
      operation,
      userId: photoIdentity.userId,
      tenantId: photoIdentity.tenantId,
      employeeId: photoIdentity.employeeId,
      outletId: Number(selectedOutletId),
      checkoutSessionId: openSession?.id,
      outletName: checkoutDestination?.name ?? selectedOutlet,
      location: { status: "unavailable" },
    }
    setBusy(true)
    setError("")
    setLocationError("")
    setCurrentLocation(null)
    setDraft(nextDraft)
    setVerificationStage("location")
    setCameraMode("capture")
    setCameraError("")
    setCameraReady(false)
    setPhotoBlob(null)
    setCameraOpen(true)
    try {
      const location = await captureLocation()
      if (
        attempt !== verificationAttempt.current ||
        identityChangeInProgress.current ||
        context !== locationContext.current
      )
        return
      const eligibility = personalLocationAssessment(locationPolicy, location)
      setCurrentLocation(location)
      if (!eligibility.eligible) {
        setLocationError(eligibility.message)
        setError(eligibility.message)
        return
      }
      setDraft({ ...nextDraft, location })
      setVerificationStage("photo")
    } catch {
      if (attempt === verificationAttempt.current) {
        const message =
          "Lokasi belum dapat diperiksa. Kembali, lalu mulai ulang verifikasi."
        setLocationError(message)
        setError(message)
      }
    } finally {
      if (attempt === verificationAttempt.current) setBusy(false)
    }
  }

  function startCrossOutletCheckIn() {
    if (
      !attendance?.employee ||
      !photoIdentity ||
      busy ||
      pending ||
      !stateFresh ||
      !photoStorageReady ||
      identityChangeInProgress.current ||
      attendance.active_session ||
      crossOutletTargets.length === 0
    )
      return
    verificationTriggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    verificationAttempt.current += 1
    setSelectedCrossOutletId("")
    setCrossOutletTarget(null)
    setCrossOutletReason(null)
    setCrossOutletNote("")
    setCurrentLocation(null)
    setError("")
    setLocationError("")
    setDraft({
      operation: "check_in",
      crossOutlet: true,
      userId: photoIdentity.userId,
      tenantId: photoIdentity.tenantId,
      employeeId: photoIdentity.employeeId,
      outletId: null,
      outletName: null,
      crossOutletReason: null,
      crossOutletNote: "",
      location: { status: "unavailable" },
    })
    setVerificationStage("destination")
    setCameraMode("capture")
    setCameraError("")
    setCameraReady(false)
    setPhotoBlob(null)
    setCameraOpen(true)
  }

  function changeCrossOutletDestination(value: string) {
    return runChangeCrossOutletDestination(value, {
      crossOutletTargets,
      openSession,
      readyAttendance,
      busy,
      pending,
      photoIdentity,
      selectedOutletId,
      verificationAttempt,
      locationContext,
      identityChangeInProgress,
      setBusy,
      setSelectedCrossOutletId,
      setCrossOutletTarget,
      setCrossOutletTargets,
      setCurrentLocation,
      setLocationError,
      setError,
      setCameraError,
      setCameraReady,
      setPhotoBlob,
      setDraft,
      setVerificationStage,
      setStateFresh,
      stopCamera,
      captureLocation,
    })
  }

  function submitVerifiedAttendance() {
    if (!draft || !readyAttendance?.employee || !canSubmitVerification) return
    const trimmedNote = crossOutletNote.trim()
    const next: PendingOperation = {
      ...draft,
      crossOutletReason:
        draft.crossOutlet && crossOutletReason ? crossOutletReason : undefined,
      crossOutletNote:
        draft.crossOutlet &&
        crossOutletReason === "lainnya" &&
        trimmedNote.length > 0
          ? trimmedNote
          : undefined,
      key: window.crypto.randomUUID(),
      needsRecovery: false,
    }
    if (cameraMode === "preview" && photoBlob) {
      void submitOperation({ ...next, photo: photoBlob })
      return
    }
    if (
      !draft.crossOutlet &&
      readyAttendance.require_personal_photo === false &&
      cameraMode === "capture"
    ) {
      stopCamera()
      void submitOperation({ ...next, photoSkipped: true })
    }
  }

  function handleVerificationPrimaryAction() {
    if (verificationStage !== "photo") return
    if (cameraMode === "capture") {
      if (cameraError) {
        if (canSkipOptionalPhoto) submitVerifiedAttendance()
        else setCameraAttempt((attempt) => attempt + 1)
        return
      }
      void capturePhoto()
      return
    }
    submitVerifiedAttendance()
  }

  async function retrySameOperation() {
    if (!pending?.location || (!pending.photo && !pending.photoSkipped)) {
      setError(
        "Foto atau data lokasi sementara tidak tersedia. Periksa status terbaru; jangan mulai absen baru jika hasil belum pasti."
      )
      return
    }
    setBusy(true)
    try {
      const state = await recoverStatus(pending)
      if (state === "not_found") await submitOperation(pending)
    } finally {
      setBusy(false)
    }
  }

  async function checkPendingAgain() {
    if (!pending) return
    setBusy(true)
    try {
      await recoverStatus(pending)
    } finally {
      setBusy(false)
    }
  }

  async function discardStuckAttendance() {
    if (!pending) return
    setBusy(true)
    try {
      await discardPendingAttendance(pending)
    } finally {
      setBusy(false)
    }
  }

  const closeCamera = useCallback(() => {
    if (operationState === "sending") return
    locationAbortRef.current?.abort()
    if (draft?.operation === "check_out") setSelectedOutletId("")
    setSelectedCrossOutletId("")
    setCrossOutletTarget(null)
    setCrossOutletReason(null)
    setCrossOutletNote("")
    verificationAttempt.current += 1
    setCameraOpen(false)
    setVerificationStage("location")
    setLocationError("")
    setCameraError("")
    setCameraReady(false)
    setPhotoBlob(null)
    setDraft(null)
    setBusy(false)
  }, [
    draft?.operation,
    locationAbortRef,
    operationState,
    setCameraError,
    setCameraOpen,
    setCameraReady,
    setPhotoBlob,
  ])

  async function reloadHome() {
    if (busy || pending) return
    setBusy(true)
    try {
      await refreshLatestState(
        openSession && readyAttendance
          ? {
              outletId: selectedOutletId ? Number(selectedOutletId) : null,
              sessionId: openSession.id,
              employeeId: readyAttendance.employee.id,
            }
          : undefined
      )
    } finally {
      setBusy(false)
    }
  }

  async function changeOutlet(value: string) {
    setBusy(true)
    setSelectedOutletId(value)
    setStateFresh(false)
    setError("")
    try {
      const outletId = Number(value)
      await refresh(
        outletId,
        Boolean(openSession),
        openSession && readyAttendance
          ? {
              outletId,
              sessionId: openSession.id,
              employeeId: readyAttendance.employee.id,
            }
          : undefined
      )
    } catch (caught) {
      if (openSession) setSelectedOutletId("")
      const recoveryPath = getAuthRecoveryPath(caught)
      if (recoveryPath) {
        window.location.assign(recoveryPath)
        return
      }
      setError(
        caught instanceof ApiError && caught.status === 403
          ? "Outlet tersebut tidak tersedia untuk kehadiran personal Anda."
          : "Jadwal outlet tersebut belum dapat dimuat."
      )
    } finally {
      setBusy(false)
    }
  }

  function changeCheckoutDestination(value: string) {
    return runChangeCheckoutDestination(value, {
      checkoutDestinations,
      openSession,
      readyAttendance,
      busy,
      pending,
      photoIdentity,
      selectedCrossOutletId,
      verificationAttempt,
      locationContext,
      identityChangeInProgress,
      setBusy,
      setStateFresh,
      setSelectedOutletId,
      setCheckoutDestinations,
      setCurrentLocation,
      setLocationError,
      setError,
      setCameraError,
      setCameraReady,
      setPhotoBlob,
      setDraft,
      setVerificationStage,
      stopCamera,
      refresh,
      captureLocation,
    })
  }

  const derived = deriveAttendanceView({
    attendance,
    requestSummary,
    photoIdentity,
    selectableOutlets,
    selectedOutletId,
    checkoutDestinations,
    crossOutletTarget,
    crossOutletReason,
    crossOutletNote,
    currentLocation,
    locating,
    pending,
    loading,
    busy,
    stateFresh,
    photoStorageReady,
    identityChangeInProgress: identityChangeInProgress.current,
    presentationNow,
    cameraOpen,
    cameraMode,
    cameraError,
    cameraReady,
    photoBlob,
    verificationStage,
    draft,
  })
  const {
    readyAttendance,
    openSession,
    checkoutDestination,
    locationPolicy,
    selectedOutlet,
    canCheckIn,
    canCheckOut,
    canSkipOptionalPhoto,
    canSubmitVerification,
  } = derived

  // Effect 12: move focus to verification heading when opened and restore trigger when closed.
  useEffect(() => {
    if (cameraOpen) {
      const frame = window.requestAnimationFrame(() =>
        verificationHeadingRef.current?.focus()
      )
      return () => window.cancelAnimationFrame(frame)
    }

    const trigger = verificationTriggerRef.current
    if (trigger) {
      const frame = window.requestAnimationFrame(() => trigger.focus())
      verificationTriggerRef.current = null
      return () => window.cancelAnimationFrame(frame)
    }
  }, [cameraOpen])

  // Effect 13: close verification on Escape.
  useEffect(() => {
    if (!cameraOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        closeCamera()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [cameraOpen, closeCamera])

  return {
    attendance,
    accountName,
    isOwner,
    presentationNow,
    selectableOutlets,
    crossOutletTargets,
    checkoutDestinations,
    selectedOutletId,
    selectedCrossOutletId,
    crossOutletReason,
    setCrossOutletReason,
    crossOutletNote,
    setCrossOutletNote,
    currentLocation,
    locating,
    pending,
    setPending,
    preparationFailure,
    operationState,
    loading,
    busy,
    error,
    notice,
    setNotice,
    attendanceReceipt,
    setAttendanceReceipt,
    stateFresh,
    verificationStage,
    locationError,
    draft,
    setDraft,
    verificationHeadingRef,
    cameraOpen,
    cameraMode,
    cameraError,
    cameraReady,
    photoUrl,
    videoRef,
    updateCameraReadiness,
    retakePhoto,
    submitOperation,
    captureLocation,
    startAttendance,
    startCrossOutletCheckIn,
    changeCrossOutletDestination,
    submitVerifiedAttendance,
    handleVerificationPrimaryAction,
    retrySameOperation,
    checkPendingAgain,
    discardStuckAttendance,
    closeCamera,
    reloadHome,
    changeOutlet,
    changeCheckoutDestination,
    derived,
  }
}
