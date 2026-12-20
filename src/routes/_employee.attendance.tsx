import { Camera01Icon, Location01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { createFileRoute } from "@tanstack/react-router"
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { revalidateEmployeeSession } from "@/components/employee/employee-session-store"
import { EmployeeChromePublisher } from "@/components/employee/employee-shell-bridge"
import { EmployeeAttendanceHistory } from "@/components/employee-attendance-history"
import { EmployeeAttendanceHomeCard } from "@/components/employee-attendance-home-card"
import { EmployeeAttendanceVerificationHeader } from "@/components/employee-attendance-verification-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ApiError, type AuthSession, apiRequest } from "@/lib/api"
import {
  correctionHref,
  type PersonalCorrectionOptions,
} from "@/lib/attendance-correction-navigation"
import {
  type AttendancePhotoIdentity,
  type AttendancePhotoOperation,
  attendanceIdentityChangeEventName,
  attendanceIdentityChangeSignalKey,
  captureLegacyPendingMetadata,
  loadPendingAttendanceMetadata,
  loadPendingAttendancePhoto,
  removePendingAttendanceMetadata,
  removePendingAttendancePhoto,
  removePhotosOutsideIdentity,
  removeStaleAttendancePhotos,
  savePendingAttendanceMetadata,
  savePendingAttendancePhoto,
} from "@/lib/attendance-photo-recovery"
import {
  attendanceConfirmation,
  attendanceDurationMinutes,
  attendanceGreeting,
  attendanceWorkDate,
  CROSS_OUTLET_REASON_OPTIONS,
  type CrossOutletReason,
  currentWeekAttendance,
  type EffectiveAttendanceDay,
  formatAttendanceDuration,
  formatAttendanceHeaderTime,
  formatWorkDate,
  isCurrentWeekWorkDate,
  weeklyAttendanceSummary,
} from "@/lib/attendance-presentation"
import { getAuthRecoveryPath } from "@/lib/auth-navigation"
import {
  getCachedSnapshot,
  invalidate,
  revalidate,
} from "@/lib/backoffice/swr-cache"
import {
  distanceMeters,
  MIN_GEOFENCE_METERS,
  validCoordinates,
} from "@/lib/geofence"
import { sampledPosition } from "@/lib/geolocation"
import { notifications } from "@/lib/notifications"
import {
  type AttendanceEligibilityStatus,
  attendanceEligibilityCopy,
} from "@/lib/personal-eligibility"
import { useAppUpdateHold } from "@/lib/pwa/update-store"

const OutletGeofenceMap = lazy(() =>
  import("@/components/outlet-geofence-map").then((module) => ({
    default: module.OutletGeofenceMap,
  }))
)

/** Page-data cache keys; cleared on logout, expiry and tenant switch. */
const ATTENDANCE_HOME_KEY = "employee:attendance:home"
const ATTENDANCE_REQUESTS_KEY = "employee:attendance:requests"

/** Well above the 30 s request timeout: a pending op older than this whose
 * key is unknown to the server can never be confirmed there. */
const PENDING_DISCARD_AFTER_MS = 2 * 60 * 1000
const PENDING_DISCARD_NOTICE =
  "Absen sebelumnya tidak sampai ke sistem, jadi tidak tercatat. Silakan absen lagi bila perlu."
const PENDING_RESEND_COPY =
  "Catatan absen belum masuk ke sistem. Pastikan sinyal bagus, lalu tekan Periksa lalu kirim ulang."
const PENDING_NOT_FOUND_COPY =
  "Belum ada catatan di sistem. Tunggu sebentar lalu periksa status lagi."
const PREPARATION_NETWORK_COPY =
  "Koneksi terputus. Absen belum terkirim."

const HARD_MAX_ACCURACY_METERS = 150
const DEFAULT_MAX_ACCURACY_METERS = 50
const MIN_MAX_ACCURACY_METERS = 10

type PersonalLocationVerdict =
  | "verified"
  | "verified_low_accuracy"
  | "low_accuracy"
  | "outside_range"
  | "permission_denied"
  | "unavailable"
  | "unconfigured"

function resolveMaxAccuracyMeters(
  policy: PersonalLocationPolicy | null | undefined
): number {
  const configured = policy?.max_accuracy_meters
  if (
    configured == null ||
    !Number.isFinite(configured) ||
    configured < MIN_MAX_ACCURACY_METERS ||
    configured > HARD_MAX_ACCURACY_METERS
  ) {
    return DEFAULT_MAX_ACCURACY_METERS
  }
  return configured
}

function personalLocationAssessment(
  policy: PersonalLocationPolicy,
  location: LocationEvidence | null,
  options: { allowLowAccuracy?: boolean } = {}
): {
  eligible: boolean
  verdict: PersonalLocationVerdict | null
  message: string
} {
  const allowLowAccuracy = options.allowLowAccuracy ?? true
  if (!policy.required) {
    return {
      eligible: true,
      verdict: null,
      message: "Validasi lokasi tidak diwajibkan.",
    }
  }
  if (
    policy.latitude == null ||
    policy.longitude == null ||
    !validCoordinates({
      latitude: policy.latitude,
      longitude: policy.longitude,
    }) ||
    policy.radius_meters == null ||
    !Number.isFinite(policy.radius_meters) ||
    policy.radius_meters < MIN_GEOFENCE_METERS ||
    policy.radius_meters > 5000
  ) {
    return {
      eligible: false,
      verdict: "unconfigured",
      message:
        "Titik atau radius Outlet belum valid. Hubungi pengelola sebelum absen.",
    }
  }
  if (location?.status === "permission_denied") {
    return {
      eligible: false,
      verdict: "permission_denied",
      message:
        "Izin lokasi ditolak. Aktifkan izin lokasi di browser, lalu perbarui lokasi.",
    }
  }
  if (location?.status !== "provided") {
    return {
      eligible: false,
      verdict: "unavailable",
      message:
        "Lokasi Anda belum tersedia. Perbarui lokasi sebelum absen.",
    }
  }
  if (
    location.latitude == null ||
    location.longitude == null ||
    !validCoordinates({
      latitude: location.latitude,
      longitude: location.longitude,
    }) ||
    location.accuracy_meters == null ||
    !Number.isFinite(location.accuracy_meters) ||
    location.accuracy_meters <= 0 ||
    location.accuracy_meters > 50000
  ) {
    return {
      eligible: false,
      verdict: "unavailable",
      message: "Data lokasi tidak valid. Perbarui lokasi lalu coba kembali.",
    }
  }

  const maxAccuracy = resolveMaxAccuracyMeters(policy)
  if (location.accuracy_meters > HARD_MAX_ACCURACY_METERS) {
    return {
      eligible: false,
      verdict: "low_accuracy",
      message:
        "Sinyal lokasi terlalu lemah. Pindah dekat pintu atau jendela, lalu coba lagi.",
    }
  }

  const distance = distanceMeters(
    { latitude: policy.latitude, longitude: policy.longitude },
    { latitude: location.latitude, longitude: location.longitude }
  )
  if (
    location.accuracy_meters <= maxAccuracy &&
    distance - policy.radius_meters <= 0.0000001
  ) {
    return {
      eligible: true,
      verdict: "verified",
      message: `Lokasi berada dalam radius ${policy.radius_meters} m. Akurasi ±${Math.ceil(location.accuracy_meters)} m. Lokasi diperiksa lagi saat mengirim.`,
    }
  }
  if (
    distance -
      (policy.radius_meters +
        Math.min(location.accuracy_meters, maxAccuracy)) <=
    0.0000001
  ) {
    if (!allowLowAccuracy) {
      return {
        eligible: false,
        verdict: "low_accuracy",
        message:
          "Sinyal lokasi terlalu lemah. Pindah dekat pintu atau jendela, lalu coba lagi.",
      }
    }
    return {
      eligible: true,
      verdict: "verified_low_accuracy",
      message: `Sinyal lokasi lemah (akurasi ±${Math.ceil(location.accuracy_meters)} m, jarak sekitar ${Math.ceil(distance)} m). Foto wajib diambil dan catatan akan ditinjau.`,
    }
  }
  if (location.accuracy_meters <= maxAccuracy) {
    return {
      eligible: false,
      verdict: "outside_range",
      message: allowLowAccuracy
        ? `Lokasi Anda di luar radius ${policy.radius_meters} m (jarak sekitar ${Math.ceil(distance)} m). Absen ditolak.`
        : "Lokasi Anda belum berada di radius Outlet tujuan.",
    }
  }
  return {
    eligible: false,
    verdict: "low_accuracy",
    message:
      "Sinyal lokasi terlalu lemah. Pindah dekat pintu atau jendela, lalu coba lagi.",
  }
}
const PREPARATION_STORAGE_COPY =
  "HP tidak dapat menyimpan foto absen sementara. Buka aplikasi di Safari/Chrome biasa (bukan mode Private atau dari WhatsApp) dan pastikan memori HP cukup."

function isPreparationNetworkError(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof ApiError && error.status >= 500)
  )
}

