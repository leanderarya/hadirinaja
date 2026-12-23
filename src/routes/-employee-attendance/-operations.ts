import type { Dispatch, MutableRefObject, SetStateAction } from "react"
import { revalidateEmployeeSession } from "@/components/employee/employee-session-store"
import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import {
  type AttendancePhotoIdentity,
  type AttendancePhotoOperation,
  captureLegacyPendingMetadata,
  loadPendingAttendanceMetadata,
  loadPendingAttendancePhoto,
  removePhotosOutsideIdentity,
  removeStaleAttendancePhotos,
  savePendingAttendanceMetadata,
  savePendingAttendancePhoto,
} from "@/lib/attendance-photo-recovery"
import { attendanceConfirmation } from "@/lib/attendance-presentation"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import { getCachedSnapshot, revalidate } from "@/lib/backoffice/swr-cache"
import { notifications } from "@/lib/notifications"
import {
  ATTENDANCE_HOME_KEY,
  ATTENDANCE_REQUESTS_KEY,
  attendanceReceiptFrom,
  checkoutSelectionFor,
  loadDefaultAttendanceHome,
  PENDING_DISCARD_AFTER_MS,
  PENDING_NOT_FOUND_COPY,
  PENDING_RESEND_COPY,
  samePhotoIdentity,
} from "./-home-data"
import {
  preparationFailureClass,
  preparationFailureCopy,
  requestPreparation,
} from "./-preparation"
import type {
  AttendanceHome,
  AttendanceOperationState,
  AttendanceReady,
  AttendanceReceipt,
  AttendanceRequestSummary,
  AttendanceState,
  AttendanceVerificationStage,
  CheckoutDestination,
  CheckoutSelection,
  OperationResult,
  PendingOperation,
} from "./-types"

export type BootstrapDeps = {
  isCancelled: () => boolean
  identityChangeInProgress: MutableRefObject<boolean>
  setAccountName: Dispatch<SetStateAction<string>>
  setIsOwner: Dispatch<SetStateAction<boolean>>
  setAttendance: Dispatch<SetStateAction<AttendanceState | null>>
  setCheckoutDestinations: Dispatch<SetStateAction<CheckoutDestination[]>>
  setSelectedOutletId: Dispatch<SetStateAction<string>>
  setSelectableOutlets: Dispatch<SetStateAction<AttendanceReady["outlets"]>>
  setCrossOutletTargets: Dispatch<
    SetStateAction<NonNullable<AttendanceReady["cross_outlet_targets"]>>
  >
  setLoading: Dispatch<SetStateAction<boolean>>
  setRequestSummary: Dispatch<SetStateAction<AttendanceRequestSummary[] | null>>
  setPhotoIdentity: Dispatch<SetStateAction<AttendancePhotoIdentity | null>>
  setError: Dispatch<SetStateAction<string>>
  setPending: Dispatch<SetStateAction<PendingOperation | null>>
  setPhotoStorageReady: Dispatch<SetStateAction<boolean>>
}

