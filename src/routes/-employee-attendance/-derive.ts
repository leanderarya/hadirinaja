import type { AttendancePhotoIdentity } from "@/lib/attendance-photo-recovery"
import {
  attendanceDurationMinutes,
  attendanceWorkDate,
  type CrossOutletReason,
  currentWeekAttendance,
  formatAttendanceDuration,
  isCurrentWeekWorkDate,
  weeklyAttendanceSummary,
} from "@/lib/attendance-presentation"
import { distanceMeters, validCoordinates } from "@/lib/geofence"
import { attendanceEligibilityCopy } from "@/lib/personal-eligibility"
import { formatLocalClockTime, PENDING_DISCARD_AFTER_MS } from "./-home-data"
import { personalLocationAssessment } from "./-location"
import type {
  AttendanceDraft,
  AttendanceReady,
  AttendanceRequestSummary,
  AttendanceState,
  AttendanceVerificationStage,
  CheckoutDestination,
  LocationEvidence,
  PendingOperation,
} from "./-types"

export type DeriveAttendanceViewInput = {
  attendance: AttendanceState | null
  requestSummary: AttendanceRequestSummary[] | null
  photoIdentity: AttendancePhotoIdentity | null
  selectableOutlets: AttendanceReady["outlets"]
  selectedOutletId: string
  checkoutDestinations: CheckoutDestination[]
  crossOutletTarget: CheckoutDestination | null
  crossOutletReason: CrossOutletReason | null
  crossOutletNote: string
  currentLocation: LocationEvidence | null
  locating: boolean
  pending: PendingOperation | null
  loading: boolean
  busy: boolean
  stateFresh: boolean
  photoStorageReady: boolean
  identityChangeInProgress: boolean
  presentationNow: Date
  cameraOpen: boolean
  cameraMode: "capture" | "preview"
  cameraError: string
  cameraReady: boolean
  photoBlob: Blob | null
  verificationStage: AttendanceVerificationStage
  draft: AttendanceDraft | null
  nowMs?: number
}

