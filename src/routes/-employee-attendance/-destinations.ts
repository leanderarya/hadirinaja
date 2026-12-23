import type { Dispatch, MutableRefObject, SetStateAction } from "react"
import { ApiError, apiRequest } from "@/lib/api"
import type { AttendancePhotoIdentity } from "@/lib/attendance-photo-recovery"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import { eligibleCheckoutDestination } from "./-home-data"
import { personalLocationAssessment } from "./-location"
import type {
  AttendanceDraft,
  AttendanceReady,
  AttendanceState,
  AttendanceVerificationStage,
  CheckoutDestination,
  CheckoutSelection,
  LocationEvidence,
  PendingOperation,
  PersonalLocationPolicy,
  ReviewableSession,
} from "./-types"

export type CrossOutletDestinationDeps = {
  crossOutletTargets: NonNullable<AttendanceReady["cross_outlet_targets"]>
  openSession: ReviewableSession | null
  readyAttendance: AttendanceReady | null
  busy: boolean
  pending: PendingOperation | null
  photoIdentity: AttendancePhotoIdentity | null
  selectedOutletId: string
  verificationAttempt: MutableRefObject<number>
  locationContext: MutableRefObject<string>
  identityChangeInProgress: MutableRefObject<boolean>
  setBusy: Dispatch<SetStateAction<boolean>>
  setSelectedCrossOutletId: Dispatch<SetStateAction<string>>
  setCrossOutletTarget: Dispatch<SetStateAction<CheckoutDestination | null>>
  setCrossOutletTargets: Dispatch<
    SetStateAction<NonNullable<AttendanceReady["cross_outlet_targets"]>>
  >
  setCurrentLocation: Dispatch<SetStateAction<LocationEvidence | null>>
  setLocationError: Dispatch<SetStateAction<string>>
  setError: Dispatch<SetStateAction<string>>
  setCameraError: Dispatch<SetStateAction<string>>
  setCameraReady: Dispatch<SetStateAction<boolean>>
  setPhotoBlob: Dispatch<SetStateAction<Blob | null>>
  setDraft: Dispatch<SetStateAction<AttendanceDraft | null>>
  setVerificationStage: Dispatch<SetStateAction<AttendanceVerificationStage>>
  setStateFresh: Dispatch<SetStateAction<boolean>>
  stopCamera: () => void
  captureLocation: (
    policy?: PersonalLocationPolicy | null
  ) => Promise<LocationEvidence>
}

export async function runChangeCrossOutletDestination(
  value: string,
  {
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
  }: CrossOutletDestinationDeps
) {
  const outletId = Number(value)
  const candidate = crossOutletTargets.find((target) => target.id === outletId)
  if (
    !candidate ||
    openSession ||
    !readyAttendance?.employee ||
    busy ||
    pending
  )
    return

  const attempt = ++verificationAttempt.current
  const expectedContext = `${photoIdentity?.userId}.${photoIdentity?.tenantId}.${photoIdentity?.employeeId}..${selectedOutletId}.${outletId}`
  locationContext.current = expectedContext
  setBusy(true)
  setSelectedCrossOutletId(String(outletId))
  setCrossOutletTarget(null)
  setCurrentLocation(null)
  setLocationError("")
  setError("")
  setCameraError("")
  setCameraReady(false)
  setPhotoBlob(null)
  stopCamera()
  setDraft((current) =>
    current
      ? {
          ...current,
          outletId: null,
          outletName: null,
          location: { status: "unavailable" },
        }
      : current
  )
  setVerificationStage("destination")

  try {
    const result = await apiRequest<AttendanceState>(
      `/attendance/me?cross_outlet_id=${outletId}`
    )
    if (
      attempt !== verificationAttempt.current ||
      identityChangeInProgress.current
    )
      return

    if (
      !result.employee ||
      result.active_session ||
      !result.cross_outlet_target ||
      result.cross_outlet_target.id !== outletId ||
      !result.cross_outlet_target.mode_allowed ||
      !result.cross_outlet_target.personal_location.geofence_configured
    ) {
      setSelectedCrossOutletId("")
      setCrossOutletTargets((current) =>
        current.filter((item) => item.id !== outletId)
      )
      setError(
        "Outlet tujuan tidak lagi memenuhi syarat absen di outlet lain. Pilih Outlet lain."
      )
      return
    }

    const target = result.cross_outlet_target
    setCrossOutletTarget(target)
    setDraft((current) =>
      current
        ? {
            ...current,
            outletId,
            outletName: target.name,
            location: { status: "unavailable" },
          }
        : current
    )
    setVerificationStage("location")

    const location = await captureLocation(target.personal_location)
    if (
      attempt !== verificationAttempt.current ||
      identityChangeInProgress.current ||
      locationContext.current !== expectedContext
    )
      return

    const eligibility = personalLocationAssessment(
      target.personal_location,
      location,
      { allowLowAccuracy: false }
    )
    setCurrentLocation(location)
    setDraft((current) => (current ? { ...current, location } : current))
    if (!eligibility.eligible) {
      setLocationError(eligibility.message)
      setError(eligibility.message)
      return
    }
    setVerificationStage("photo")
  } catch (caught) {
    if (
      attempt !== verificationAttempt.current ||
      identityChangeInProgress.current
    )
      return
    const recoveryPath = getAuthRecoveryPath(caught)
    if (recoveryPath) {
      window.location.assign(recoveryPath)
      return
    }
    if (caught instanceof ApiError && caught.status === 403) {
      setCrossOutletTargets((current) =>
        current.filter((target) => target.id !== outletId)
      )
      setError(
        "Outlet tujuan tidak lagi tersedia untuk absen di outlet lain. Pilih Outlet lain."
      )
    } else {
      setStateFresh(false)
      setError(
        "Kelayakan Outlet tujuan belum dapat diperiksa. Muat ulang status sebelum melanjutkan."
      )
    }
    setSelectedCrossOutletId("")
    setCrossOutletTarget(null)
    setVerificationStage("destination")
  } finally {
    if (attempt === verificationAttempt.current) setBusy(false)
  }
}