export async function runBootstrap({
  isCancelled,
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
}: BootstrapDeps) {
  let storageReady = true
  try {
    const sessionSnapshot = await revalidateEmployeeSession()
    if (sessionSnapshot.state.status !== "ready") return
    const session = sessionSnapshot.state.session
    if (!session.active_membership) {
      captureLegacyPendingMetadata()
      await removePhotosOutsideIdentity(null)
      window.location.assign("/select-tenant")
      return
    }
    setAccountName(session.user.name)
    setIsOwner(session.active_membership.roles.includes("owner"))
    const cachedHome = getCachedSnapshot<AttendanceHome>(ATTENDANCE_HOME_KEY)
    if (cachedHome.data) {
      setAttendance(cachedHome.data.attendance)
      setCheckoutDestinations(cachedHome.data.checkoutDestinations)
      if (cachedHome.data.attendance.employee) {
        setSelectedOutletId(cachedHome.data.selectedOutletId)
        setSelectableOutlets(cachedHome.data.selectableOutlets)
        setCrossOutletTargets(cachedHome.data.crossOutletTargets ?? [])
      }
      setLoading(false)
    }
    const home = await loadDefaultAttendanceHome()
    const result = home.attendance
    if (isCancelled() || identityChangeInProgress.current) return
    setAttendance(result)
    setCheckoutDestinations(home.checkoutDestinations)
    if (result.employee) {
      void revalidate(
        ATTENDANCE_REQUESTS_KEY,
        () =>
          apiRequest<{ requests: AttendanceRequestSummary[] }>(
            "/attendance/me/requests"
          ).then(({ requests }) => requests),
        {}
      )
        .then((requests) => {
          if (!isCancelled() && !identityChangeInProgress.current)
            setRequestSummary(requests)
        })
        .catch((caught) => {
          if (isCancelled()) return
          const recoveryPath = getAuthRecoveryPath(caught)
          if (recoveryPath) {
            window.location.assign(recoveryPath)
          }
        })
      const identity: AttendancePhotoIdentity = {
        userId: session.user.id,
        tenantId: session.active_membership.tenant.id,
        employeeId: result.employee.id,
      }
      setPhotoIdentity(identity)
      setSelectedOutletId(home.selectedOutletId)
      setSelectableOutlets(home.selectableOutlets)
      setCrossOutletTargets(home.crossOutletTargets)
      captureLegacyPendingMetadata()
      const metadata = loadPendingAttendanceMetadata(identity)
      try {
        await removePhotosOutsideIdentity(identity, metadata?.key ?? null)
        await removeStaleAttendancePhotos(Date.now(), metadata?.key ?? null)
      } catch {
        storageReady = false
        setError(
          "Foto sementara belum dapat dibersihkan. Status absen tetap diperiksa; absen baru ditunda."
        )
      }
      if (metadata) {
        let stored: AttendancePhotoOperation | null = null
        try {
          stored = await loadPendingAttendancePhoto(metadata.key, identity)
        } catch {
          storageReady = false
          setError(
            "Foto sementara tidak dapat dibaca. Status absen tetap diperiksa; pengiriman ulang ditunda."
          )
        }
        const matchesStoredPayload =
          stored?.operation === metadata.operation &&
          stored.outletId === metadata.outletId &&
          stored.checkoutSessionId === metadata.checkoutSessionId &&
          stored.crossOutletReason === metadata.crossOutletReason &&
          stored.crossOutletNote === metadata.crossOutletNote
        setPending({
          ...metadata,
          location: matchesStoredPayload ? (stored?.location ?? null) : null,
          photo: matchesStoredPayload ? stored?.photo : undefined,
          photoSkipped: matchesStoredPayload ? stored?.photoSkipped : undefined,
          photoUnavailable: !matchesStoredPayload,
          needsRecovery: true,
        })
      }
    } else {
      setPhotoIdentity(null)
      captureLegacyPendingMetadata()
      await removePhotosOutsideIdentity(null)
    }
    if (!isCancelled()) setPhotoStorageReady(storageReady)
  } catch (caught) {
    const recoveryPath = getAuthRecoveryPath(caught)
    if (recoveryPath) {
      await removePhotosOutsideIdentity(null).catch(() => undefined)
      if (!isCancelled()) window.location.assign(recoveryPath)
      return
    }
    if (!isCancelled()) {
      if (
        caught instanceof ApiError &&
        (caught.code === "employee_link_required" ||
          caught.code === "employee_unavailable" ||
          caught.code === "employee_role_required")
      ) {
        setAttendance({
          eligibility: { status: caught.code },
          employee: null,
        })
        return
      }
      setError(
        caught instanceof ApiError && caught.status === 403
          ? "Akses absen tidak tersedia untuk organisasi aktif. Minta Owner organisasi memeriksa akses Anda."
          : "Status absen belum dapat dimuat. Periksa koneksi lalu muat ulang status."
      )
    }
  } finally {
    if (!isCancelled()) setLoading(false)
  }
}

export type RecoverStatusDeps = {
  statusCheckInFlight: MutableRefObject<boolean>
  attendanceRef: MutableRefObject<AttendanceState | null>
  setOperationState: Dispatch<SetStateAction<AttendanceOperationState>>
  setPending: Dispatch<SetStateAction<PendingOperation | null>>
  setError: Dispatch<SetStateAction<string>>
  setNotice: Dispatch<SetStateAction<string>>
  setAttendanceReceipt: Dispatch<SetStateAction<AttendanceReceipt | null>>
  clearPendingOperation: (operation: PendingOperation) => Promise<boolean>
  discardPendingAttendance: (operation: PendingOperation) => Promise<void>
  leaveVerificationAfterSuccess: () => void
  refreshLatestState: (
    checkout?: CheckoutSelection,
    rejection?: string
  ) => Promise<void>
}

