import type { ApiError } from "@/lib/api"
import {
  type CorrectionOption,
  type CorrectionType,
  correctionTypeLabel,
} from "@/lib/attendance-correction-navigation"

export const REQUEST_FORM_STEPS = [
  "pilih",
  "izin",
  "lembur",
  "koreksi",
  "tukar",
] as const

export type BuatStep = (typeof REQUEST_FORM_STEPS)[number]

export type ShiftSummary = {
  name: string | null
  start_time: string
  end_time: string
  crosses_midnight: boolean
}

export type RequestType =
  | "leave"
  | "overtime"
  | "attendance_correction"
  | "attendance_review"

export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled"

export type RequestRecord = {
  id: number
  type: RequestType
  status: RequestStatus
  reversed?: boolean
  employee?: { id: number; name?: string | null }
  outlet?: { id: number; name: string } | null
  work_date: string | null
  starts_on: string | null
  ends_on: string | null
  reason: string | null
  details: Record<string, unknown>
  classification: string | null
  correction?: {
    original_values: Record<string, unknown>
    proposed_values: Record<string, unknown>
  } | null
  decision_history: Array<{
    action: string
    reason: string | null
    actor_user_id: number
    acted_at: string
  }>
}

export type ShiftChangeStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "cancelled"
  | "expired"

export type ShiftChangeRecord = {
  id: number
  kind: "swap" | "replacement"
  status: ShiftChangeStatus
  outlet_id?: number
  requester_id: number
  recipient_id: number
  requester_name: string | null
  recipient_name: string | null
  outlet_name: string | null
  source_date: string | null
  target_date: string | null
  source_shift: ShiftSummary | null
  target_shift: ShiftSummary | null
  reason: string
  expires_at?: string
}

export function pageTitleForStep(
  step: BuatStep | undefined,
  isCorrectionLink: boolean
): string {
  if (isCorrectionLink || step === "koreksi") return "Ajukan koreksi absen"
  if (step === "pilih") return "Ajukan permintaan"
  if (step === "izin") return "Ajukan izin, sakit, atau cuti"
  if (step === "lembur") return "Ajukan lembur"
  if (step === "tukar") return "Ajukan tukar shift"
  return "Permintaan"
}

export function localDate(daysAgo = 0): string {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

export function jakartaDate(nowMs = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(nowMs))
}

export function shiftDate(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function mondayOf(value: string): string {
  const parsed = parseIsoWorkDate(value)
  if (!parsed) return value
  const dayOfWeek = (parsed.getUTCDay() + 6) % 7
  parsed.setUTCDate(parsed.getUTCDate() - dayOfWeek)
  return parsed.toISOString().slice(0, 10)
}

export function parseIsoWorkDate(
  value: string | null | undefined
): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.valueOf())) return null
  return date.toISOString().slice(0, 10) === value ? date : null
}

function formatDateParts(date: Date): {
  weekday: string
  day: string
  month: string
} {
  const parts = new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).formatToParts(date)
  return {
    weekday: parts.find((part) => part.type === "weekday")?.value ?? "",
    day: parts.find((part) => part.type === "day")?.value ?? "",
    month: parts.find((part) => part.type === "month")?.value ?? "",
  }
}

export function formatShortDate(value: string | null | undefined): string {
  const date = parseIsoWorkDate(value)
  if (!date) return value ?? "-"
  const { weekday, day, month } = formatDateParts(date)
  return `${weekday} ${day} ${month}`.trim()
}

export function formatShortWeekday(value: string | null | undefined): string {
  const date = parseIsoWorkDate(value)
  if (!date) return ""
  return formatDateParts(date).weekday
}

export function formatDateRange(
  startsOn: string | null,
  endsOn: string | null
): string {
  if (startsOn && (!endsOn || startsOn === endsOn)) {
    return formatShortDate(startsOn)
  }
  const start = parseIsoWorkDate(startsOn)
  const end = parseIsoWorkDate(endsOn)
  if (start && end) {
    const monthFmt = new Intl.DateTimeFormat("id-ID", {
      month: "short",
      timeZone: "UTC",
    })
    if (
      start.getUTCFullYear() === end.getUTCFullYear() &&
      start.getUTCMonth() === end.getUTCMonth()
    ) {
      return `${start.getUTCDate()}\u2013${end.getUTCDate()} ${monthFmt.format(end)}`
    }
    if (start.getUTCFullYear() === end.getUTCFullYear()) {
      return `${start.getUTCDate()} ${monthFmt.format(start)}\u2013${end.getUTCDate()} ${monthFmt.format(end)}`
    }
    return `${start.getUTCDate()} ${monthFmt.format(start)} ${start.getUTCFullYear()}\u2013${end.getUTCDate()} ${monthFmt.format(end)} ${end.getUTCFullYear()}`
  }
  return formatShortDate(startsOn ?? endsOn)
}