export function deriveAttendanceView({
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
  identityChangeInProgress,
  presentationNow,
  cameraOpen,
  cameraMode,
  cameraError,
  cameraReady,
  photoBlob,
  verificationStage,
  draft,
  nowMs = Date.now(),
}: DeriveAttendanceViewInput) {
  const readyAttendance = attendance?.employee ? attendance : null
  const identityStatus =
    attendance && !attendance.employee ? attendance.eligibility.status : null
  const identityCopy = identityStatus
    ? attendanceEligibilityCopy(identityStatus)
    : null
  const openSession = readyAttendance?.active_session ?? null
  const checkoutDestination =
    readyAttendance?.checkout_destination &&
    String(readyAttendance.checkout_destination.id) === selectedOutletId
      ? readyAttendance.checkout_destination
      : null
  const locationPolicy = openSession
    ? checkoutDestination?.personal_location
    : draft?.crossOutlet
      ? crossOutletTarget?.personal_location
      : readyAttendance?.personal_location
  const currentOperation = openSession
    ? checkoutDestination?.mode_allowed
      ? "check_out"
      : null
    : (readyAttendance?.allowed_next_operation ?? null)
  const selectedOutlet =
    openSession?.outlet.name ??
    readyAttendance?.outlets.find(
      (outlet) => String(outlet.id) === selectedOutletId
    )?.name ??
    null
  const crossOutletOriginName =
    selectedOutlet ??
    (readyAttendance?.outlets.length === 1
      ? readyAttendance.outlets[0].name
      : null)
  const businessTimeZone =
    openSession?.timezone ??
    readyAttendance?.schedule?.timezone ??
    "Asia/Jakarta"
  const today = readyAttendance
    ? attendanceWorkDate(readyAttendance.server_time, businessTimeZone)
    : null
  const week = today
    ? currentWeekAttendance(readyAttendance?.effective_attendance, today)
    : undefined
  const serverHistory = readyAttendance?.effective_attendance
  const historyWorkDate = today
  const historyWeek = historyWorkDate
    ? currentWeekAttendance(serverHistory, historyWorkDate)
    : undefined
  const activeSessionThisWeek =
    openSession && today && isCurrentWeekWorkDate(openSession.work_date, today)
      ? openSession
      : null
  const weekSummary = readyAttendance
    ? weeklyAttendanceSummary(week, activeSessionThisWeek, presentationNow)
    : null
  const todayResult = week?.find((day) => day.work_date === today)
  const todaySession = todayResult?.sessions.at(-1) ?? null
  const todayTimezone =
    todaySession?.schedule_snapshot?.timezone ??
    todayResult?.schedule?.timezone ??
    readyAttendance?.schedule?.timezone ??
    openSession?.timezone
  const todayCheckIn =
    todaySession?.effective.check_in_at ?? todaySession?.original.check_in_at
  const todayCheckOut =
    todaySession?.effective.check_out_at ?? todaySession?.original.check_out_at
  const unresolvedSession =
    openSession &&
    today &&
    (openSession.work_date < today ||
      openSession.review_indicators.includes("missing_checkout"))
      ? openSession
      : null
  const pendingCorrection =
    unresolvedSession &&
    requestSummary?.find(
      (request) =>
        request.type === "attendance_correction" &&
        request.status === "pending" &&
        request.details.attendance_session_id === unresolvedSession.id
    )
  const unresolvedCorrection =
    readyAttendance?.correction_options?.sessions.find(
      (option) =>
        option.session_id === unresolvedSession?.id && option.can_start
    )
  const outletNames = new Map([
    ...(readyAttendance?.recent_history ?? []).flatMap(
      ({ outlet, home_outlet }) =>
        home_outlet
          ? [
              [outlet.id, outlet.name] as const,
              [home_outlet.id, home_outlet.name] as const,
            ]
          : [[outlet.id, outlet.name] as const]
    ),
    ...(readyAttendance?.outlets ?? []).map(
      (outlet) => [outlet.id, outlet.name] as const
    ),
    ...(readyAttendance?.cross_outlet_targets ?? []).map(
      (outlet) => [outlet.id, outlet.name] as const
    ),
    ...(openSession?.home_outlet
      ? [[openSession.home_outlet.id, openSession.home_outlet.name] as const]
      : []),
    ...(openSession
      ? [[openSession.outlet.id, openSession.outlet.name] as const]
      : []),
  ])
  const pendingDiscardableByAge = pending
    ? nowMs - (typeof pending.savedAt === "number" ? pending.savedAt : 0) >=
      PENDING_DISCARD_AFTER_MS
    : false
  const actionsUnavailable =
    loading ||
    !photoIdentity ||
    Boolean(pending) ||
    busy ||
    !stateFresh ||
    !photoStorageReady ||
    identityChangeInProgress
  const canCheckIn =
    !actionsUnavailable &&
    !openSession &&
    Boolean(selectedOutletId) &&
    currentOperation === "check_in"
  const canCheckOut =
    !actionsUnavailable &&
    Boolean(openSession) &&
    checkoutDestinations.length > 0
  const homeActionState = openSession
    ? ("working" as const)
    : todayCheckIn && todayCheckOut
      ? ("finished" as const)
      : ("not-checked-in" as const)
  const homeDisplayState =
    loading || !readyAttendance ? ("unavailable" as const) : homeActionState
  const homeDurationMinutes = openSession
    ? attendanceDurationMinutes(openSession.check_in_at, presentationNow)
    : todayCheckIn && todayCheckOut
      ? todayResult
        ? (weeklyAttendanceSummary([todayResult], null, presentationNow)
            ?.totalMinutes ?? null)
        : attendanceDurationMinutes(todayCheckIn, todayCheckOut)
      : null
  const homeDuration =
    homeDurationMinutes === null
      ? null
      : formatAttendanceDuration(homeDurationMinutes)
  const homeTimeRange =
    todayCheckIn && todayCheckOut
      ? `${formatLocalClockTime(todayCheckIn, todayTimezone) ?? "--.--"} – ${formatLocalClockTime(todayCheckOut, todayTimezone) ?? "--.--"}`
      : null
  const homeCheckInTime = openSession
    ? formatLocalClockTime(openSession.check_in_at, openSession.timezone)
    : null
  const clockTimeZone = checkoutDestination?.timezone ?? businessTimeZone
  const headerOutlets = openSession
    ? [
        {
          id: openSession.outlet.id,
          name: openSession.outlet.name ?? "Outlet asal belum tersedia",
        },
      ]
    : selectableOutlets
  const attendanceOutletContext = {
    outlets: headerOutlets,
    selectedOutletId: openSession
      ? openSession.outlet.id
      : selectedOutletId
        ? Number(selectedOutletId)
        : null,
    selectedOutletName:
      selectedOutlet ??
      (headerOutlets.length === 1 ? headerOutlets[0].name : "Semua Outlet"),
  }
  const verificationActionLabel =
    draft?.operation === "check_out"
      ? "Absen keluar"
      : draft?.crossOutlet
        ? "Masuk di outlet lain"
        : "Absen masuk"
  const verificationSubmitActionLabel =
    draft?.operation === "check_out" ? "absen keluar" : "absen masuk"
  const verificationOutletName =
    draft?.operation === "check_out"
      ? (draft.outletName ??
        checkoutDestination?.name ??
        "Pilih Outlet tujuan keluar")
      : draft?.crossOutlet
        ? (draft.outletName ?? crossOutletTarget?.name ?? "Pilih Outlet tujuan")
        : (draft?.outletName ?? selectedOutlet)
  const verificationLocation = currentLocation ?? draft?.location ?? null
  const outletPoint =
    locationPolicy?.latitude != null && locationPolicy.longitude != null
      ? {
          latitude: locationPolicy.latitude,
          longitude: locationPolicy.longitude,
        }
      : null
  const employeePoint =
    verificationLocation?.status === "provided" &&
    verificationLocation.latitude != null &&
    verificationLocation.longitude != null
      ? {
          latitude: verificationLocation.latitude,
          longitude: verificationLocation.longitude,
        }
      : null
  const verificationDistanceMeters =
    outletPoint &&
    employeePoint &&
    validCoordinates(outletPoint) &&
    validCoordinates(employeePoint)
      ? Math.ceil(distanceMeters(outletPoint, employeePoint))
      : null
  const verificationAccuracyMeters =
    verificationLocation?.status === "provided" &&
    verificationLocation.accuracy_meters != null &&
    Number.isFinite(verificationLocation.accuracy_meters) &&
    verificationLocation.accuracy_meters > 0
      ? Math.ceil(verificationLocation.accuracy_meters)
      : null
  const verificationAssessment = locationPolicy
    ? personalLocationAssessment(locationPolicy, verificationLocation, {
        allowLowAccuracy: !draft?.crossOutlet,
      })
    : null
  const acceptedPhoto = cameraMode === "preview" && Boolean(photoBlob)
  const canSkipOptionalPhoto =
    !draft?.crossOutlet &&
    readyAttendance?.require_personal_photo === false &&
    cameraMode === "capture" &&
    verificationAssessment?.verdict !== "verified_low_accuracy"
  const trimmedCrossOutletNote = crossOutletNote.trim()
  const crossOutletNoteMissing =
    Boolean(draft?.crossOutlet) &&
    crossOutletReason === "lainnya" &&
    trimmedCrossOutletNote.length === 0
  const crossOutletNoteTooLong =
    Boolean(draft?.crossOutlet) && trimmedCrossOutletNote.length > 200
  const crossOutletReasonValid =
    !draft?.crossOutlet ||
    (crossOutletReason !== null &&
      !crossOutletNoteMissing &&
      !crossOutletNoteTooLong)
  const canSubmitVerification = Boolean(
    cameraOpen &&
      draft &&
      (draft.operation !== "check_out" || draft.outletId !== null) &&
      (!draft.crossOutlet ||
        (draft.outletId !== null && crossOutletReasonValid)) &&
      verificationStage === "photo" &&
      !busy &&
      !pending &&
      stateFresh &&
      photoStorageReady &&
      !identityChangeInProgress &&
      (acceptedPhoto || canSkipOptionalPhoto)
  )
  const verificationSubmitLabel =
    !stateFresh || pending
      ? "Memeriksa status"
      : (draft?.operation === "check_out" || draft?.crossOutlet) &&
          draft.outletId === null
        ? "Pilih Outlet tujuan"
        : busy || locating
          ? "Tunggu lokasi"
          : verificationStage !== "photo"
            ? "Tunggu lokasi"
            : cameraMode === "capture"
              ? cameraError
                ? canSkipOptionalPhoto
                  ? `Kirim ${verificationSubmitActionLabel}`
                  : "Coba buka kamera lagi"
                : "Ambil foto"
              : draft?.crossOutlet && !crossOutletReason
                ? "Pilih alasan"
                : crossOutletNoteMissing
                  ? "Isi catatan alasan"
                  : crossOutletNoteTooLong
                    ? "Catatan maksimal 200 karakter"
                    : `Kirim ${verificationSubmitActionLabel}`
  const verificationPrimaryActionDisabled =
    verificationStage !== "photo" ||
    busy ||
    Boolean(pending) ||
    !stateFresh ||
    !photoStorageReady ||
    identityChangeInProgress ||
    (cameraMode === "capture" && !cameraError && !cameraReady) ||
    (cameraMode === "preview" && acceptedPhoto && !canSubmitVerification)
  const locationState =
    verificationAssessment?.verdict === "permission_denied"
      ? ("denied" as const)
      : verificationAssessment?.verdict === "verified_low_accuracy"
        ? ("verified_low_accuracy" as const)
        : verificationAssessment?.verdict === "low_accuracy"
          ? ("weak" as const)
          : verificationAssessment?.verdict === "outside_range"
            ? ("outside" as const)
            : verificationAssessment?.verdict === "verified"
              ? ("inside" as const)
              : ("unavailable" as const)
  const photoStatusBadge = cameraError
    ? { label: "Kamera bermasalah", variant: "destructive" as const }
    : acceptedPhoto
      ? { label: "Foto siap", variant: "success" as const }
      : { label: "Menunggu foto", variant: "neutral" as const }
  const locationStatusBadge = locating
    ? { label: "Mencari lokasi…", variant: "neutral" as const }
    : locationState === "inside"
      ? { label: "Di area absen", variant: "success" as const }
      : locationState === "verified_low_accuracy"
        ? {
            label: "Sinyal lemah · akan ditinjau",
            variant: "warning" as const,
          }
        : locationState === "outside"
          ? { label: "Di luar area", variant: "destructive" as const }
          : locationState === "weak"
            ? { label: "Sinyal lemah", variant: "warning" as const }
            : locationState === "denied"
              ? { label: "Izin ditolak", variant: "destructive" as const }
              : { label: "Belum tersedia", variant: "neutral" as const }
  const showRetakeAction =
    verificationStage === "photo" && cameraMode === "preview"

  return {
    readyAttendance,
    identityCopy,
    openSession,
    checkoutDestination,
    locationPolicy,
    selectedOutlet,
    crossOutletOriginName,
    businessTimeZone,
    today,
    historyWorkDate,
    historyWeek,
    activeSessionThisWeek,
    weekSummary,
    unresolvedSession,
    pendingCorrection,
    unresolvedCorrection,
    outletNames,
    pendingDiscardableByAge,
    actionsUnavailable,
    canCheckIn,
    canCheckOut,
    homeDisplayState,
    homeDuration,
    homeTimeRange,
    homeCheckInTime,
    clockTimeZone,
    attendanceOutletContext,
    verificationActionLabel,
    verificationOutletName,
    verificationLocation,
    verificationDistanceMeters,
    verificationAccuracyMeters,
    canSkipOptionalPhoto,
    trimmedCrossOutletNote,
    crossOutletNoteMissing,
    crossOutletNoteTooLong,
    canSubmitVerification,
    verificationSubmitLabel,
    verificationPrimaryActionDisabled,
    locationState,
    photoStatusBadge,
    locationStatusBadge,
    showRetakeAction,
  }
}