export async function runRecoverStatus(
  operation: PendingOperation,
  {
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
  }: RecoverStatusDeps
): Promise<"completed" | "rejected" | "pending" | "not_found" | "unknown"> {
  if (statusCheckInFlight.current) return "unknown"
  statusCheckInFlight.current = true
  setOperationState("checking")
  try {
    const result = await apiRequest<{
      state: "not_found" | "pending" | "completed" | "rejected"
      contract_version?: number
      checkout_outlet_id?: number | null
      checkout_session_id?: number | null
      result?: OperationResult | { message?: string; code?: string }
    }>(`/attendance/me/operations/${operation.operation}/${operation.key}`)

    if (
      operation.checkoutSessionId !== undefined &&
      result.state !== "not_found" &&
      (result.contract_version !== 3 ||
        result.checkout_outlet_id !== operation.outletId ||
        (result.checkout_session_id !== operation.checkoutSessionId &&
          !(
            result.state === "rejected" && result.checkout_session_id === null
          )))
    ) {
      setOperationState("pending")
      setPending((current) => current && { ...current, needsRecovery: false })
      setError(
        "Tujuan atau sesi dari sistem berbeda. Absen ditunda sampai status diperiksa kembali."
      )
      return "unknown"
    }

    if (result.state === "completed" && result.result) {
      const completed = result.result as OperationResult
      setNotice(attendanceConfirmation(completed))
      setError("")
      notifications.success("Absen tercatat", {
        id: `attendance:${operation.tenantId}:${operation.employeeId}:${operation.key}:completed`,
      })
      if (await clearPendingOperation(operation)) {
        setPending(null)
        setOperationState("idle")
        setAttendanceReceipt(
          attendanceReceiptFrom(completed, operation.operation)
        )
        leaveVerificationAfterSuccess()
      }
      await refreshLatestState()
      return "completed"
    } else if (result.state === "rejected") {
      const message =
        (result.result as { message?: string } | undefined)?.message ??
        "Sistem menolak catatan ini. Periksa status sebelum absen lagi."
      notifications.error(message, {
        id: `attendance:${operation.tenantId}:${operation.employeeId}:${operation.key}:rejected`,
      })
      if (await clearPendingOperation(operation)) {
        setPending(null)
        setOperationState("idle")
        await refreshLatestState(checkoutSelectionFor(operation), message)
      }
      return "rejected"
    } else if (result.state === "pending") {
      setOperationState("pending")
      setPending((current) => current && { ...current, needsRecovery: false })
      setError("Absen masih diproses. Jangan absen lagi dulu.")
      return "pending"
    } else if (result.state === "not_found") {
      const resentable = Boolean(operation.photo || operation.photoSkipped)
      const savedAt =
        typeof operation.savedAt === "number" ? operation.savedAt : 0
      const oldEnough = Date.now() - savedAt >= PENDING_DISCARD_AFTER_MS
      const activeSessionId = attendanceRef.current?.employee
        ? (attendanceRef.current.active_session?.id ?? null)
        : null
      const sessionClosed =
        operation.operation === "check_out" &&
        operation.checkoutSessionId !== undefined &&
        activeSessionId !== operation.checkoutSessionId
      if (oldEnough && (!resentable || sessionClosed)) {
        await discardPendingAttendance(operation)
        return "not_found"
      }
      setOperationState("not_found")
      setPending((current) => current && { ...current, needsRecovery: false })
      setError(resentable ? PENDING_RESEND_COPY : PENDING_NOT_FOUND_COPY)
      return "not_found"
    }
    throw new Error("Status absen tidak lengkap.")
  } catch (caught) {
    const recoveryPath = getAuthRecoveryPath(caught)
    if (recoveryPath) {
      window.location.assign(recoveryPath)
      return "unknown"
    }
    setOperationState("pending")
    setPending((current) => current && { ...current, needsRecovery: false })
    setError(
      "Status absen belum dapat diperiksa. Hasil tetap belum pasti; periksa kembali sebelum mengirim ulang."
    )
    return "unknown"
  } finally {
    statusCheckInFlight.current = false
  }
}

