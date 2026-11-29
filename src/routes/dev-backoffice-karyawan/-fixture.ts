import {
  PREVIEW_EMPLOYEES,
  PREVIEW_OUTLETS,
  PREVIEW_TIMEZONE,
  PREVIEW_TODAY,
} from "@/components/backoffice/preview-fixtures"
import { parseInstant, toInstantDate } from "@/lib/instant"
import {
  employeeTotals,
  INITIAL_EMPLOYEES as REKAP_EMPLOYEES,
} from "../dev-backoffice-rekap/-data"
import type { KaryawanSnapshot } from "./-data"
import type {
  AccountStatus,
  Employee,
  EmployeeDraft,
  KaryawanOutlet,
  KpiTab,
  Role,
  Tenant,
} from "./-types"

/** Fixed clock so relative copy is stable in tests and screenshots. */
export const NOW = new Date(`${PREVIEW_TODAY}T09:00:00+07:00`)
export const TODAY = PREVIEW_TODAY
export const EMAIL_CHANGE_LINK_EXPIRES_AT = "2026-11-27T01:40:00.000Z"
export const ACTIVITY_OCCURRED_AT = "2026-11-26T10:30:00.000Z"
/** [BELUM PASTI] Real invitation lifetime is decided by the server. */
export const INVITATION_DAYS = 7

export const TENANT: Tenant = { name: "Organisasi Contoh" }

/** Numeric outlet ids as the API sends them. */
export const OUTLET_API_IDS: Record<string, number> = {
  utara: 1,
  selatan: 2,
  timur: 3,
}

export const OUTLETS: KaryawanOutlet[] = PREVIEW_OUTLETS.filter(
  ({ id }) => id !== "barat"
).map(({ id, name }) => ({
  id,
  apiId: OUTLET_API_IDS[id] ?? 0,
  name,
  businessUnitId: null,
}))

/** Outlets the Supervisor viewer can access in the read-only state. */
export const SUPERVISOR_OUTLET_IDS = ["utara"]

export const ROLE_LABELS: Record<Role, string> = {
  employee: "Karyawan",
  supervisor: "Supervisor",
  owner: "Owner",
}

export const KPI_TABS: { id: KpiTab; label: string }[] = [
  { id: "active", label: "Aktif" },
  { id: "pending", label: "Menunggu aktivasi" },
  { id: "none", label: "Belum punya akun" },
  { id: "deactivated", label: "Nonaktif" },
]

const HOUR = 3_600_000
const DAY = 24 * HOUR
const MINUTE = 60_000

function ago(ms: number) {
  return new Date(NOW.getTime() - ms).toISOString()
}

function invite(daysAgo: number) {
  return {
    invitedAt: ago(daysAgo * DAY),
    expiresAt: ago((daysAgo - INVITATION_DAYS) * DAY),
  }
}

function base(
  index: number,
  outletId: string,
  overrides: Partial<Employee>
): Employee {
  const number = String(index).padStart(2, "0")
  const shared = PREVIEW_EMPLOYEES.find(
    ({ profileId }) => profileId === `emp-${number}`
  )
  const rekapEmployee = shared
    ? REKAP_EMPLOYEES.find(({ id }) => id === shared.rekapId)
    : undefined
  const monthTotals = rekapEmployee
    ? employeeTotals(
        rekapEmployee,
        `${PREVIEW_TODAY.slice(0, 7)}-01`,
        PREVIEW_TODAY
      )
    : undefined
  const lastSession = rekapEmployee?.sessions.at(-1)
  const employee: Employee = {
    id: `emp-${number}`,
    apiId: index,
    name: shared?.name ?? `Karyawan Contoh ${number}`,
    email: `karyawan${number}@contoh.id`,
    phone: `0812-0000-01${number}`,
    outletId: shared?.outletId ?? outletId,
    effectiveFrom: "2026-09-01",
    role: shared?.role ?? "employee",
    scopeOutletIds: [],
    account: "active",
    activeSince: "2026-09-03",
    // Check-ins spread over this morning's shift start (06.52–08.52 WIB).
    lastAttendanceAt: ago((((index * 29) % 120) + 8) * MINUTE),
    monthDays: monthTotals?.days ?? 14 + (index % 6),
    monthMinutes:
      monthTotals?.minutes ?? (14 + (index % 6)) * 8 * 60 + (index % 4) * 15,
    ...overrides,
  }
  if (lastSession)
    employee.lastAttendanceAt = `${lastSession.date}T${lastSession.checkIn.replace(".", ":")}:00+07:00`
  // Fixture ids mirror `members[].id` / `invitations[].id` from GET /access.
  if (employee.account === "active" || employee.account === "deactivated")
    employee.membershipId = 100 + index
  if (employee.account === "invited" || employee.account === "expired")
    employee.invitationId = 200 + index
  return employee
}

