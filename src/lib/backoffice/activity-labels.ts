import type { ActivityContext } from "@/routes/dev-backoffice-lainnya/-types"

/** A raw audit row's identifying tuple: source, subject, and action enums. */
export type ActivityLabelInput = {
  source_type: string
  action: string
  resource_type?: string | null
  context?: ActivityContext | null
}

const REQUEST_TYPE: Record<string, string> = {
  leave: "izin",
  overtime: "lembur",
  attendance_correction: "koreksi presensi",
  attendance_review: "tinjauan presensi",
}

const REQUEST_STATUS: Record<string, string> = {
  pending: "menunggu",
  approved: "disetujui",
  rejected: "ditolak",
  cancelled: "dibatalkan",
}

const DECISION: Record<string, string> = {
  approved: "disetujui",
  rejected: "ditolak",
  cancelled: "dibatalkan",
  routine_applied: "diterapkan otomatis",
  review_accepted: "tinjauan diterima",
  review_rejected: "tinjauan ditolak",
  finalized: "difinalisasi",
}

const FINALIZATION_OUTCOME: Record<string, string> = {
  present: "hadir",
  leave: "izin",
  sick: "sakit",
  permission: "izin khusus",
  absence: "tanpa keterangan",
  exceptional_attendance: "kehadiran khusus",
}

const MANAGEMENT_SUBJECT: Record<string, string> = {
  membership: "akses karyawan",
  employee: "karyawan",
  access_invitation: "undangan",
  business_unit: "unit usaha",
  outlet: "Outlet",
  kiosk_device: "perangkat kiosk",
  kiosk_pairing: "kode pemasangan kiosk",
  attendance_correction: "koreksi presensi",
  password_reset: "kata sandi",
  tenant_policy: "kebijakan presensi",
  outlet_policy: "aturan Outlet",
  weekly_schedule_rule: "jadwal karyawan",
  shift_template_version: "template shift",
  schedule_week: "jadwal mingguan",
  shift_change_request: "tukar shift",
  user: "akses karyawan",
}

/**
 * Full-sentence actions beat the subject/verb pair: these carry business meaning
 * that the enum pair cannot express.
 */
const MANAGEMENT_SENTENCE: Record<string, string> = {
  email_change_link_issued: "Tautan ubah email dibuat",
  email_change_completed: "Email masuk diubah",
  owner_administrative_correction_applied:
    "Koreksi presensi oleh Owner diterapkan",
  owner_administrative_reconstruction_applied:
    "Rekonstruksi presensi oleh Owner diterapkan",
}

const MANAGEMENT_ACTION: Record<string, string> = {
  created: "dibuat",
  updated: "diperbarui",
  deleted: "dihapus",
  role_changed: "peran diubah",
  reactivated: "diaktifkan kembali",
  deactivated: "dinonaktifkan",
  revoked: "dicabut",
  outlet_scope_updated: "cakupan Outlet diubah",
  employee_linked: "profil karyawan ditautkan",
  employee_unlinked: "tautan profil karyawan dilepas",
  canceled: "dibatalkan",
  recipient_replaced: "penerima diganti",
  reissued: "diterbitkan ulang",
  accepted: "diterima",
}

const REPORT_TYPE: Record<string, string> = {
  attendance_detail_csv: "rekap",
}

const ASSIGNMENT_TYPE: Record<string, string> = {
  primary: "Penempatan utama",
  temporary: "Penempatan sementara",
}

const SCHEDULE_RESOURCE: Record<string, string> = {
  outlet_policy: "aturan absen Outlet",
  tenant_policy: "kebijakan presensi",
  weekly_schedule_rule: "jadwal karyawan",
  schedule_exception: "pengecualian tanggal",
  schedule_week: "jadwal mingguan",
  outlet_calendar: "kalender Outlet",
  outlet_calendar_version: "kalender Outlet",
  calendar_exception: "status tanggal",
  outlet_calendar_exception: "status tanggal",
  holiday_reference: "referensi libur",
  shift_template_version: "template shift",
  shift_change_request: "tukar shift",
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
]

/** The sentinel end date means "no end". */
const OPEN_ENDED = "9999-12-31"

/** "2026-01-01" → "1 Jan 2026"; unknown shapes pass through unchanged. */
export function labelDate(value: string | null | undefined): string {
  if (!value) return "—"
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return value
  const [, year, month, day] = match
  const monthName = MONTHS[Number(month) - 1]
  if (!monthName) return value
  return `${Number(day)} ${monthName} ${year}`
}

/** "2026-01-01 … 9999-12-31" → "1 Jan 2026 – seterusnya". */
export function labelRange(
  from: string | null | undefined,
  until: string | null | undefined
): string {
  const start = labelDate(from)
  if (!until || until.startsWith(OPEN_ENDED)) return `${start} – seterusnya`
  return `${start} – ${labelDate(until)}`
}

