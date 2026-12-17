import type { WeekScheduleStatus } from "@/components/backoffice/jadwal/week-status-chip"
import { todayInWib } from "@/lib/backoffice/hari-ini"
import type {
  CellChoice,
  MinStaffMap,
  PlannerEmployee,
  PlannerEntry,
  PlannerWeek,
  PublishedWeekRef,
  ShiftTemplate,
  ShiftVersion,
  StaffingDay,
  StaffingDeficit,
} from "./-types"

const MONTHS_SHORT = [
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
] as const

const MONTHS_LONG = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const

const WEEKDAYS_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const

const WEEKDAYS_LONG = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
] as const

export const ISO_WEEKDAY_LABELS: Array<{
  key: keyof MinStaffMap
  label: string
}> = [
  { key: "1", label: "Senin" },
  { key: "2", label: "Selasa" },
  { key: "3", label: "Rabu" },
  { key: "4", label: "Kamis" },
  { key: "5", label: "Jumat" },
  { key: "6", label: "Sabtu" },
  { key: "7", label: "Minggu" },
]

export const JADWAL_OUTLET_STORAGE_KEY = "hadirinaja:jadwal:outlet"

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function isMonday(value: string): boolean {
  if (!isValidIsoDate(value)) return false
  return new Date(`${value}T00:00:00Z`).getUTCDay() === 1
}

export function jadwalSearch(search: Record<string, unknown>): {
  outlet?: number
  week?: string
} {
  const rawOutlet = search.outlet ?? search.outletId
  const parsedOutlet =
    typeof rawOutlet === "number" ||
    (typeof rawOutlet === "string" && /^\d+$/.test(rawOutlet))
      ? Number(rawOutlet)
      : NaN
  const outlet =
    Number.isSafeInteger(parsedOutlet) && parsedOutlet > 0
      ? parsedOutlet
      : undefined
  const week =
    typeof search.week === "string" && isMonday(search.week)
      ? search.week
      : undefined
  return { outlet, week }
}

export function parseUtcDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
}

export function addDays(dateStr: string, amount: number): string {
  const date = parseUtcDate(dateStr)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function mondayOf(dateStr: string): string {
  const date = parseUtcDate(dateStr)
  const offset = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - offset)
  return date.toISOString().slice(0, 10)
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
}

export function todayInTimezone(
  timezone = "Asia/Jakarta",
  now: Date = new Date()
): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: timezone,
    }).format(now)
  } catch {
    return todayInWib(now)
  }
}

export function timeInTimezone(
  timezone = "Asia/Jakarta",
  now: Date = new Date()
): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone,
    }).format(now)
  } catch {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(now)
  }
}

export function formatWeekRangeLabel(weekStart: string): string {
  const start = parseUtcDate(weekStart)
  const end = parseUtcDate(addDays(weekStart, 6))
  const startDay = start.getUTCDate()
  const endDay = end.getUTCDate()
  const startMonth = MONTHS_SHORT[start.getUTCMonth()]
  const endMonth = MONTHS_SHORT[end.getUTCMonth()]
  if (
    start.getUTCMonth() === end.getUTCMonth() &&
    start.getUTCFullYear() === end.getUTCFullYear()
  ) {
    return `${startDay}–${endDay} ${endMonth}`
  }
  return `${startDay} ${startMonth}–${endDay} ${endMonth}`
}

export function formatColumnDay(dateStr: string): {
  weekday: string
  dayNum: string
  month: string
} {
  const date = parseUtcDate(dateStr)
  return {
    weekday: WEEKDAYS_SHORT[date.getUTCDay()],
    dayNum: String(date.getUTCDate()),
    month: MONTHS_SHORT[date.getUTCMonth()],
  }
}

export function formatShortDay(dateStr: string): string {
  if (!isValidIsoDate(dateStr)) return dateStr || "-"
  const date = parseUtcDate(dateStr)
  return `${WEEKDAYS_SHORT[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]}`
}

export function formatLongDay(dateStr: string): string {
  if (!isValidIsoDate(dateStr)) return dateStr || "-"
  const date = parseUtcDate(dateStr)
  return `${WEEKDAYS_LONG[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS_LONG[date.getUTCMonth()]}`
}

export function formatShiftTimeRange(
  startTime: string,
  endTime: string,
  crossesMidnight: boolean
): string {
  const start = startTime.slice(0, 5)
  const end = endTime.slice(0, 5)
  return `${start}–${end}${crossesMidnight ? " (+1)" : ""}`
}

export type ResolvedShiftVersion = {
  template: ShiftTemplate
  version: ShiftVersion
}