export const INITIAL_EMPLOYEES: Employee[] = [
  base(1, "utara", {
    email: "pemilik@contoh.id",
    activeSince: "2026-06-01",
  }),
  base(2, "utara", { scopeOutletIds: ["utara"] }),
  base(3, "selatan", { scopeOutletIds: ["selatan", "timur"] }),
  base(4, "utara", {}),
  base(5, "utara", {}),
  base(6, "selatan", {}),
  base(7, "selatan", { phone: null }),
  base(8, "timur", {}),
  base(9, "timur", {}),
  // Pending invitations: expired first, then oldest.
  base(10, "utara", {
    account: "expired",
    activeSince: undefined,
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
    ...invite(10),
  }),
  base(11, "utara", {
    account: "invited",
    activeSince: undefined,
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
    ...invite(2),
  }),
  base(12, "selatan", {
    account: "invited",
    activeSince: undefined,
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
    ...invite(1),
  }),
  // Profiles without account.
  base(13, "timur", {
    account: "none",
    activeSince: undefined,
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
  }),
  base(14, "selatan", {
    account: "none",
    email: null,
    activeSince: undefined,
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
  }),
  // Deactivated accounts keep attendance history.
  base(15, "utara", {
    account: "deactivated",
    deactivatedReason: "Kontrak selesai.",
    lastAttendanceAt: ago(21 * DAY + 47 * MINUTE),
    monthDays: 0,
    monthMinutes: 0,
  }),
  base(16, "timur", {
    account: "deactivated",
    deactivatedReason: "Pindah ke organisasi lain.",
    // No attendance or history: the deletable example for "Hapus permanen".
    activeSince: "2026-11-02",
    lastAttendanceAt: null,
    monthDays: 0,
    monthMinutes: 0,
  }),
]

/** The signed-in Owner's membership id (`emp-01` in the fixture). */
export const CURRENT_MEMBERSHIP_ID = INITIAL_EMPLOYEES.find(
  ({ id }) => id === "emp-01"
)?.membershipId

export function tabOf(status: AccountStatus): KpiTab {
  if (status === "invited" || status === "expired") return "pending"
  if (status === "none") return "none"
  if (status === "deactivated") return "deactivated"
  return "active"
}

/** Treats an invitation past its expiry as expired. */
export function effectiveStatus(employee: Employee): AccountStatus {
  if (
    employee.account === "invited" &&
    employee.expiresAt &&
    new Date(employee.expiresAt).getTime() <= NOW.getTime()
  )
    return "expired"
  return employee.account
}

export function outletName(outlets: readonly KaryawanOutlet[], id: string) {
  return outlets.find((outlet) => outlet.id === id)?.name ?? "—"
}

export function outletApiId(outlets: readonly KaryawanOutlet[], id: string) {
  return outlets.find((outlet) => outlet.id === id)?.apiId ?? 0
}

export function outletOfApiId(
  outlets: readonly KaryawanOutlet[],
  apiId: number
) {
  return outlets.find((outlet) => outlet.apiId === apiId)?.id ?? ""
}

export function maskEmail(email: string) {
  const [local, domain] = email.split("@")
  return `${local.slice(0, 1)}***@${domain}`
}

export function relativeTime(iso: string) {
  const diff = NOW.getTime() - new Date(iso).getTime()
  if (diff < 5 * 60_000) return "baru saja"
  if (diff < HOUR) return `${Math.floor(diff / 60_000)} menit lalu`
  if (diff < DAY) return `${Math.floor(diff / HOUR)} jam lalu`
  const days = Math.floor(diff / DAY)
  return days === 1 ? "kemarin" : `${days} hari lalu`
}