export type SubmitOperationDeps = {
  submissionInFlight: MutableRefObject<boolean>
  identityChangeInProgress: MutableRefObject<boolean>
  photoIdentity: AttendancePhotoIdentity | null
  photoStorageReady: boolean
  setBusy: Dispatch<SetStateAction<boolean>>
  setError: Dispatch<SetStateAction<string>>
  setNotice: Dispatch<SetStateAction<string>>
  setPreparationFailure: Dispatch<SetStateAction<string | null>>
  setOperationState: Dispatch<SetStateAction<AttendanceOperationState>>
  setPending: Dispatch<SetStateAction<PendingOperation | null>>
  setCameraOpen: Dispatch<SetStateAction<boolean>>
  setPhotoBlob: Dispatch<SetStateAction<Blob | null>>
  setAttendanceReceipt: Dispatch<SetStateAction<AttendanceReceipt | null>>
  setStateFresh: Dispatch<SetStateAction<boolean>>
  setVerificationStage: Dispatch<SetStateAction<AttendanceVerificationStage>>
  setCameraReady: Dispatch<SetStateAction<boolean>>
  setAttendance: Dispatch<SetStateAction<AttendanceState | null>>
  stopCamera: () => void
  clearPendingOperation: (operation: PendingOperation) => Promise<boolean>
  leaveVerificationAfterSuccess: () => void
  refreshLatestState: (
    checkout?: CheckoutSelection,
    rejection?: string
  ) => Promise<void>
  refresh: (
    outletId?: number,
    checkout?: boolean,
    expectedCheckout?: CheckoutSelection
  ) => Promise<AttendanceState>
}

