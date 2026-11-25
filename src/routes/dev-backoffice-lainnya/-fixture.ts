import type {
  ActivityKind,
  AuditEntry,
  KioskDevice,
  KioskStatus,
} from "./-types"

/** Fixed preview clock: 26 Nov 2026, 17.30 WIB. */
export const NOW = new Date("2026-11-26T10:30:00Z")

export const ORGANIZATION = { name: "Organisasi Contoh", usesSchedules: false }

export const OUTLETS = [
  { id: 1, name: "Outlet Utara" },
  { id: 2, name: "Outlet Selatan" },
  { id: 3, name: "Outlet Timur" },
]

/** Outlets in the Supervisor's scope (DEV fixture). */
export const SUPERVISOR_OUTLET_IDS = [1, 2]

export const ROLE_SUMMARY = { owner: 1, supervisor: 1, employee: 9 }

/** Backend issues 12 uppercase characters valid for 5 minutes (KioskPairingService). */
export const PAIRING_TTL_MS = 5 * 60 * 1000

export const KIOSKS: KioskDevice[] = [
  {
    id: 11,
    name: "Tablet kasir Utara",
    outlet_id: 1,
    outlet_name: "Outlet Utara",
    paired_at: "2026-10-02T02:10:00Z",
    credential_expires_at: "2027-01-02T02:10:00Z",
    last_seen_at: "2026-11-26T10:24:00Z",
    revoked_at: null,
  },
  {
    id: 12,
    name: "Tablet dapur Selatan",
    outlet_id: 2,
    outlet_name: "Outlet Selatan",
    paired_at: "2026-10-05T03:00:00Z",
    credential_expires_at: "2026-12-05T03:00:00Z",
    last_seen_at: "2026-11-26T08:02:00Z",
    revoked_at: null,
  },
  {
    id: 13,
    name: "Tablet lama Timur",
    outlet_id: 3,
    outlet_name: "Outlet Timur",
    paired_at: "2026-08-14T01:00:00Z",
    credential_expires_at: "2026-11-14T01:00:00Z",
    last_seen_at: "2026-11-13T11:40:00Z",
    revoked_at: null,
  },
  {
    id: 14,
    name: "HP cadangan Utara",
    outlet_id: 1,
    outlet_name: "Outlet Utara",
    paired_at: "2026-09-01T01:00:00Z",
    credential_expires_at: "2026-12-01T01:00:00Z",
    last_seen_at: "2026-10-20T09:00:00Z",
    revoked_at: "2026-10-21T02:00:00Z",
  },
]

/** Same rule as production /workspace kiosk list. */
export function kioskStatus(device: KioskDevice, now = NOW): KioskStatus {
  if (device.revoked_at) return "revoked"
  if (
    !device.credential_expires_at ||
    Date.parse(device.credential_expires_at) <= now.getTime()
  )
    return "expired"
  return "active"
}

export function activeKioskCount(devices: KioskDevice[]) {
  return devices.filter((device) => kioskStatus(device) === "active").length
}

const TIME = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
})
const DAY = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Jakarta",
})
const WEEKDAY_DAY = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: "Asia/Jakarta",
})

export function formatTime(iso: string) {
  return TIME.format(new Date(iso))
}

export function formatDay(iso: string) {
  return DAY.format(new Date(iso))
}

/** Local (WIB) calendar date, YYYY-MM-DD. */
export function localDate(iso: string) {
  return new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10)
}

export function dayHeading(iso: string, now = NOW) {
  const date = localDate(iso)
  const today = localDate(now.toISOString())
  const yesterday = localDate(
    new Date(now.getTime() - 86_400_000).toISOString()
  )
  const label = WEEKDAY_DAY.format(new Date(iso))
  if (date === today) return `Hari ini · ${label}`
  if (date === yesterday) return `Kemarin · ${label}`
  return label
}