export function buildShiftLookup(
  templates: readonly ShiftTemplate[]
): Map<number, ResolvedShiftVersion> {
  const map = new Map<number, ResolvedShiftVersion>()
  for (const template of templates) {
    for (const version of template.versions) {
      map.set(version.id, { template, version })
    }
  }
  return map
}

export function activeShiftTemplates(
  templates: readonly ShiftTemplate[]
): ShiftTemplate[] {
  return templates.filter((template) => !template.archived_at)
}

export function resolveShiftVersionForDate(
  template: ShiftTemplate,
  workDate: string
): ShiftVersion | null {
  const eligible = template.versions
    .filter((version) => version.effective_from <= workDate)
    .sort((a, b) =>
      a.effective_from === b.effective_from
        ? b.revision - a.revision
        : b.effective_from.localeCompare(a.effective_from)
    )
  return eligible[0] ?? null
}

export function latestShiftVersion(template: ShiftTemplate): ShiftVersion | null {
  if (!template.versions.length) return null
  return [...template.versions].sort((a, b) => b.revision - a.revision)[0] ?? null
}

export function entryKey(employeeId: number, workDate: string): string {
  return `${employeeId}|${workDate}`
}

export function entryMap(
  entries: readonly PlannerEntry[]
): Map<string, PlannerEntry> {
  const map = new Map<string, PlannerEntry>()
  for (const entry of entries) {
    map.set(entryKey(entry.employee_id, entry.work_date), entry)
  }
  return map
}

export function baseServerEntries(week: PlannerWeek | null): PlannerEntry[] {
  if (!week) return []
  return week.draft?.entries ?? week.published?.entries ?? []
}