export async function runSubmitOperation(
  next: PendingOperation,
  {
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
  }: SubmitOperationDeps
) {
  if (submissionInFlight.current) return
  if (
    (!next.photo && !next.photoSkipped) ||
    !next.location ||
    !photoIdentity ||
    !samePhotoIdentity(next, photoIdentity) ||
    !photoStorageReady ||
    identityChangeInProgress.current
  ) {
    setError(
      "Akun atau data foto berubah. Muat ulang halaman sebelum absen lagi."
    )
    return
  }
  submissionInFlight.current = true
  let requestStarted = false
  let storageFailed = false
  const savedAt = Date.now()
  setBusy(true)
  setError("")
  setNotice("")
  setPreparationFailure(null)
  setOperationState("sending")

  try {
    const identity: AttendancePhotoIdentity = {
      userId: next.userId,
      tenantId: next.tenantId,
      employeeId: next.employeeId,
    }
    storageFailed = true
    await savePendingAttendancePhoto({
      key: next.key,
      operation: next.operation,
      userId: next.userId,
      tenantId: next.tenantId,
      employeeId: next.employeeId,
      outletId: next.outletId,
      checkoutSessionId: next.checkoutSessionId,
      crossOutletReason: next.crossOutletReason,
      crossOutletNote: next.crossOutletNote,
      location: next.location,
      photo: next.photo,
      photoSkipped: next.photoSkipped,
      savedAt,
    })
    savePendingAttendanceMetadata({
      ...identity,
      key: next.key,
      operation: next.operation,
      outletId: next.outletId,
      checkoutSessionId: next.checkoutSessionId,
      crossOutletReason: next.crossOutletReason,
      crossOutletNote: next.crossOutletNote,
      savedAt,
    })
    storageFailed = false
    setPending({ ...next, savedAt })
    setCameraOpen(false)
    setPhotoBlob(null)

    const body = new FormData()
    if (next.operation === "check_in" && next.outletId !== null) {
      body.set("outlet_id", String(next.outletId))
    }
    if (next.operation === "check_in" && next.crossOutletReason) {
      body.set("cross_outlet_reason", next.crossOutletReason)
      if (next.crossOutletNote?.trim()) {
        body.set("cross_outlet_note", next.crossOutletNote.trim())
      }
    }
    if (
      next.operation === "check_out" &&
      next.checkoutSessionId !== undefined
    ) {
      body.set("checkout_outlet_id", String(next.outletId))
      body.set("checkout_session_id", String(next.checkoutSessionId))
    }
    body.set("location[status]", next.location.status)
    if (next.location.status === "provided") {
      body.set("location[latitude]", String(next.location.latitude))
      body.set("location[longitude]", String(next.location.longitude))
      body.set(
        "location[accuracy_meters]",
        String(next.location.accuracy_meters)
      )
    }
    if (next.photo)
      body.set("photo", next.photo, `attendance-${next.operation}.jpg`)

    const currentSession = await requestPreparation<AuthSession>("/auth/me")
    const currentAttendance =
      await requestPreparation<AttendanceState>("/attendance/me")
    if (
      currentSession.user.id !== identity.userId ||
      currentSession.active_membership?.tenant.id !== identity.tenantId ||
      currentAttendance.employee?.id !== identity.employeeId ||
      identityChangeInProgress.current
    ) {
      throw new Error("Identitas akun berubah sebelum operasi dikirim.")
    }

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 30_000)
    requestStarted = true
    let result: OperationResult
    try {
      result = await apiRequest<OperationResult>(
        `/attendance/me/${next.operation === "check_in" ? "check-in" : "check-out"}`,
        {
          method: "POST",
          headers: { "Idempotency-Key": next.key },
          body,
          signal: controller.signal,
        }
      )
    } finally {
      window.clearTimeout(timeout)
    }

    if (result.operation?.state !== "completed") {
      setOperationState("pending")
      setPending({ ...next, savedAt, needsRecovery: true })
      setError("Status absen belum pasti. Memeriksa hasil…")
      return
    }

    const receipt = attendanceReceiptFrom(result, next.operation)
    setNotice(attendanceConfirmation(result))
    notifications.success("Absen tercatat", {
      id: `attendance:${next.tenantId}:${next.employeeId}:${next.key}:completed`,
    })
    if (await clearPendingOperation(next)) {
      setPending(null)
      setOperationState("idle")
      setAttendanceReceipt(receipt)
      leaveVerificationAfterSuccess()
      await refreshLatestState()
    } else {
      setStateFresh(false)
    }
  } catch (caught) {
    if (!requestStarted) {
      const recoveryPath = getAuthRecoveryPath(caught)
      if (recoveryPath) {
        window.location.assign(recoveryPath)
        return
      }
      const identityChanged =
        caught instanceof Error &&
        caught.message.includes("Identitas akun berubah")
      const failureClass = identityChanged
        ? "identity_changed"
        : preparationFailureClass(caught, storageFailed)
      const message = identityChanged
        ? "Identitas akun berubah. Absen belum terkirim; muat ulang halaman dan periksa kembali status."
        : preparationFailureCopy(failureClass)
      console.warn("Attendance preparation failed", {
        failureClass,
        errorName: caught instanceof Error ? caught.name : typeof caught,
      })
      setPending({ ...next, savedAt, needsRecovery: false })
      stopCamera()
      setCameraOpen(false)
      setVerificationStage("location")
      setCameraReady(false)
      setPreparationFailure(failureClass)
      setOperationState("preparation_failed")
      setError(message)
      notifications.error(message, {
        id: `attendance:${next.tenantId}:${next.employeeId}:${next.key}:preparation`,
      })
      return
    }
    const recoveryPath = getAuthRecoveryPath(caught)
    if (recoveryPath) {
      window.location.assign(recoveryPath)
      return
    }
    if (
      caught instanceof ApiError &&
      (caught.code === "employee_link_required" ||
        caught.code === "employee_unavailable")
    ) {
      setAttendance({
        eligibility: { status: caught.code },
        employee: null,
      })
      if (await clearPendingOperation(next)) {
        setPending(null)
        setOperationState("idle")
      }
      return
    }
    if (
      !(caught instanceof ApiError) ||
      caught.status >= 500 ||
      caught.code === "idempotency_key_conflict"
    ) {
      setOperationState("pending")
      setPending({ ...next, savedAt, needsRecovery: true })
      setError(
        "Hasil permintaan belum pasti. Periksa status sebelum mengulang."
      )
    } else {
      notifications.error(caught.message, {
        id: `attendance:${next.tenantId}:${next.employeeId}:${next.key}:rejected`,
      })
      if (await clearPendingOperation(next)) {
        setPending(null)
        setOperationState("idle")
        if (next.operation === "check_out") {
          await refreshLatestState(checkoutSelectionFor(next), caught.message)
        } else {
          setError(caught.message)
          await refresh().catch(() => undefined)
        }
      }
    }
  } finally {
    submissionInFlight.current = false
    setBusy(false)
  }
}
