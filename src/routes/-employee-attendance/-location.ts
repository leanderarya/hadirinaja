import {
  distanceMeters,
  MIN_GEOFENCE_METERS,
  validCoordinates,
} from "@/lib/geofence"
import type {
  LocationEvidence,
  PersonalLocationPolicy,
  PersonalLocationVerdict,
} from "./-types"

export const HARD_MAX_ACCURACY_METERS = 150
export const DEFAULT_MAX_ACCURACY_METERS = 50
export const MIN_MAX_ACCURACY_METERS = 10

export function resolveMaxAccuracyMeters(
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

export function personalLocationAssessment(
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
      message: "Lokasi Anda belum tersedia. Perbarui lokasi sebelum absen.",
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