export type CheckoutDestinationDeps = {
  checkoutDestinations: CheckoutDestination[]
  openSession: ReviewableSession | null
  readyAttendance: AttendanceReady | null
  busy: boolean
  pending: PendingOperation | null
  photoIdentity: AttendancePhotoIdentity | null
  selectedCrossOutletId: string
  verificationAttempt: MutableRefObject<number>
  locationContext: MutableRefObject<string>
  identityChangeInProgress: MutableRefObject<boolean>
  setBusy: Dispatch<SetStateAction<boolean>>
  setStateFresh: Dispatch<SetStateAction<boolean>>
  setSelectedOutletId: Dispatch<SetStateAction<string>>
  setCheckoutDestinations: Dispatch<SetStateAction<CheckoutDestination[]>>
  setCurrentLocation: Dispatch<SetStateAction<LocationEvidence | null>>
  setLocationError: Dispatch<SetStateAction<string>>
  setError: Dispatch<SetStateAction<string>>
  setCameraError: Dispatch<SetStateAction<string>>
  setCameraReady: Dispatch<SetStateAction<boolean>>
  setPhotoBlob: Dispatch<SetStateAction<Blob | null>>
  setDraft: Dispatch<SetStateAction<AttendanceDraft | null>>
  setVerificationStage: Dispatch<SetStateAction<AttendanceVerificationStage>>
  stopCamera: () => void
  refresh: (
    outletId?: number,
    checkout?: boolean,
    expectedCheckout?: CheckoutSelection
  ) => Promise<AttendanceState>
  captureLocation: (
    policy?: PersonalLocationPolicy | null
  ) => Promise<LocationEvidence>
}

export async function runChangeCheckoutDestination(
  value: string,
  {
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
  }: CheckoutDestinationDeps
) {
  const outletId = Number(value)
  const candidate = checkoutDestinations.find(
    (destination) => destination.id === outletId
  )
  if (
    !candidate ||
    !openSession ||
    !readyAttendance?.employee ||
    busy ||
    pending
  )
    return

  const expected = {
    outletId,
    sessionId: openSession.id,
    employeeId: readyAttendance.employee.id,
  }
  const attempt = ++verificationAttempt.current
  setBusy(true)
  setStateFresh(false)
  setSelectedOutletId(String(outletId))
  setCurrentLocation(null)
  setLocationError("")
  setError("")
  setCameraError("")
  setCameraReady(false)
  setPhotoBlob(null)
  stopCamera()
  setDraft((current) =>
    current
      ? {
          ...current,
          outletId: null,
          outletName: null,
          location: { status: "unavailable" },
        }
      : current
  )
  setVerificationStage("destination")

  try {
    const result = await refresh(outletId, true, expected)
    if (
      attempt !== verificationAttempt.current ||
      identityChangeInProgress.current
    )
      return

    const destination = eligibleCheckoutDestination(
      result,
      readyAttendance.employee.id,
      openSession.id,
      outletId
    )
    if (!destination) {
      setSelectedOutletId("")
      setCheckoutDestinations((current) =>
        current.filter((item) => item.id !== outletId)
      )
      setError(
        "active_session" in result &&
          result.employee?.id === expected.employeeId &&
          result.active_session?.id === expected.sessionId
          ? "Outlet tujuan tidak lagi memenuhi syarat absen keluar. Pilih Outlet lain."
          : "Sesi aktif berubah. Muat ulang status sebelum melanjutkan."
      )
      return
    }

    const expectedContext = `${photoIdentity?.userId}.${photoIdentity?.tenantId}.${photoIdentity?.employeeId}.${openSession.id}.${outletId}.${selectedCrossOutletId}`
    locationContext.current = expectedContext
    setDraft((current) =>
      current
        ? {
            ...current,
            outletId,
            outletName: destination.name,
            location: { status: "unavailable" },
          }
        : current
    )
    setVerificationStage("location")

    const location = await captureLocation(destination.personal_location)
    if (
      attempt !== verificationAttempt.current ||
      identityChangeInProgress.current ||
      locationContext.current !== expectedContext
    )
      return

    const eligibility = personalLocationAssessment(
      destination.personal_location,
      location
    )
    setCurrentLocation(location)
    setDraft((current) => (current ? { ...current, location } : current))
    if (!eligibility.eligible) {
      setLocationError(eligibility.message)
      setError(eligibility.message)
      return
    }
    setVerificationStage("photo")
  } catch (caught) {
    if (
      attempt !== verificationAttempt.current ||
      identityChangeInProgress.current
    )
      return
    const recoveryPath = getAuthRecoveryPath(caught)
    if (recoveryPath) {
      window.location.assign(recoveryPath)
      return
    }
    if (caught instanceof ApiError && caught.status === 403) {
      setCheckoutDestinations((current) =>
        current.filter((destination) => destination.id !== outletId)
      )
    }
    setSelectedOutletId("")
    setStateFresh(false)
    setVerificationStage("destination")
    setError(
      caught instanceof ApiError && caught.status === 403
        ? "Outlet tujuan keluar tidak lagi tersedia. Pilih Outlet lain."
        : "Kelayakan Outlet tujuan belum dapat diperiksa. Muat ulang status sebelum melanjutkan."
    )
  } finally {
    if (attempt === verificationAttempt.current) setBusy(false)
  }
}