async function requestPreparation<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await apiRequest<T>(path)
    } catch (error) {
      if (!isPreparationNetworkError(error) || attempt >= 2) throw error
      await new Promise((resolve) =>
        window.setTimeout(resolve, attempt === 0 ? 1000 : 3000)
      )
    }
  }
}

function preparationFailureClass(error: unknown, storageFailed: boolean) {
  if (storageFailed) return "storage"
  if (
    error instanceof ApiError &&
    (error.status === 401 || error.status === 419)
  )
    return "session"
  if (isPreparationNetworkError(error)) return "network"
  return "unknown"
}

function preparationFailureCopy(failureClass: string) {
  if (failureClass === "network") return PREPARATION_NETWORK_COPY
  if (failureClass === "storage") return PREPARATION_STORAGE_COPY
  if (failureClass === "unknown")
    return "Absen belum terkirim karena terjadi kendala. Coba lagi; bila berulang, hubungi Owner."
  return "Sesi berakhir. Silakan masuk kembali untuk melanjutkan absen."
}

/** Map placeholder with the same box as `.outlet-geofence-map`. */
function OutletGeofenceMapFallback() {
  return <div aria-hidden="true" className="outlet-geofence-map" />
}

async function loadDefaultAttendanceHome(): Promise<AttendanceHome> {
  return revalidate(ATTENDANCE_HOME_KEY, () => loadAttendanceHome(), {
    force: true,
  })
}

export const Route = createFileRoute("/_employee/attendance")({
  component: AttendancePage,
})

type ReviewableSession = {
  id: number
  status: "active" | "closed" | "administratively_resolved"
  work_date: string
  timezone: string
  check_in_at: string
  check_out_at: string | null
  outlet: { id: number; name: string | null }
  home_outlet?: { id: number; name: string | null } | null
  cross_outlet_reason?: string | null
  cross_outlet_note?: string | null
  review_indicators: string[]
}

type Schedule = {
  work_date: string
  status: "scheduled" | "rest" | "unscheduled"
  outlet: { id: number; name: string } | null
  timezone: string
  shift: { name: string | null; start_time: string; end_time: string } | null
  scheduled_start: string | null
  scheduled_end: string | null
  outlet_operating: boolean | null
  conflicts: string[]
}

type AttendanceReady = {
  eligibility: {
    status: Exclude<
      AttendanceEligibilityStatus,
      | "employee_link_required"
      | "employee_unavailable"
      | "employee_role_required"
    >
  }
  require_personal_photo?: boolean
  server_time: string
  employee: { id: number; name: string }
  outlets: Array<{ id: number; name: string }>
  selected_outlet_id: number | null
  cross_outlet_targets?: Array<{ id: number; name: string }>
  cross_outlet_target?:
    | (CheckoutDestination & {
        require_personal_photo?: boolean
      })
    | null
  schedule: Schedule | null
  active_session: ReviewableSession | null
  allowed_next_operation: "check_in" | "check_out" | null
  personal_location: PersonalLocationPolicy
  checkout_destination: {
    id: number
    name: string
    timezone: string
    mode_allowed: boolean
    personal_location: PersonalLocationPolicy
  } | null
  effective_attendance?: EffectiveAttendanceDay[]
  correction_options?: PersonalCorrectionOptions
  recent_history: ReviewableSession[]
}

type PersonalLocationPolicy = {
  required: boolean
  radius_meters: number | null
  geofence_configured: boolean
  latitude?: number | null
  longitude?: number | null
  max_accuracy_meters?: number | null
}

type AttendanceIdentityUnavailable = {
  eligibility: {
    status:
      | "employee_link_required"
      | "employee_unavailable"
      | "employee_role_required"
  }
  employee: null
}

type AttendanceState = AttendanceReady | AttendanceIdentityUnavailable

type CheckoutDestination = NonNullable<AttendanceReady["checkout_destination"]>

type AttendanceHome = {
  attendance: AttendanceState
  selectedOutletId: string
  selectableOutlets: AttendanceReady["outlets"]
  crossOutletTargets: NonNullable<AttendanceReady["cross_outlet_targets"]>
  checkoutDestinations: CheckoutDestination[]
}

type AttendanceRequestSummary = {
  id: number
  type: string
  status: "pending" | "approved" | "rejected" | "cancelled"
  details: Record<string, unknown>
}

type LocationEvidence = {
  status: "provided" | "unavailable" | "permission_denied"
  latitude?: number
  longitude?: number
  accuracy_meters?: number
}

type AttendanceOperation = "check_in" | "check_out"

type PendingOperation = {
  key: string
  operation: AttendanceOperation
  userId: number
  tenantId: number
  employeeId: number
  outletId: number | null
  checkoutSessionId?: number
  crossOutletReason?: CrossOutletReason
  crossOutletNote?: string
  savedAt?: number
  location: LocationEvidence | null
  needsRecovery: boolean
  photoUnavailable?: boolean
  photo?: Blob
  photoSkipped?: boolean
}

type CheckoutSelection = {
  outletId: number | null
  sessionId: number | null
  employeeId: number
}

type AttendanceDraft = {
  operation: AttendanceOperation
  crossOutlet?: boolean
  userId: number
  tenantId: number
  employeeId: number
  outletId: number | null
  checkoutSessionId?: number
  outletName: string | null
  crossOutletReason?: CrossOutletReason | null
  crossOutletNote?: string
  location: LocationEvidence
}

type OperationResult = {
  operation: {
    key: string
    type: AttendanceOperation
    state: "completed" | "pending"
  }
  event?: { id: number; type: AttendanceOperation; recorded_at: string }
  session?: ReviewableSession
  server_time?: string
}

type AttendanceReceipt = {
  operation: AttendanceOperation
  time: string | null
  totalDuration: string | null
}