function parts(sourceType: string, action: string): string[] {
  const base = action.startsWith(`${sourceType}.`)
    ? action.slice(sourceType.length + 1)
    : action
  return base.split(".")
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Human readable fallback for an unmapped enum: "snake_case" → "Snake case". */
export function readable(value: string): string {
  const spaced = value.replaceAll("_", " ").replaceAll(".", " · ").trim()
  return capitalize(spaced || value)
}

function text(
  context: ActivityContext | null | undefined,
  key: string
): string | undefined {
  const value = context?.[key]
  if (value === null || value === undefined) return undefined
  return String(value)
}

function known(
  map: Record<string, string>,
  value: string | undefined
): string | undefined {
  return value === undefined ? undefined : map[value]
}

/** Indonesian labels for the raw keys the detail endpoint returns. */
const DETAIL_FIELD: Record<string, string> = {
  subject_type: "Jenis data",
  subject_id: "ID data",
  action: "Tindakan",
  occurred_at: "Waktu",
  changed_fields: "Data yang berubah",
  actor_membership_id: "Akses pelaku",
  outlet_id: "Outlet",
  kiosk_device_id: "ID perangkat kiosk",
  pairing_id: "ID kode pemasangan",
  outcome: "Hasil",
  session_id: "ID sesi presensi",
  event_type: "Jenis presensi",
  origin: "Sumber presensi",
  recorded_at: "Waktu tercatat",
  request_type: "Jenis pengajuan",
  status: "Status",
  work_date: "Tanggal kerja",
  starts_on: "Mulai",
  ends_on: "Selesai",
  created_at: "Dibuat",
  acted_at: "Diputuskan",
  approval_request_id: "ID pengajuan",
  revision: "Revisi",
  assignment_type: "Jenis penempatan",
  effective_from: "Berlaku mulai",
  effective_until: "Berlaku sampai",
  report_type: "Jenis laporan",
  row_count: "Jumlah baris",
  generated_at: "Waktu dibuat",
  period: "Periode",
  resource_type: "Jenis data",
  resource_id: "ID data",
  catatan: "Catatan",
}

const DETAIL_VALUE: Record<string, Record<string, string>> = {
  event_type: { check_in: "Masuk", check_out: "Keluar" },
  origin: { kiosk: "Kiosk", personal: "Personal" },
  request_type: REQUEST_TYPE,
  status: REQUEST_STATUS,
  outcome: FINALIZATION_OUTCOME,
  assignment_type: {
    primary: "Utama",
    temporary: "Sementara",
  },
  report_type: {
    attendance_detail_csv: "Rekap presensi (CSV)",
  },
  subject_type: MANAGEMENT_SUBJECT,
  action: {
    ...Object.fromEntries(
      Object.entries(MANAGEMENT_ACTION).map(([key, label]) => [
        key,
        capitalize(label),
      ])
    ),
    ...MANAGEMENT_SENTENCE,
  },
}

/** A bare machine identifier such as `email_change_link_issued`. */
const SNAKE_ENUM = /^[a-z]+(?:_[a-z0-9]+)+$/

/** Indonesian field label for a detail key, readable when unmapped. */
export function detailFieldLabel(field: string): string {
  return DETAIL_FIELD[field] ?? readable(field)
}

/** Human value for a known enum, otherwise the value unchanged. */
export function detailValueLabel(field: string, value: string): string {
  const known = DETAIL_VALUE[field]?.[value]
  if (known) return known
  // Never show a raw snake_case identifier; free text passes through as-is.
  return SNAKE_ENUM.test(value) ? readable(value) : value
}

/**
 * One human Indonesian sentence for an audit row, composed from enums and the
 * structured `context`. Unknown values degrade to a readable phrase, never the
 * raw snake_case identifier. Pure so it can be unit tested on its own.
 */
export function activityLabel(input: ActivityLabelInput): string {
  const { source_type: source, action } = input
  const [head, tail] = parts(source, action)
  const context = input.context

  switch (source) {
    case "attendance_event": {
      const kind = text(context, "event_type") ?? head
      return `Presensi ${kind === "check_out" ? "keluar" : "masuk"} tercatat`
    }
    case "approval_request": {
      const type =
        known(REQUEST_TYPE, text(context, "request_type")) ?? readable(head)
      const status =
        known(REQUEST_STATUS, text(context, "status")) ?? readable(tail ?? "")
      return `Pengajuan ${type} (${status})`
    }
    case "approval_decision": {
      const type =
        known(REQUEST_TYPE, text(context, "request_type")) ?? readable(head)
      const verdict =
        known(DECISION, text(context, "decision") ?? tail) ?? "diputuskan"
      return `Keputusan ${type}: ${verdict}`
    }
    case "attendance_finalization": {
      const outcome =
        known(FINALIZATION_OUTCOME, text(context, "outcome")) ?? "presensi"
      return `Finalisasi presensi: ${outcome}`
    }
    case "schedule_change": {
      const resourceType =
        text(context, "resource_type") ?? input.resource_type ?? "jadwal"
      return `Perubahan ${known(SCHEDULE_RESOURCE, resourceType) ?? readable(resourceType)}`
    }
    case "employee_assignment": {
      const type =
        known(ASSIGNMENT_TYPE, text(context, "assignment_type")) ?? "Penempatan"
      return `${type} · ${labelRange(text(context, "effective_from"), text(context, "effective_until"))}`
    }
    case "report_export": {
      const reportType =
        text(context, "report_type") ?? input.resource_type ?? "rekap"
      const report = known(REPORT_TYPE, reportType) ?? readable(reportType)
      const rows = context?.row_count
      return typeof rows === "number"
        ? `Ekspor CSV ${report} · ${rows} baris`
        : `Ekspor CSV ${report}`
    }
    case "management_change": {
      // Actions read "management.<subject_type>.<subject_action>"; the context
      // carries the same pair explicitly, so prefer it and fall back to parsing.
      const raw = action.split(".")
      const subjectType = text(context, "subject_type") ?? raw[1] ?? head
      const verb =
        text(context, "subject_action") ??
        (raw.length > 2 ? raw.slice(2).join(".") : (tail ?? ""))
      if (subjectType === "tenant") {
        if (verb === "created") return "Organisasi dibuat"
        if (verb === "updated") return "Nama organisasi diubah"
      }
      const sentence = known(MANAGEMENT_SENTENCE, verb)
      if (sentence) return sentence
      const subject = known(MANAGEMENT_SUBJECT, subjectType) ?? "perubahan"
      return `${capitalize(subject)} ${known(MANAGEMENT_ACTION, verb) ?? readable(verb)}`
    }
    default:
      return readable(action)
  }
}