export function formatRequestDate(request: RequestRecord): string {
  if (request.work_date) return formatShortDate(request.work_date)
  return formatDateRange(request.starts_on, request.ends_on)
}

export function formatShiftClock(time: string | null | undefined): string {
  if (!time) return "--.--"
  const hhmm = time.slice(0, 5)
  return hhmm.replace(":", ".")
}

export function formatShiftRange(
  shift: ShiftSummary | null,
  sourceDate?: string | null
): string {
  if (!shift) return ""
  const range = `${formatShiftClock(shift.start_time)}\u2013${formatShiftClock(shift.end_time)}`
  if (!shift.crosses_midnight) return range
  if (sourceDate) {
    const nextDay = formatShortWeekday(shiftDate(sourceDate, 1))
    if (nextDay) return `${range}, selesai ${nextDay}`
  }
  return `${range} (+1 hari)`
}

export function formatTimeInZone(
  isoValue: string | null | undefined,
  timezone?: string | null
): string {
  if (!isoValue) return "Belum tercatat"
  const date = new Date(isoValue)
  if (Number.isNaN(date.valueOf())) return "Belum tercatat"
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      ...(timezone ? { timeZone: timezone } : {}),
    })
      .format(date)
      .replace(":", ".")
  } catch {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(date)
      .replace(":", ".")
  }
}

export function formatInstant(
  value: string | null | undefined,
  timezone?: string | null
): string {
  if (!value) return "Tidak tercatat"
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return "Tidak tercatat"
  try {
    const parts = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      ...(timezone ? { timeZone: timezone } : {}),
    }).formatToParts(date)
    const day = parts.find((p) => p.type === "day")?.value ?? ""
    const month = parts.find((p) => p.type === "month")?.value ?? ""
    const hour = parts.find((p) => p.type === "hour")?.value ?? ""
    const minute = parts.find((p) => p.type === "minute")?.value ?? ""
    return `${day} ${month}, ${hour}.${minute}`
  } catch {
    return value
  }
}

export function categoryLabel(category: string): string {
  return (
    (
      { permission: "Izin", sick: "Sakit", annual: "Cuti" } as Record<
        string,
        string
      >
    )[category] ?? category
  )
}

export function attendanceRequestTitle(request: RequestRecord): string {
  if (
    request.details.correction_target === "reconstruction" ||
    request.type === "attendance_correction"
  ) {
    return "Koreksi absen"
  }
  if (request.type === "overtime") return "Lembur"
  if (request.type === "attendance_review") return "Tinjauan absen"
  return categoryLabel(String(request.details.category ?? "permission"))
}

export function shiftChangeTitle(
  row: ShiftChangeRecord,
  viewerEmployeeId: number | null
): string {
  if (row.kind === "replacement") {
    if (viewerEmployeeId !== null && row.recipient_id === viewerEmployeeId) {
      return `Gantikan shift ${row.requester_name ?? "rekan"}`
    }
    return "Minta pengganti"
  }
  if (viewerEmployeeId !== null && row.recipient_id === viewerEmployeeId) {
    return `Tukar shift dengan ${row.requester_name ?? "rekan"}`
  }
  if (viewerEmployeeId !== null && row.requester_id === viewerEmployeeId) {
    return `Tukar shift dengan ${row.recipient_name ?? "rekan"}`
  }
  return "Tukar shift"
}

export function attendanceStatusLabel(request: RequestRecord): string {
  if (request.reversed) return "Koreksi dibatalkan pengelola"
  if (request.status === "pending") {
    return request.type === "attendance_review"
      ? "Menunggu tinjauan"
      : "Menunggu persetujuan"
  }
  return {
    approved: "Disetujui",
    rejected: "Ditolak",
    cancelled: "Dibatalkan",
  }[request.status]
}