const WIB_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: PREVIEW_TIMEZONE,
})
const WIB_TIME = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: PREVIEW_TIMEZONE,
})
const WIB_DATE = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: PREVIEW_TIMEZONE,
})

export function emailChangeExpiry(iso: string) {
  const at = toInstantDate(iso)
  if (!at) return "—"
  return `${WIB_DATE.format(at)} ${WIB_TIME.format(at).replace(":", ".")}`
}

/** "Terakhir absen kemarin 17.02" style label, calendar days in WIB. */
export function lastAttendanceLabel(iso: string | null) {
  if (!iso) return "Belum pernah absen"
  const at = toInstantDate(iso)
  if (!at) return "Belum pernah absen"
  const dayDiff = Math.round(
    (Date.parse(WIB_DAY.format(NOW)) - Date.parse(WIB_DAY.format(at))) / DAY
  )
  const time = WIB_TIME.format(at).replace(":", ".")
  const day =
    dayDiff === 0 ? "hari ini" : dayDiff === 1 ? "kemarin" : WIB_DATE.format(at)
  return `Terakhir absen ${day} ${time}`
}

export function relativeFuture(iso: string) {
  const diff = parseInstant(iso) - NOW.getTime()
  const days = Math.ceil(diff / DAY)
  if (days <= 1) return "berlaku sampai besok"
  return `berlaku ${days} hari lagi`
}

export function ageInDays(iso: string) {
  return Math.floor((NOW.getTime() - parseInstant(iso)) / DAY)
}

export function formatDate(date: string) {
  return new Date(`${date}T00:00:00+07:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: PREVIEW_TIMEZONE,
  })
}

export function formatMinutes(total: number) {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return minutes ? `${hours} j ${minutes} m` : `${hours} j`
}

export function initials(name: string) {
  const parts = name.split(" ").filter(Boolean)
  const letters = parts
    .filter((part) => !/^\d+$/.test(part))
    .slice(0, 2)
    .map((part) => part[0])
  return letters.join("").toUpperCase()
}

export function draftOf(employee: Employee): EmployeeDraft {
  return {
    name: employee.name,
    outletId: employee.outletId,
    effectiveFrom: employee.effectiveFrom,
    phone: employee.phone ?? "",
  }
}

/** UI validation for the profile name, mirroring the API (required, max 120). */
export const NAME_MAX_LENGTH = 120

export function nameValidationError(value: string): string {
  if (!value.trim()) return "Nama wajib diisi"
  if (value.trim().length > NAME_MAX_LENGTH) return "Nama maksimal 120 karakter"
  return ""
}

export function isDraftDirty(
  employee: Employee,
  draft: EmployeeDraft,
  options: { knowsEffectiveFrom: boolean } = { knowsEffectiveFrom: true }
) {
  const original = draftOf(employee)
  return (
    original.name !== draft.name.trim() ||
    original.outletId !== draft.outletId ||
    (options.knowsEffectiveFrom &&
      original.effectiveFrom !== draft.effectiveFrom) ||
    original.phone !== draft.phone.trim()
  )
}

/** Empty snapshot for loading, error and forbidden states. */
export const EMPTY_SNAPSHOT: KaryawanSnapshot = {
  tenantName: "",
  outlets: [],
  employees: [],
  looseMembers: [],
  resetsByEmployee: {},
  emailLinksByEmployee: {},
}

/** Fixture tokens follow the 64-char alphanumeric shape of real tokens. */
export function fixtureToken(seed: string) {
  const alphabet = "abcdef0123456789"
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return Array.from(
    { length: 64 },
    (_, index) => alphabet[(hash + index * 7) % alphabet.length]
  ).join("")
}

export function createEmailChangeToken() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    ""
  )
}

export function maskedLink(token: string) {
  return `…/activate#••••${token.slice(-4)}`
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** "09.30 WIB" for an ISO instant. */
export function clockWib(iso: string) {
  const at = toInstantDate(iso)
  if (!at) return "—"
  return `${WIB_TIME.format(at).replace(":", ".")} WIB`
}