export function applyChoiceToCells(
  entries: readonly PlannerEntry[],
  targets: Array<{ employeeId: number; workDate: string }>,
  choice: CellChoice | ((workDate: string) => CellChoice | null)
): PlannerEntry[] {
  const map = entryMap(entries)
  for (const target of targets) {
    const resolved =
      typeof choice === "function" ? choice(target.workDate) : choice
    if (!resolved) continue
    const key = entryKey(target.employeeId, target.workDate)
    if (resolved.kind === "clear") {
      map.delete(key)
    } else if (resolved.kind === "rest") {
      map.set(key, {
        employee_id: target.employeeId,
        work_date: target.workDate,
        status: "rest",
        shift_template_version_id: null,
      })
    } else {
      map.set(key, {
        employee_id: target.employeeId,
        work_date: target.workDate,
        status: "work",
        shift_template_version_id: resolved.shiftTemplateVersionId,
      })
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.employee_id !== b.employee_id
      ? a.employee_id - b.employee_id
      : a.work_date.localeCompare(b.work_date)
  )
}

export function isCellLocked({
  workDate,
  today,
  nowTime,
  publishedEntry,
  shiftLookup,
}: {
  workDate: string
  today: string
  nowTime: string
  publishedEntry?: PlannerEntry
  shiftLookup: Map<number, ResolvedShiftVersion>
}): boolean {
  if (workDate < today) return true
  if (workDate > today) return false
  if (
    publishedEntry?.status === "work" &&
    publishedEntry.shift_template_version_id
  ) {
    const resolved = shiftLookup.get(publishedEntry.shift_template_version_id)
    if (resolved && resolved.version.start_time.slice(0, 5) <= nowTime) {
      return true
    }
  }
  return false
}

export function isOutletWeekActive(
  startOn: string | null,
  weekStart: string
): boolean {
  if (!startOn) return false
  return weekStart >= startOn
}

export function isWeekEditable({
  startOn,
  weekStart,
  nextMonday,
  isOwner,
}: {
  startOn: string | null
  weekStart: string
  nextMonday: string
  isOwner: boolean
}): boolean {
  if (!startOn) {
    return isOwner && weekStart === nextMonday
  }
  return weekStart >= startOn
}

export function computeWeekStatus({
  week,
  weekStart,
  hasUnsavedLocal,
}: {
  week: PlannerWeek | null
  weekStart: string
  hasUnsavedLocal: boolean
}): WeekScheduleStatus {
  if (!week || !isOutletWeekActive(week.outlet.weekly_planner_start_on, weekStart)) {
    return "belum_aktif"
  }
  const hasPublished = week.published !== null
  const hasDraft = week.draft !== null
  if (hasPublished) {
    return hasDraft || hasUnsavedLocal ? "ada_perubahan" : "terbit"
  }
  return "draf"
}

export function buildDraftPayload({
  expectedVersion,
  entries,
  reason = "Pembaruan draf jadwal mingguan",
}: {
  expectedVersion: number
  entries: PlannerEntry[]
  reason?: string
}) {
  return {
    expected_version: expectedVersion,
    reason,
    entries: entries.map((entry) => ({
      employee_id: entry.employee_id,
      work_date: entry.work_date,
      status: entry.status,
      shift_template_version_id:
        entry.status === "work" ? (entry.shift_template_version_id ?? null) : null,
    })),
  }
}

export function buildCopyPayload({
  source,
  expectedVersion,
  reason,
}: {
  source: PublishedWeekRef
  expectedVersion: number
  reason?: string
}) {
  return {
    source_week_start: source.week_start,
    source_revision_id: source.published_revision_id,
    expected_version: expectedVersion,
    reason: reason ?? `Salin jadwal dari minggu ${source.week_start}`,
  }
}

export function buildPublishPayload({
  version,
  publishedRevisionId,
  deficits,
  checksum,
  activateCutover,
  reason,
}: {
  version: number
  publishedRevisionId: number | null
  deficits: StaffingDeficit[]
  checksum: string | null
  activateCutover: boolean
  reason?: string
}) {
  return {
    expected_version: version,
    expected_published_revision_id: publishedRevisionId,
    reason:
      reason ??
      (activateCutover
        ? "Terbitkan dan mulai pakai jadwal"
        : "Terbitkan jadwal mingguan"),
    ...(activateCutover ? { activate_cutover: true } : {}),
    ...(deficits.length > 0 && checksum
      ? { warnings_checksum: checksum }
      : {}),
  }
}

export function buildMinStaffPayload(
  inputs: Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", string>,
  reason = "Perbarui target staf outlet"
): { min_staff: MinStaffMap | null; reason: string } {
  const mapped: MinStaffMap = {
    "1": null,
    "2": null,
    "3": null,
    "4": null,
    "5": null,
    "6": null,
    "7": null,
  }
  let hasPositive = false
  for (const key of Object.keys(mapped) as Array<keyof MinStaffMap>) {
    const raw = inputs[key]?.trim() ?? ""
    if (!raw) {
      mapped[key] = null
      continue
    }
    const parsed = Number(raw)
    if (Number.isInteger(parsed) && parsed > 0) {
      mapped[key] = parsed
      hasPositive = true
    } else if (parsed === 0) {
      mapped[key] = 0
    } else {
      mapped[key] = null
    }
  }
  return {
    min_staff: hasPositive ? mapped : null,
    reason,
  }
}

export function computePublishDiff(
  publishedEntries: readonly PlannerEntry[],
  draftEntries: readonly PlannerEntry[],
  employees: readonly PlannerEmployee[]
): {
  changedCellsCount: number
  affectedEmployees: Array<{ id: number; name: string }>
} {
  const pubMap = entryMap(publishedEntries)
  const draftMap = entryMap(draftEntries)
  const keys = new Set([...pubMap.keys(), ...draftMap.keys()])
  const affectedIds = new Set<number>()
  let changedCellsCount = 0

  for (const key of keys) {
    const prev = pubMap.get(key)
    const next = draftMap.get(key)
    const same =
      prev?.status === next?.status &&
      (prev?.shift_template_version_id ?? null) ===
        (next?.shift_template_version_id ?? null)
    if (!same) {
      changedCellsCount += 1
      const employeeId = (next ?? prev)?.employee_id
      if (employeeId !== undefined) affectedIds.add(employeeId)
    }
  }

  const empById = new Map(employees.map((employee) => [employee.id, employee.name]))
  const affectedEmployees = Array.from(affectedIds)
    .map((id) => ({
      id,
      name: empById.get(id) ?? `Karyawan #${id}`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "id-ID"))

  return { changedCellsCount, affectedEmployees }
}

export function computeOptimisticStaffing(
  week: PlannerWeek | null,
  entries: readonly PlannerEntry[],
  dates: readonly string[]
): { enabled: boolean; days: StaffingDay[] } {
  const enabled = Boolean(week?.staffing_report?.enabled || week?.outlet.min_staff)
  const counts = new Map<string, number>()
  for (const entry of entries) {
    if (entry.status === "work") {
      counts.set(entry.work_date, (counts.get(entry.work_date) ?? 0) + 1)
    }
  }
  const serverTargets = new Map(
    (week?.staffing_report?.days ?? []).map((day) => [day.work_date, day.target])
  )
  const days: StaffingDay[] = dates.map((workDate) => {
    const iso = String(parseUtcDate(workDate).getUTCDay() || 7) as keyof MinStaffMap
    const target =
      serverTargets.get(workDate) ?? week?.outlet.min_staff?.[iso] ?? null
    return {
      work_date: workDate,
      target,
      count: counts.get(workDate) ?? 0,
    }
  })
  return { enabled, days }
}