export function shiftChangeStatusLabel(
  row: ShiftChangeRecord,
  effectiveStatus: ShiftChangeStatus,
  viewerEmployeeId: number | null
): string {
  if (effectiveStatus === "pending") {
    if (viewerEmployeeId !== null && row.requester_id === viewerEmployeeId) {
      return `Menunggu jawaban ${row.recipient_name ?? "penerima"}`
    }
    if (viewerEmployeeId !== null && row.recipient_id === viewerEmployeeId) {
      return "Menunggu jawaban Anda"
    }
    return `Menunggu jawaban ${row.recipient_name ?? "penerima"}`
  }
  return {
    accepted: "Diterima",
    rejected: "Ditolak",
    cancelled: "Dibatalkan",
    expired: "Kedaluwarsa",
  }[effectiveStatus]
}

export function requestCorrectionTypeLabel(kind: CorrectionType): string {
  return kind === "missing_checkout"
    ? "Absen keluar terlewat"
    : correctionTypeLabel(kind)
}

export function correctionAvailabilityLabel(
  option: CorrectionOption,
  evaluatedAt?: string
): string {
  if (option.can_start) return "Dapat diajukan"
  if (option.deadline.owner_required) return "Memerlukan persetujuan Owner"
  const evaluated = evaluatedAt ? Date.parse(evaluatedAt) : Number.NaN
  const deadline = Date.parse(option.deadline.exclusive_at)
  if (
    Number.isFinite(evaluated) &&
    Number.isFinite(deadline) &&
    evaluated >= deadline
  ) {
    return "Batas waktu terlewati"
  }
  return "Tidak dapat diajukan"
}

export function decisionLabel(action: string): string {
  return (
    (
      {
        approved: "Disetujui",
        rejected: "Ditolak",
        cancelled: "Dibatalkan",
        routine_applied: "Koreksi rutin diterapkan",
        reversed: "Koreksi dibatalkan pengelola",
        review_accepted: "Tinjauan diterima",
        review_rejected: "Tinjauan ditolak",
      } as Record<string, string>
    )[action] ?? action
  )
}

export function requestErrorMessage(error: ApiError): string {
  if (error.code === "employee_link_required") {
    return "Akun ini belum terhubung ke identitas karyawan untuk mengajukan permintaan."
  }
  if (error.code === "employee_role_required") {
    return "Peran Karyawan diperlukan untuk mengajukan permintaan."
  }
  if (error.status >= 500) {
    return "Sistem sedang mengalami gangguan. Pengajuan belum dipastikan. Periksa riwayat sebelum mencoba lagi."
  }
  if (error.status === 403) {
    return "Akses untuk tindakan ini tidak tersedia pada organisasi aktif. Periksa keanggotaan atau minta bantuan Owner."
  }
  if (error.status === 404) {
    return "Permintaan atau data terkait tidak ditemukan atau tidak dapat diakses."
  }
  if (error.status === 409) {
    return error.message && error.message !== "Permintaan tidak dapat diproses."
      ? error.message
      : "Status permintaan berubah. Daftar dimuat ulang."
  }
  if (error.status === 422) {
    const fieldLabels: Record<string, string> = {
      type: "jenis permintaan",
      category: "kategori",
      starts_on: "tanggal mulai",
      ends_on: "tanggal selesai",
      work_date: "tanggal kerja",
      starts_at: "jam mulai",
      ends_at: "jam selesai",
      attendance_session_id: "absen",
      effective_check_in_at: "jam masuk",
      effective_check_out_at: "jam keluar",
      effective_work_date: "tanggal kerja",
      effective_outlet_id: "outlet",
      reason: "alasan",
      recipient_id: "rekan",
      target_entry_id: "shift rekan",
      source_entry_id: "shift saya",
      idempotency_key: "permintaan",
    }
    const first = Object.entries(error.errors ?? {}).find(
      ([field, messages]) => fieldLabels[field] && messages.length > 0
    )
    if (first) {
      const [field, messages] = first
      const msg = messages[0]
      if (/^(the|this|must|has|is|was)\b/i.test(msg)) {
        return `Periksa ${fieldLabels[field]}; format atau nilainya belum sesuai.`
      }
      return msg
    }
    return "Data belum sesuai. Periksa kembali isian Anda."
  }
  return error.message || "Permintaan belum dapat diproses. Coba kembali."
}

export function extractApiFieldErrors(
  errors: Record<string, string[]> | undefined,
  fieldMap: Record<string, string>
): Record<string, string> {
  if (!errors) return {}
  const result: Record<string, string> = {}
  for (const [apiField, messages] of Object.entries(errors)) {
    const localField = fieldMap[apiField]
    if (localField && messages.length > 0 && !result[localField]) {
      result[localField] = messages[0]
    }
  }
  return result
}