function AttendancePage() {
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
  const [currentLocation, setCurrentLocation] =
    useState<LocationEvidence | null>(null)
  const [locating, setLocating] = useState(false)
  const locationAbortRef = useRef<AbortController | null>(null)
  useEffect(() => () => locationAbortRef.current?.abort(), [])
  const locationIdentity = `${photoIdentity?.userId}.${photoIdentity?.tenantId}.${photoIdentity?.employeeId}.${attendance?.employee ? (attendance.active_session?.id ?? "") : ""}.${selectedOutletId}.${selectedCrossOutletId}`
  const locationContext = useRef(locationIdentity)
  useEffect(() => {
    if (locationContext.current !== locationIdentity) {
      locationContext.current = locationIdentity
      setCurrentLocation(null)
    }
  }, [locationIdentity])
  const [pending, setPending] = useState<PendingOperation | null>(null)
  const [preparationFailure, setPreparationFailure] = useState<string | null>(
    null
  )
  const [operationState, setOperationState] = useState<
    | "idle"
    | "sending"
    | "checking"
    | "pending"
    | "not_found"
    | "cleanup_failed"
    | "preparation_failed"
  >("idle")
  const [loading, setLoading] = useState(true)
  const [photoStorageReady, setPhotoStorageReady] = useState(false)
  const [busy, setBusy] = useState(false)
  useAppUpdateHold(busy)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [attendanceReceipt, setAttendanceReceipt] =
    useState<AttendanceReceipt | null>(null)
  const [stateFresh, setStateFresh] = useState(true)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [verificationStage, setVerificationStage] = useState<
    "destination" | "location" | "photo"
  >("location")
  const [locationError, setLocationError] = useState("")
  const [cameraMode, setCameraMode] = useState<"capture" | "preview">("capture")
  const [cameraAttempt, setCameraAttempt] = useState(0)
  const [cameraError, setCameraError] = useState("")
  const [cameraReady, setCameraReady] = useState(false)
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null)
  const [photoUrl, setPhotoUrl] = useState("")
  const [draft, setDraft] = useState<AttendanceDraft | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const verificationHeadingRef = useRef<HTMLHeadingElement>(null)
  const verificationTriggerRef = useRef<HTMLElement | null>(null)
  const cameraRef = useRef<MediaStream | null>(null)
  const submissionInFlight = useRef(false)
  const statusCheckInFlight = useRef(false)
  const attendanceRef = useRef<AttendanceState | null>(null)
  const identityChangeInProgress = useRef(false)
  const verificationAttempt = useRef(0)
  const intervalRef = useRef<number | null>(null)

  useEffect(() => {
    const refresh = () => setPresentationNow(new Date())
    const timeout = window.setTimeout(
      () => {
        refresh()
        const interval = window.setInterval(() => {
          // A hidden tab does not need header clock updates; visibilitychange
          // refreshes on return.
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

  const stopCamera = useCallback(() => {
    cameraRef.current?.getTracks().forEach((track) => {
      track.stop()
    })
    cameraRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const updateCameraReadiness = useCallback(() => {
    const video = videoRef.current
    setCameraReady(
      Boolean(
        video &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth >= 320 &&
          video.videoHeight >= 240
      )
    )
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

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      let storageReady = true
      try {
        const sessionSnapshot = await revalidateEmployeeSession()
        if (sessionSnapshot.state.status !== "ready") return
        const session = sessionSnapshot.state.session
        if (!session.active_membership) {
          // The shared session store redirects for a missing membership;
          // this guard only covers a late resolving session.
          captureLegacyPendingMetadata()
          await removePhotosOutsideIdentity(null)
          window.location.assign("/select-tenant")
          return
        }
        setAccountName(session.user.name)
        setIsOwner(session.active_membership.roles.includes("owner"))
        // A revisited tab renders its last known home state at once; the
        // fetch below then refreshes it in the background.
        const cachedHome =
          getCachedSnapshot<AttendanceHome>(ATTENDANCE_HOME_KEY)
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
        if (cancelled || identityChangeInProgress.current) return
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
              if (!cancelled && !identityChangeInProgress.current)
                setRequestSummary(requests)
            })
            .catch((caught) => {
              if (cancelled) return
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
              location: matchesStoredPayload
                ? (stored?.location ?? null)
                : null,
              photo: matchesStoredPayload ? stored?.photo : undefined,
              photoSkipped: matchesStoredPayload
                ? stored?.photoSkipped
                : undefined,
              photoUnavailable: !matchesStoredPayload,
              needsRecovery: true,
            })
          }
        } else {
          setPhotoIdentity(null)
          captureLegacyPendingMetadata()
          await removePhotosOutsideIdentity(null)
        }
        if (!cancelled) setPhotoStorageReady(storageReady)
      } catch (caught) {
        const recoveryPath = getAuthRecoveryPath(caught)
        if (recoveryPath) {
          await removePhotosOutsideIdentity(null).catch(() => undefined)
          if (!cancelled) window.location.assign(recoveryPath)
          return
        }
        if (!cancelled) {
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
        if (!cancelled) setLoading(false)
      }
    }

    void bootstrap()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onIdentityChanging = () => {
      identityChangeInProgress.current = true
      verificationAttempt.current += 1
      setAttendance(null)
      setRequestSummary(null)
      stopCamera()
      setCameraOpen(false)
      setLocationError("")
      setPhotoBlob(null)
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
  }, [stopCamera])

  useEffect(() => {
    if (
      !cameraOpen ||
      verificationStage !== "photo" ||
      cameraMode !== "capture"
    )
      return
    let cancelled = false

    async function startCamera() {
      setCameraError("")
      setCameraReady(false)
      if (!window.isSecureContext) {
        setCameraError(
          "Kamera memerlukan koneksi aman. Buka HadirinAja melalui HTTPS atau localhost."
        )
        return
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Browser ini tidak mendukung kamera langsung. Gunakan browser modern pada perangkat berkamera."
        )
        return
      }

      try {
        if (cameraAttempt > 0) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, Math.min(cameraAttempt * 150, 600))
          )
          if (cancelled) return
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => {
            track.stop()
          })
          return
        }
        cameraRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          updateCameraReadiness()
        }
      } catch (caught) {
        const failure = caught as DOMException
        stopCamera()
        setCameraReady(false)
        setCameraError(
          failure.name === "NotAllowedError" || failure.name === "SecurityError"
            ? "Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu coba lagi."
            : failure.name === "NotFoundError"
              ? "Kamera tidak ditemukan pada perangkat ini. Gunakan perangkat berkamera atau minta penyelesaian administratif."
              : "Kamera tidak dapat dibuka. Periksa izin dan perangkat, lalu coba lagi."
        )
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      stopCamera()
    }
  }, [
    cameraAttempt,
    cameraMode,
    cameraOpen,
    stopCamera,
    updateCameraReadiness,
    verificationStage,
  ])

  useEffect(() => {
    if (!photoBlob) {
      setPhotoUrl("")
      return
    }
    const url = URL.createObjectURL(photoBlob)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoBlob])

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
  }, [cameraMode, cameraOpen, pending, stopCamera, verificationStage])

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
      // A mutation is about to be reflected; never serve the pre-mutation
      // payload from cache afterwards.
      invalidate(ATTENDANCE_HOME_KEY)
      try {
        if (checkout?.outletId != null) {
          try {
            await refresh(checkout.outletId, true, checkout)
          } catch (caught) {
            setSelectedOutletId("")
            if (getAuthRecoveryPath(caught)) throw caught
            // Refresh the available choices without accepting the server's default destination.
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

  // The server never stored this operation (real not_found) and it can no
  // longer be confirmed or resent; drop the local trace so the employee can
  // start a fresh operation themselves.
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
  }, [draft?.operation, stopCamera])

  const recoverStatus = useCallback(
    async (
      operation: PendingOperation
    ): Promise<
      "completed" | "rejected" | "pending" | "not_found" | "unknown"
    > => {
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
                result.state === "rejected" &&
                result.checkout_session_id === null
              )))
        ) {
          setOperationState("pending")
          setPending(
            (current) => current && { ...current, needsRecovery: false }
          )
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
          setPending(
            (current) => current && { ...current, needsRecovery: false }
          )
          setError("Absen masih diproses. Jangan absen lagi dulu.")
          return "pending"
        } else if (result.state === "not_found") {
          // A genuine not_found from the server (any thrown error is handled
          // below and never discards). The photo was already reaped after
          // 24 h but the metadata never was, so the employee stayed locked
          // out with nothing on the server to resolve administratively.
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
          setPending(
            (current) => current && { ...current, needsRecovery: false }
          )
          setError(
            resentable
              ? PENDING_RESEND_COPY
              : PENDING_NOT_FOUND_COPY
          )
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
    },
    [
      clearPendingOperation,
      discardPendingAttendance,
      leaveVerificationAfterSuccess,
      refreshLatestState,
    ]
  )

  // Recovery decisions must use the freshest attendance state of this load,
  // so mirror it into a ref that recoverStatus can read synchronously.
  useEffect(() => {
    attendanceRef.current = attendance
  }, [attendance])

  useEffect(() => {
    if (pending?.needsRecovery) void recoverStatus(pending)
  }, [pending, recoverStatus])

  async function submitOperation(next: PendingOperation) {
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
        setAttendance({ eligibility: { status: caught.code }, employee: null })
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

  async function captureLocation(
    policy: PersonalLocationPolicy | null | undefined = locationPolicy
  ): Promise<LocationEvidence> {
    locationAbortRef.current?.abort()
    if (!policy?.required) {
      return { status: "unavailable" }
    }
    if (!navigator.geolocation) {
      setCurrentLocation({ status: "unavailable" })
      return { status: "unavailable" }
    }

    const context = locationContext.current
    const controller = new AbortController()
    locationAbortRef.current = controller
    setLocating(true)
    try {
      const location = await sampledPosition({
        durationMs: 15000,
        targetAccuracy: resolveMaxAccuracyMeters(policy),
        signal: controller.signal,
        onSample: (sample) => {
          if (
            context === locationContext.current &&
            !controller.signal.aborted
          ) {
            setCurrentLocation({ status: "provided", ...sample })
          }
        },
      })
      if (context === locationContext.current && !controller.signal.aborted) {
        setCurrentLocation(location)
      }
      return location
    } finally {
      if (locationAbortRef.current === controller) {
        locationAbortRef.current = null
        setLocating(false)
      }
    }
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

  async function changeCrossOutletDestination(value: string) {
    const outletId = Number(value)
    const candidate = crossOutletTargets.find(
      (target) => target.id === outletId
    )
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

      // Cross-outlet check-in requires strict verified GPS against the target outlet.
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
  }, [draft?.operation, operationState])

  function retakePhoto() {
    setPhotoBlob(null)
    setCameraError("")
    setCameraReady(false)
    setCameraMode("capture")
    setCameraAttempt((attempt) => attempt + 1)
  }

  async function capturePhoto() {
    const video = videoRef.current
    if (
      !cameraReady ||
      !video ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.videoWidth < 320 ||
      video.videoHeight < 240
    ) {
      setCameraError(
        "Kamera belum siap. Tunggu pratinjau tampil, lalu coba lagi."
      )
      return
    }

    const scale = Math.min(1, 1920 / video.videoWidth, 1920 / video.videoHeight)
    const width = Math.round(video.videoWidth * scale)
    const height = Math.round(video.videoHeight * scale)
    if (width < 320 || height < 240) {
      setCameraError("Resolusi kamera terlalu kecil untuk bukti absen.")
      return
    }

    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext("2d")
    if (!context) {
      setCameraError("Foto belum dapat diproses oleh browser.")
      return
    }
    context.drawImage(video, 0, 0, width, height)

    let captured: Blob | null = null
    for (const quality of [0.88, 0.78, 0.68, 0.58]) {
      captured = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      )
      if (captured && captured.size <= 5 * 1024 * 1024) break
    }
    if (!captured || captured.size > 5 * 1024 * 1024) {
      setCameraError("Foto tidak dapat diproses atau melebihi batas 5 MB.")
      return
    }

    stopCamera()
    setPhotoBlob(captured)
    setCameraError("")
    setCameraMode("preview")
  }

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

  async function changeCheckoutDestination(value: string) {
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
    ? Date.now() -
        (typeof pending.savedAt === "number" ? pending.savedAt : 0) >=
      PENDING_DISCARD_AFTER_MS
    : false
  const actionsUnavailable =
    loading ||
    !photoIdentity ||
    Boolean(pending) ||
    busy ||
    !stateFresh ||
    !photoStorageReady ||
    identityChangeInProgress.current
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
    ? "working"
    : todayCheckIn && todayCheckOut
      ? "finished"
      : "not-checked-in"
  const homeDisplayState =
    loading || !readyAttendance ? "unavailable" : homeActionState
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
      !identityChangeInProgress.current &&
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
    identityChangeInProgress.current ||
    (cameraMode === "capture" && !cameraError && !cameraReady) ||
    (cameraMode === "preview" && acceptedPhoto && !canSubmitVerification)
  const locationState =
    verificationAssessment?.verdict === "permission_denied"
      ? "denied"
      : verificationAssessment?.verdict === "verified_low_accuracy"
        ? "verified_low_accuracy"
        : verificationAssessment?.verdict === "low_accuracy"
          ? "weak"
          : verificationAssessment?.verdict === "outside_range"
            ? "outside"
            : verificationAssessment?.verdict === "verified"
              ? "inside"
              : "unavailable"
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

  const homePage = (
    <>
      <EmployeeChromePublisher outletContext={attendanceOutletContext} />
      <div className="employee-attendance-home flex min-w-0 flex-col gap-5 [&_[data-slot=alert-title]]:text-body [&_[data-slot=alert-title]]:font-semibold [&_[data-slot=alert-description]]:text-body [&_button]:font-semibold">
        <header className="flex min-w-0 justify-end">
          {today && (
            <p className="text-caption text-muted-foreground tabular-nums">
              <time dateTime={presentationNow.toISOString()}>
                {formatAttendanceHeaderTime(
                  presentationNow,
                  clockTimeZone ?? businessTimeZone
                )}
              </time>
            </p>
          )}
        </header>

        {readyAttendance && pending ? (
          <Alert
            className="employee-operation-pending"
            data-failure-class={preparationFailure ?? undefined}
            role="status"
          >
            <AlertTitle>
              {operationState === "preparation_failed"
                ? "Absen belum terkirim"
                : "Hasil absen belum pasti"}
            </AlertTitle>
            <AlertDescription>
              {pending.checkoutSessionId !== undefined ||
              pending.crossOutletReason !== undefined ? (
                <>
                  Outlet tujuan:{" "}
                  {readyAttendance.outlets.find(
                    (outlet) => outlet.id === pending.outletId
                  )?.name ??
                    crossOutletTargets.find(
                      (target) => target.id === pending.outletId
                    )?.name ??
                    `#${pending.outletId}`}
                  .{" "}
                </>
              ) : null}
              {/* The specific error wins so this panel is the only place
                  a pending operation is explained. */}
              {error
                ? error
                : operationState === "cleanup_failed"
                  ? "Status absen sudah diketahui, tetapi foto sementara gagal dibersihkan. Absen baru ditunda."
                  : operationState === "checking"
                    ? "Memeriksa status absen…"
                    : operationState === "pending"
                      ? "Sistem belum mengonfirmasi hasil. Jangan absen lagi dulu."
                      : operationState === "not_found"
                        ? pending.photo || pending.photoSkipped
                          ? PENDING_RESEND_COPY
                          : PENDING_NOT_FOUND_COPY
                        : "Memeriksa status absen…"}
            </AlertDescription>
            <div className="employee-pending-actions flex w-full flex-col gap-2">
              {operationState === "preparation_failed" ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() => {
                    const operation = pending
                    setPending(null)
                    if (operation) void submitOperation(operation)
                  }}
                >
                  Coba lagi
                </Button>
              ) : null}
              {operationState === "not_found" &&
              pending.location &&
              (pending.photo || pending.photoSkipped) ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() => void retrySameOperation()}
                >
                  Periksa lalu kirim ulang
                </Button>
              ) : null}
              {operationState !== "preparation_failed" ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() => void checkPendingAgain()}
                  variant="outline"
                >
                  Periksa status lagi
                </Button>
              ) : null}
              {operationState === "not_found" &&
              pending.location &&
              (pending.photo || pending.photoSkipped) &&
              pendingDiscardableByAge ? (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() => void discardStuckAttendance()}
                  variant="outline"
                >
                  Batalkan absen ini
                </Button>
              ) : null}
            </div>
          </Alert>
        ) : null}

        {readyAttendance && !openSession && !pending && (
          <div className="w-full">
            {(selectableOutlets.length > 1 || !selectedOutletId) &&
              selectableOutlets.length > 0 && (
                <FieldGroup className="w-full">
                  <Field data-disabled={busy ? true : undefined}>
                    <FieldLabel htmlFor="attendance-outlet">
                      Outlet absen
                    </FieldLabel>
                    <NativeSelect
                      disabled={busy}
                      id="attendance-outlet"
                      onChange={(event) =>
                        void changeOutlet(event.target.value)
                      }
                      value={selectedOutletId}
                    >
                      <NativeSelectOption value="" disabled>
                        Pilih Outlet
                      </NativeSelectOption>
                      {selectableOutlets.map((outlet) => (
                        <NativeSelectOption
                          key={outlet.id}
                          value={String(outlet.id)}
                        >
                          {outlet.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                </FieldGroup>
              )}
          </div>
        )}
        <EmployeeAttendanceHomeCard
          state={homeDisplayState}
          greeting={attendanceGreeting(
            accountName,
            presentationNow,
            clockTimeZone ?? businessTimeZone
          )}
          duration={homeDuration}
          checkInTime={homeCheckInTime}
          timeRange={homeTimeRange}
          canCheckIn={canCheckIn}
          canCheckOut={canCheckOut}
          onCheckIn={() => void startAttendance("check_in")}
          onCheckOut={() => void startAttendance("check_out")}
        />
        {readyAttendance && !openSession && crossOutletTargets.length > 0 && (
          <Button
            className="min-h-11 self-center text-primary"
            disabled={actionsUnavailable}
            onClick={startCrossOutletCheckIn}
            variant="ghost"
          >
            Masuk di outlet lain
          </Button>
        )}

        {identityCopy && (
          <Alert variant="destructive">
            <AlertTitle>{identityCopy.title}</AlertTitle>
            <AlertDescription>{identityCopy.description}</AlertDescription>
            {isOwner && (
              <Button
                className="mt-2 min-h-11 self-start"
                nativeButton={false}
                render={<a href="/access" />}
                variant="outline"
              >
                Atur akses karyawan
              </Button>
            )}
          </Alert>
        )}

        {/* The pending panel below already explains a pending operation;
            showing this alert too repeated the same title twice. */}
        {error &&
          !cameraOpen &&
          operationState !== "preparation_failed" &&
          !(pending && readyAttendance) && (
          <Alert variant={pending ? "default" : "destructive"}>
            <AlertTitle>
              {pending ? "Hasil absen belum pasti" : "Status absen"}
            </AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {notice && !attendanceReceipt && (
          <Alert role="status" variant="neutral">
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        {(!stateFresh ||
          (!loading && !attendance) ||
          (readyAttendance && !readyAttendance.effective_attendance)) && (
          <Button
            className="min-h-11 self-start"
            disabled={busy || Boolean(pending)}
            onClick={() => void reloadHome()}
            variant="outline"
          >
            Muat ulang status
          </Button>
        )}

        {unresolvedSession && (
          <Alert
            className="rounded-none border-0 border-l-2 border-border bg-transparent p-0 pl-3"
            variant="neutral"
          >
            <AlertTitle className="text-label">
              Sesi sebelumnya masih terbuka
            </AlertTitle>
            <AlertDescription className="text-caption">
              <div className="flex flex-col gap-1">
                <span>
                  {formatWorkDate(unresolvedSession.work_date)} ·{" "}
                  {unresolvedSession.outlet.name ??
                    "Outlet asal belum tersedia"}
                </span>
                <span>
                  {pendingCorrection
                    ? "Koreksi menunggu keputusan. Sesi tetap terbuka."
                    : "Jika masih bekerja, tekan Absen keluar. Jika sudah selesai, ajukan koreksi. Sesi tidak ditutup otomatis."}
                </span>
              </div>
            </AlertDescription>
            <Button
              className="min-h-11 justify-self-start px-0"
              nativeButton={false}
              render={
                <a
                  href={
                    pendingCorrection
                      ? `/requests#request-${pendingCorrection.id}`
                      : unresolvedCorrection &&
                          readyAttendance?.correction_options
                        ? correctionHref(
                            readyAttendance.correction_options,
                            unresolvedCorrection
                          )
                        : "/requests"
                  }
                />
              }
              variant="link"
            >
              {pendingCorrection
                ? "Lihat koreksi yang menunggu"
                : unresolvedCorrection
                  ? "Ajukan koreksi sesi sebelumnya"
                  : "Buka permintaan"}
            </Button>
          </Alert>
        )}

        {readyAttendance && (
          <>
            <EmployeeAttendanceHistory
              days={historyWeek}
              currentWorkDate={historyWorkDate}
              outletNames={outletNames}
              correctionOptions={readyAttendance.correction_options}
              activeSession={activeSessionThisWeek}
              now={presentationNow}
              summary={weekSummary}
            />

            {stateFresh &&
              locationPolicy?.required &&
              selectedOutletId &&
              (locating || currentLocation) && (
                <p className="text-caption" role="status">
                  {locating
                    ? verificationAccuracyMeters !== null
                      ? `Mencari lokasi terbaik… ±${verificationAccuracyMeters} m`
                      : "Mencari lokasi terbaik…"
                    : currentLocation?.status === "provided"
                      ? personalLocationAssessment(
                          locationPolicy,
                          currentLocation
                        ).eligible
                        ? "Lokasi terverifikasi di perangkat."
                        : "Lokasi perlu diperiksa kembali."
                      : currentLocation?.status === "permission_denied"
                        ? "Izin lokasi ditolak."
                        : null}
                </p>
              )}
            {stateFresh && locationPolicy?.required && selectedOutletId && (
              <Collapsible>
                <CollapsibleTrigger
                  render={<Button className="min-h-11" variant="outline" />}
                >
                  Detail lokasi absen
                </CollapsibleTrigger>
                <CollapsibleContent className="flex flex-col gap-3 pt-3">
                  <p className="text-label">
                    {checkoutDestination?.name ?? selectedOutlet}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    Radius yang diizinkan ·{" "}
                    {locationPolicy.radius_meters ?? "Belum tersedia"} m
                  </p>
                  <Suspense fallback={<OutletGeofenceMapFallback />}>
                    <OutletGeofenceMap
                      outletName={
                        checkoutDestination?.name ?? selectedOutlet ?? "Outlet"
                      }
                      latitude={locationPolicy.latitude ?? null}
                      longitude={locationPolicy.longitude ?? null}
                      radiusMeters={locationPolicy.radius_meters}
                      position={
                        currentLocation?.status === "provided" &&
                        currentLocation.latitude != null &&
                        currentLocation.longitude != null &&
                        currentLocation.accuracy_meters != null
                          ? {
                              latitude: currentLocation.latitude,
                              longitude: currentLocation.longitude,
                              accuracy_meters: currentLocation.accuracy_meters,
                            }
                          : null
                      }
                      onLocate={() => {
                        void captureLocation()
                      }}
                      locating={locating || busy || Boolean(pending)}
                    />
                  </Suspense>
                  <p className="text-caption" role="status">
                    {
                      personalLocationAssessment(
                        locationPolicy,
                        currentLocation
                      ).message
                    }
                  </p>
                </CollapsibleContent>
              </Collapsible>
            )}
          </>
        )}
      </div>
    </>
  )

  const verificationPage = (
    <div
      className="attendance-focus-view fixed inset-0 z-50 grid h-[100dvh] min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-canvas text-foreground [&_[data-slot=alert-title]]:text-label [&_[data-slot=alert-title]]:font-semibold [&_[data-slot=alert-description]]:text-body [&_button]:font-semibold"
      data-verification-mode="focus"
    >
      <EmployeeAttendanceVerificationHeader
        title={verificationActionLabel}
        headingRef={verificationHeadingRef}
        disabled={operationState === "sending"}
        onBack={closeCamera}
      >
        {draft?.operation === "check_in" && today ? (
          <p className="pb-2 text-center text-caption text-muted-foreground">
            Tanggal kerja ·{" "}
            <time dateTime={today}>{formatWorkDate(today)}</time>
          </p>
        ) : null}
        <p className="sr-only">
          Periksa Outlet, lokasi, dan foto sebelum mengirim absen.
        </p>
      </EmployeeAttendanceVerificationHeader>

      <main className="min-h-0 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 pt-3 pb-5 sm:px-5">
          {draft?.operation === "check_out" ? (
            <section
              aria-labelledby="verification-outlet-title"
              className="flex flex-col gap-2 py-2"
            >
              <FieldGroup className="gap-2">
                <Field data-disabled={busy || pending ? true : undefined}>
                  <FieldLabel
                    className="text-label"
                    htmlFor="checkout-destination"
                    id="verification-outlet-title"
                  >
                    Outlet tujuan keluar
                  </FieldLabel>
                  {openSession ? (
                    <section
                      aria-label="Sesi asal keluar"
                      className="flex flex-wrap gap-x-1.5 text-caption text-muted-foreground"
                    >
                      <span>
                        Tanggal kerja asal{" "}
                        <time dateTime={openSession.work_date}>
                          {formatWorkDate(openSession.work_date)}
                        </time>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Outlet asal{" "}
                        <span>
                          {openSession.outlet.name ??
                            "Outlet asal belum tersedia"}
                        </span>
                      </span>
                    </section>
                  ) : null}
                  <NativeSelect
                    disabled={Boolean(pending) || busy}
                    id="checkout-destination"
                    onChange={(event) =>
                      void changeCheckoutDestination(event.target.value)
                    }
                    value={selectedOutletId}
                  >
                    <NativeSelectOption value="" disabled>
                      Pilih Outlet tujuan keluar
                    </NativeSelectOption>
                    {checkoutDestinations.map((destination) => (
                      <NativeSelectOption
                        key={destination.id}
                        value={String(destination.id)}
                      >
                        {destination.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {error && verificationStage === "destination" && (
                  <p className="text-body text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </FieldGroup>
            </section>
          ) : draft?.crossOutlet ? (
            <section
              aria-labelledby="verification-cross-outlet-title"
              className="flex flex-col gap-2 py-2"
            >
              <FieldGroup className="gap-4">
                <Field data-disabled={busy || pending ? true : undefined}>
                  <FieldLabel
                    className="text-label"
                    htmlFor="cross-outlet-destination"
                    id="verification-cross-outlet-title"
                  >
                    Outlet tujuan
                  </FieldLabel>
                  {crossOutletOriginName ? (
                    <section
                      aria-label="Outlet asal"
                      className="flex flex-wrap gap-x-1 text-caption text-muted-foreground"
                    >
                      <span>Outlet asal ·</span>
                      <span>{crossOutletOriginName}</span>
                    </section>
                  ) : null}
                  <NativeSelect
                    disabled={Boolean(pending) || busy}
                    id="cross-outlet-destination"
                    onChange={(event) =>
                      void changeCrossOutletDestination(event.target.value)
                    }
                    value={selectedCrossOutletId}
                  >
                    <NativeSelectOption value="" disabled>
                      Pilih Outlet tujuan
                    </NativeSelectOption>
                    {crossOutletTargets.map((target) => (
                      <NativeSelectOption
                        key={target.id}
                        value={String(target.id)}
                      >
                        {target.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>

                <Field data-disabled={busy || pending ? true : undefined}>
                  <FieldLabel id="cross-outlet-reason-label">
                    Alasan masuk di outlet lain
                  </FieldLabel>
                  <ToggleGroup
                    aria-labelledby="cross-outlet-reason-label"
                    className="w-full flex-wrap"
                    disabled={Boolean(pending) || busy}
                    onValueChange={(values) => {
                      const next = values[0] as CrossOutletReason | undefined
                      if (next) {
                        setCrossOutletReason(next)
                        setDraft((current) =>
                          current
                            ? { ...current, crossOutletReason: next }
                            : current
                        )
                      }
                    }}
                    value={crossOutletReason ? [crossOutletReason] : []}
                  >
                    {CROSS_OUTLET_REASON_OPTIONS.map((option) => (
                      <ToggleGroupItem
                        className="min-h-11 rounded-md aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-secondary-foreground"
                        key={option.value}
                        value={option.value}
                        variant="outline"
                      >
                        {option.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Field>

                {crossOutletReason === "lainnya" && (
                  <Field
                    data-disabled={busy || pending ? true : undefined}
                    data-invalid={
                      crossOutletNoteMissing || crossOutletNoteTooLong
                        ? true
                        : undefined
                    }
                  >
                    <FieldLabel htmlFor="cross-outlet-note">
                      Catatan alasan
                    </FieldLabel>
                    <Textarea
                      aria-invalid={
                        crossOutletNoteMissing || crossOutletNoteTooLong
                          ? true
                          : undefined
                      }
                      disabled={Boolean(pending) || busy}
                      id="cross-outlet-note"
                      maxLength={200}
                      onChange={(event) => {
                        const nextNote = event.target.value
                        setCrossOutletNote(nextNote)
                        setDraft((current) =>
                          current
                            ? { ...current, crossOutletNote: nextNote }
                            : current
                        )
                      }}
                      placeholder="Contoh: Menggantikan shift rekan yang sakit"
                      value={crossOutletNote}
                    />
                    <FieldDescription>
                      {crossOutletNoteMissing
                        ? "Wajib diisi jika memilih alasan Lainnya."
                        : crossOutletNoteTooLong
                          ? `Maksimal 200 karakter (${trimmedCrossOutletNote.length}/200).`
                          : `${trimmedCrossOutletNote.length}/200 karakter`}
                    </FieldDescription>
                  </Field>
                )}

                {error && verificationStage === "destination" && (
                  <p className="text-body text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </FieldGroup>
            </section>
          ) : null}

          <Card
            aria-labelledby="verification-photo-title"
            className="border-border/70"
            role="region"
            size="sm"
          >
            <CardHeader>
              <CardTitle
                className="flex items-center gap-2"
                id="verification-photo-title"
              >
                <HugeiconsIcon aria-hidden="true" icon={Camera01Icon} />
                Foto
              </CardTitle>
              <CardAction>
                <Badge variant={photoStatusBadge.variant}>
                  {photoStatusBadge.label}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3 text-center">
              {cameraError ? (
                <Alert
                  className="w-full rounded-none border-0 border-l-2 bg-transparent p-0 pl-3 text-left shadow-none"
                  variant="destructive"
                >
                  <AlertTitle>Kamera belum siap</AlertTitle>
                  <AlertDescription>{cameraError}</AlertDescription>
                </Alert>
              ) : null}

              {verificationStage === "destination" ? (
                <p className="text-body" role="status">
                  {draft?.crossOutlet
                    ? "Pilih Outlet tujuan untuk melanjutkan."
                    : "Pilih Outlet tujuan checkout untuk melanjutkan."}
                </p>
              ) : verificationStage === "location" ? (
                <p className="text-body" role="status">
                  Kamera dibuka setelah lokasi lolos pemeriksaan.
                </p>
              ) : cameraMode === "preview" && photoUrl ? (
                <img
                  alt="Pratinjau foto bukti absen"
                  className="mx-auto aspect-[3/4] max-h-[45dvh] w-full max-w-md rounded-md bg-black object-contain"
                  src={photoUrl}
                />
              ) : cameraMode === "capture" && !cameraError ? (
                <div className="relative w-full max-w-md">
                  <video
                    aria-label="Pratinjau kamera karyawan"
                    aria-busy={!cameraReady && !cameraError}
                    autoPlay
                    className="mx-auto aspect-[3/4] max-h-[45dvh] w-full rounded-md bg-black object-cover"
                    muted
                    onCanPlay={updateCameraReadiness}
                    onLoadedData={updateCameraReadiness}
                    onPlaying={updateCameraReadiness}
                    playsInline
                    ref={videoRef}
                  />
                  {!cameraReady && !cameraError ? (
                    <div
                      className="absolute inset-0 grid place-items-center rounded-md bg-black/60 text-center text-white"
                      role="status"
                    >
                      Menyiapkan kamera…
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card
            aria-labelledby="verification-location-title"
            className="border-border/70"
            role="region"
            size="sm"
          >
            <CardHeader>
              <CardTitle
                className="flex items-center gap-2"
                id="verification-location-title"
              >
                <HugeiconsIcon aria-hidden="true" icon={Location01Icon} />
                Lokasi
              </CardTitle>
              <CardAction>
                <Badge
                  className="max-w-full whitespace-normal text-center"
                  variant={locationStatusBadge.variant}
                >
                  {locationStatusBadge.label}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-body" role="status">
                {locating
                  ? verificationAccuracyMeters !== null
                    ? `Mencari lokasi terbaik… ±${verificationAccuracyMeters} m`
                    : "Mencari lokasi terbaik…"
                  : locationState === "inside"
                    ? `Lokasi berada di area absen (${verificationDistanceMeters} m; akurasi ±${verificationAccuracyMeters} m).`
                    : locationState === "verified_low_accuracy"
                      ? `Sinyal lokasi lemah (akurasi ±${verificationAccuracyMeters} m, jarak ${verificationDistanceMeters} m). Foto wajib diambil dan catatan akan ditinjau.`
                      : locationState === "outside"
                        ? draft?.crossOutlet
                          ? `Lokasi Anda belum berada di radius Outlet tujuan (${verificationDistanceMeters} m). Datang ke Outlet tujuan, lalu ulangi absen.`
                          : `Lokasi di luar area absen (${verificationDistanceMeters} m). Datang ke Outlet, lalu kembali dan ulangi absen.`
                        : locationState === "weak"
                          ? `Sinyal lokasi terlalu lemah (akurasi ±${verificationAccuracyMeters} m). Pindah dekat pintu atau jendela, lalu ulangi absen.`
                          : locationState === "denied"
                            ? "Izin lokasi ditolak. Izinkan di setelan perangkat, lalu kembali dan ulangi absen."
                            : verificationStage === "destination"
                              ? draft?.crossOutlet
                                ? "Pilih Outlet tujuan."
                                : "Pilih Outlet tujuan keluar."
                              : locationPolicy
                                ? locationError ||
                                  "Lokasi belum tersedia. Aktifkan izin lokasi, lalu kembali dan ulangi absen."
                                : "Outlet tujuan belum dapat diperiksa."}
              </p>
              <div className="grid grid-cols-2 gap-3 text-body">
                <p>
                  <span className="block text-caption">Jarak ke Outlet</span>
                  {verificationDistanceMeters == null
                    ? "Belum tersedia"
                    : `${verificationDistanceMeters} m`}
                </p>
                <p>
                  <span className="block text-caption">Akurasi</span>
                  {verificationAccuracyMeters == null
                    ? "Belum tersedia"
                    : `±${verificationAccuracyMeters} m`}
                </p>
              </div>
              <Suspense fallback={<OutletGeofenceMapFallback />}>
                <OutletGeofenceMap
                  outletName={verificationOutletName ?? "Outlet"}
                  latitude={locationPolicy?.latitude ?? null}
                  longitude={locationPolicy?.longitude ?? null}
                  radiusMeters={locationPolicy?.radius_meters ?? null}
                  description="Lingkaran ungu: area absen · titik biru: lokasi Anda."
                  compact
                  position={
                    verificationLocation?.status === "provided" &&
                    verificationLocation.latitude != null &&
                    verificationLocation.longitude != null &&
                    verificationLocation.accuracy_meters != null
                      ? {
                          latitude: verificationLocation.latitude,
                          longitude: verificationLocation.longitude,
                          accuracy_meters: verificationLocation.accuracy_meters,
                        }
                      : null
                  }
                  locating={locating || busy || Boolean(pending)}
                />
              </Suspense>
            </CardContent>
          </Card>
        </div>
      </main>

      <footer
        aria-busy={busy}
        className="shrink-0 border-t border-border bg-surface px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-5"
      >
        <div className="mx-auto w-full max-w-2xl">
          {showRetakeAction ? (
            <div className="flex w-full items-center gap-2">
              <Button
                className="min-h-12 shrink-0 px-5"
                disabled={busy}
                onClick={retakePhoto}
                variant="outline"
              >
                Ulangi
              </Button>
              <Button
                className="min-h-12 w-full flex-1 whitespace-normal"
                disabled={verificationPrimaryActionDisabled}
                onClick={handleVerificationPrimaryAction}
              >
                {verificationSubmitLabel}
              </Button>
            </div>
          ) : (
            <Button
              className="min-h-12 w-full whitespace-normal"
              disabled={verificationPrimaryActionDisabled}
              onClick={handleVerificationPrimaryAction}
            >
              {verificationSubmitLabel}
            </Button>
          )}
          {canSkipOptionalPhoto && !cameraError ? (
            <Button
              className="mt-1 w-full"
              onClick={submitVerifiedAttendance}
              variant="link"
            >
              Lewati foto
            </Button>
          ) : null}
        </div>
      </footer>
    </div>
  )

  const successPage = attendanceReceipt ? (
    <>
      <EmployeeChromePublisher outletContext={attendanceOutletContext} />
      <section
        aria-labelledby="attendance-receipt-title"
        className="flex min-h-[65svh] flex-col items-center justify-center gap-5 text-center"
        role="status"
      >
        <span
          aria-hidden="true"
          className="grid size-12 place-items-center rounded-full bg-success-soft text-success-strong"
        >
          <HugeiconsIcon icon={Tick02Icon} />
        </span>
        <h1
          className="text-display font-semibold"
          id="attendance-receipt-title"
        >
          Absen{" "}
          {attendanceReceipt.operation === "check_in" ? "masuk" : "keluar"}{" "}
          tercatat
        </h1>
        <time className="text-subtitle tabular-nums">
          {attendanceReceipt.time ?? "--.--"}
        </time>
        {attendanceReceipt.operation === "check_out" &&
        attendanceReceipt.totalDuration ? (
          <p className="text-body">
            Total hari ini {attendanceReceipt.totalDuration}
          </p>
        ) : null}
        <p className="sr-only">{notice}</p>
        <Button
          className="min-h-11"
          onClick={() => {
            setAttendanceReceipt(null)
            setNotice("")
          }}
        >
          Kembali ke beranda
        </Button>
      </section>
    </>
  ) : null

  return attendanceReceipt ? (
    successPage
  ) : (
    <>
      <div aria-hidden={cameraOpen} hidden={cameraOpen} inert={cameraOpen}>
        {homePage}
      </div>
      {cameraOpen ? verificationPage : null}
    </>
  )
}

function attendanceReceiptFrom(
  result: OperationResult,
  operation: AttendanceOperation
): AttendanceReceipt {
  const recordedAt =
    result.event?.recorded_at ??
    (operation === "check_in"
      ? result.session?.check_in_at
      : result.session?.check_out_at) ??
    result.server_time
  return {
    operation,
    time: formatLocalClockTime(recordedAt ?? null, result.session?.timezone),
    totalDuration:
      operation === "check_out" &&
      result.session?.check_in_at &&
      result.session.check_out_at
        ? (() => {
            const minutes = attendanceDurationMinutes(
              result.session.check_in_at,
              result.session.check_out_at
            )
            return minutes === null ? null : formatAttendanceDuration(minutes)
          })()
        : null,
  }
}

function formatLocalClockTime(
  value: string | null,
  timezone: string | null | undefined
): string | null {
  if (!value) return null
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      timeZone: timezone || undefined,
    }).formatToParts(new Date(value))
    const hour = parts.find((part) => part.type === "hour")?.value
    const minute = parts.find((part) => part.type === "minute")?.value
    return hour && minute ? `${hour}.${minute}` : null
  } catch {
    return null
  }
}

function eligibleCheckoutDestination(
  state: AttendanceState,
  employeeId: number,
  sessionId: number,
  outletId: number
): CheckoutDestination | null {
  if (!state.employee || state.employee.id !== employeeId) return null
  const destination = state.checkout_destination
  if (
    state.active_session?.id !== sessionId ||
    destination?.id !== outletId ||
    !destination.mode_allowed ||
    !destination.personal_location.geofence_configured
  )
    return null
  return destination
}

async function loadAttendanceHome(
  outletId?: number,
  checkout = false
): Promise<AttendanceHome> {
  const query = outletId
    ? `?${checkout ? "checkout_outlet_id" : "outlet_id"}=${outletId}`
    : ""
  const attendance = await apiRequest<AttendanceState>(`/attendance/me${query}`)
  if (!attendance.employee) {
    return {
      attendance,
      selectedOutletId: "",
      selectableOutlets: [],
      crossOutletTargets: [],
      checkoutDestinations: [],
    }
  }
  if (attendance.active_session) {
    const activeSessionId = attendance.active_session.id
    if (checkout && outletId !== undefined) {
      const destination = eligibleCheckoutDestination(
        attendance,
        attendance.employee.id,
        activeSessionId,
        outletId
      )
      return {
        attendance,
        selectedOutletId: destination ? String(destination.id) : "",
        selectableOutlets: attendance.outlets,
        crossOutletTargets: [],
        checkoutDestinations: destination ? [destination] : [],
      }
    }

    const candidateOutlets =
      attendance.checkout_destination &&
      !attendance.outlets.some(
        (outlet) => outlet.id === attendance.checkout_destination?.id
      )
        ? [
            ...attendance.outlets,
            {
              id: attendance.checkout_destination.id,
              name: attendance.checkout_destination.name,
            },
          ]
        : attendance.outlets
    const previews = await Promise.all(
      candidateOutlets.map(async (outlet) => {
        if (attendance.checkout_destination?.id === outlet.id) {
          return { outlet, state: attendance }
        }
        try {
          return {
            outlet,
            state: await apiRequest<AttendanceState>(
              `/attendance/me?checkout_outlet_id=${outlet.id}`
            ),
          }
        } catch (caught) {
          if (caught instanceof ApiError && caught.status === 403) {
            return { outlet, state: null }
          }
          throw caught
        }
      })
    )
    const changed = previews.find(
      ({ state }) =>
        state &&
        (!state.employee ||
          state.employee.id !== attendance.employee.id ||
          state.active_session?.id !== activeSessionId)
    )
    if (changed?.state) {
      return {
        attendance: changed.state,
        selectedOutletId: "",
        selectableOutlets: changed.state.employee ? changed.state.outlets : [],
        crossOutletTargets: [],
        checkoutDestinations: [],
      }
    }
    const checkoutDestinations = previews.flatMap(({ outlet, state }) => {
      const destination = state
        ? eligibleCheckoutDestination(
            state,
            attendance.employee.id,
            activeSessionId,
            outlet.id
          )
        : null
      return destination ? [destination] : []
    })
    return {
      attendance,
      selectedOutletId: "",
      selectableOutlets: attendance.outlets,
      crossOutletTargets: [],
      checkoutDestinations,
    }
  }
  const previews = await Promise.all(
    attendance.outlets.map((outlet) =>
      outlet.id === attendance.selected_outlet_id
        ? attendance
        : apiRequest<AttendanceState>(`/attendance/me?outlet_id=${outlet.id}`)
    )
  )
  const changed = previews.find(
    (preview) =>
      !preview.employee ||
      preview.employee.id !== attendance.employee.id ||
      preview.active_session
  )
  if (changed) {
    return {
      attendance: changed,
      selectedOutletId: "",
      selectableOutlets: changed.employee ? changed.outlets : [],
      crossOutletTargets: [],
      checkoutDestinations: [],
    }
  }
  const eligible = previews.filter(
    (preview): preview is AttendanceReady =>
      preview.employee !== null &&
      preview.employee.id === attendance.employee.id &&
      !preview.active_session &&
      preview.allowed_next_operation === "check_in"
  )
  const scheduled = eligible.filter(
    (preview) =>
      preview.schedule?.status === "scheduled" &&
      preview.schedule.outlet?.id === preview.selected_outlet_id &&
      !preview.schedule.conflicts.includes("contradictory_schedule_rules")
  )
  const chosen = outletId
    ? eligible.find((preview) => preview.selected_outlet_id === outletId)
    : eligible.length === 1
      ? eligible[0]
      : scheduled.length === 1
        ? scheduled[0]
        : undefined
  return {
    attendance: chosen ?? attendance,
    selectedOutletId: chosen?.selected_outlet_id
      ? String(chosen.selected_outlet_id)
      : "",
    selectableOutlets: attendance.outlets.filter((outlet) =>
      eligible.some((preview) => preview.selected_outlet_id === outlet.id)
    ),
    crossOutletTargets:
      chosen?.cross_outlet_targets ?? attendance.cross_outlet_targets ?? [],
    checkoutDestinations: [],
  }
}

function checkoutSelectionFor(
  operation: PendingOperation
): CheckoutSelection | undefined {
  if (operation.operation !== "check_out") return undefined
  return {
    outletId:
      operation.checkoutSessionId === undefined ? null : operation.outletId,
    sessionId: operation.checkoutSessionId ?? null,
    employeeId: operation.employeeId,
  }
}

function samePhotoIdentity(
  left: AttendancePhotoIdentity,
  right: AttendancePhotoIdentity
): boolean {
  return (
    left.userId === right.userId &&
    left.tenantId === right.tenantId &&
    left.employeeId === right.employeeId
  )
}