export function lastSeenLabel(iso: string | null, now = NOW) {
  if (!iso) return "Belum pernah"
  const minutes = Math.round((now.getTime() - Date.parse(iso)) / 60_000)
  if (minutes < 1) return "Baru saja"
  if (minutes < 60) return `${minutes} menit lalu`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} jam lalu`
  return `${formatDay(iso)} ${formatTime(iso)}`
}

/** Remaining time as "4 menit 59 detik". */
export function remainingLabel(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes === 0) return `${seconds} detik`
  return `${minutes} menit ${seconds} detik`
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

/** Deterministic 12-character preview code (no real pairing). */
export function previewPairingCode(seed: number) {
  let value = seed * 7919 + 104729
  let code = ""
  for (let index = 0; index < 12; index += 1) {
    value = (value * 1103515245 + 12345) % 2147483648
    code += CODE_ALPHABET[(value >>> 16) % CODE_ALPHABET.length]
  }
  return code
}

export const KIND_LABEL: Record<ActivityKind, string> = {
  persetujuan: "Persetujuan permintaan",
  koreksi: "Koreksi oleh Owner",
  kiosk: "Kiosk",
  outlet: "Outlet & aturan",
  karyawan: "Karyawan & akses",
}

type EntrySeed = Omit<
  AuditEntry,
  | "actor_user_id"
  | "employee_id"
  | "outlet_id"
  | "resource_id"
  | "changes"
  | "reason"
  | "employee_name"
  | "outlet_name"
> & {
  employee_name?: string
  outlet_name?: string
  reason?: string
  changes?: AuditEntry["changes"]
}

const ACTOR_IDS: Record<string, number> = {
  "Pemilik Contoh": 1,
  "Supervisor Contoh": 2,
  "Karyawan Contoh 03": 13,
  "Karyawan Contoh 05": 15,
  "Karyawan Contoh 07": 17,
}

function entry(seed: EntrySeed): AuditEntry {
  const outlet = OUTLETS.find(({ name }) => name === seed.outlet_name)
  return {
    ...seed,
    actor_user_id: seed.actor_name
      ? (ACTOR_IDS[seed.actor_name] ?? null)
      : null,
    employee_name: seed.employee_name ?? null,
    employee_id: seed.employee_name
      ? Number(seed.employee_name.slice(-2))
      : null,
    outlet_name: seed.outlet_name ?? null,
    outlet_id: outlet?.id ?? null,
    reason: seed.reason ?? null,
    resource_id: seed.source_id,
    changes: seed.changes ?? [],
  }
}

/** Newest first, like GET /reports/audit. Each kind matches its sentence. */
export const ACTIVITY: AuditEntry[] = [
  entry({
    kind: "koreksi",
    source_type: "management_change",
    source_id: 901,
    occurred_at: "2026-11-26T10:00:00Z",
    actor_name: "Pemilik Contoh",
    employee_name: "Karyawan Contoh 03",
    outlet_name: "Outlet Utara",
    action: "attendance_session.corrected",
    summary: "Pemilik Contoh menutup absen keluar Karyawan Contoh 03",
    resource_type: "attendance_session",
    reason: "Lupa absen keluar, dikonfirmasi lewat pesan.",
    changes: [
      { field: "Absen keluar", before: "Belum ada", after: "17.00" },
      { field: "Durasi", before: "—", after: "8 j 05 m" },
    ],
  }),
  entry({
    kind: "persetujuan",
    source_type: "approval_decision",
    source_id: 812,
    occurred_at: "2026-11-26T07:42:00Z",
    actor_name: "Supervisor Contoh",
    employee_name: "Karyawan Contoh 05",
    outlet_name: "Outlet Selatan",
    action: "approval.approved",
    summary: "Supervisor Contoh menyetujui izin Karyawan Contoh 05",
    resource_type: "approval_leave",
    changes: [
      { field: "Status permintaan", before: "Menunggu", after: "Disetujui" },
    ],
  }),
  entry({
    kind: "kiosk",
    source_type: "management_change",
    source_id: 7301,
    occurred_at: "2026-11-26T01:58:00Z",
    actor_name: "Pemilik Contoh",
    outlet_name: "Outlet Utara",
    action: "kiosk.pairing_issued",
    summary: "Pemilik Contoh memperbarui akses kiosk Tablet kasir Utara",
    resource_type: "kiosk_device",
    changes: [
      { field: "Akses berlaku sampai", before: "2 Des", after: "2 Jan 2027" },
    ],
  }),
  entry({
    kind: "outlet",
    source_type: "schedule_change",
    source_id: 455,
    occurred_at: "2026-11-25T09:15:00Z",
    actor_name: "Pemilik Contoh",
    outlet_name: "Outlet Utara",
    action: "outlet_policy.scheduled",
    summary:
      "Pemilik Contoh menjadwalkan radius Outlet Utara jadi 75 m mulai 27 Nov",
    resource_type: "outlet_policy",
    reason: "Area parkir masuk jangkauan absen.",
    changes: [{ field: "Radius absen", before: "50 m", after: "75 m" }],
  }),
  entry({
    kind: "karyawan",
    source_type: "management_change",
    source_id: 77,
    occurred_at: "2026-11-25T04:30:00Z",
    actor_name: "Pemilik Contoh",
    employee_name: "Karyawan Contoh 08",
    action: "user.role_changed",
    summary: "Pemilik Contoh menjadikan Karyawan Contoh 08 Supervisor",
    resource_type: "user",
    changes: [{ field: "Peran", before: "Karyawan", after: "Supervisor" }],
  }),
  entry({
    kind: "persetujuan",
    source_type: "approval_request",
    source_id: 811,
    occurred_at: "2026-11-25T03:12:00Z",
    actor_name: "Karyawan Contoh 05",
    employee_name: "Karyawan Contoh 05",
    outlet_name: "Outlet Selatan",
    action: "approval.submitted",
    summary: "Karyawan Contoh 05 mengajukan izin untuk 26 Nov",
    resource_type: "approval_leave",
    reason: "Keperluan keluarga.",
  }),
  entry({
    kind: "karyawan",
    source_type: "employee_assignment",
    source_id: 320,
    occurred_at: "2026-11-24T08:00:00Z",
    actor_name: "Pemilik Contoh",
    employee_name: "Karyawan Contoh 03",
    outlet_name: "Outlet Utara",
    action: "employee_assignment.changed",
    summary: "Pemilik Contoh memindahkan Karyawan Contoh 03 ke Outlet Utara",
    resource_type: "employee_assignment",
    changes: [
      {
        field: "Outlet utama",
        before: "Outlet Selatan",
        after: "Outlet Utara",
      },
    ],
  }),
  entry({
    kind: "koreksi",
    source_type: "management_change",
    source_id: 640,
    occurred_at: "2026-11-24T06:20:00Z",
    actor_name: "Pemilik Contoh",
    employee_name: "Karyawan Contoh 05",
    outlet_name: "Outlet Selatan",
    action: "attendance_session.corrected",
    summary:
      "Pemilik Contoh mengoreksi absen masuk Karyawan Contoh 05 · 23 Nov",
    resource_type: "attendance_session",
    reason: "Jam di HP karyawan salah.",
    changes: [{ field: "Absen masuk", before: "08.40", after: "08.00" }],
  }),
]
