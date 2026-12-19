import type {
  SchedulingHealth,
  SchedulingHealthOutlet,
} from "@/routes/jadwal/-types"

export type JadwalIssueKind =
  | "next_unpublished"
  | "pending_draft"
  | "unscheduled_employees"
  | "unscheduled_sessions"
  | "staff_deficit"

export type JadwalIssue = {
  outletId: number
  outletName: string
  kind: JadwalIssueKind
  message: string
  href: string
}

const JAKARTA_WEEKDAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  weekday: "short",
})

const THU_OR_LATER = new Set(["Thu", "Fri", "Sat", "Sun"])

export function isJakartaThuOrLater(now: Date): boolean {
  return THU_OR_LATER.has(JAKARTA_WEEKDAY_FORMATTER.format(now))
}

/** Return the Monday (`YYYY-MM-DD`) of the ISO week containing `dateStr`. */
export function mondayOfDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d))
  const day = utc.getUTCDay()
  const diffToMonday = day === 0 ? -6 : 1 - day
  utc.setUTCDate(utc.getUTCDate() + diffToMonday)
  return utc.toISOString().slice(0, 10)
}

export function jadwalHref(outletId: number, week: string): string {
  return `/jadwal?outlet=${outletId}&week=${week}`
}

export function isOutletActiveInHealth(
  health: SchedulingHealth | undefined | null,
  outletId: number | string | null | undefined
): boolean {
  if (!health || outletId === null || outletId === undefined) return false
  const numericId = Number(outletId)
  if (!Number.isFinite(numericId)) return false
  return health.outlets.some(
    (outlet) => outlet.outlet_id === numericId && outlet.active
  )
}

function earliestDate(
  employees: SchedulingHealthOutlet["unscheduled_employees"]
): string | null {
  let earliest: string | null = null
  for (const emp of employees) {
    for (const date of emp.dates) {
      if (earliest === null || date < earliest) {
        earliest = date
      }
    }
  }
  return earliest
}

/**
 * Derive actionable scheduling health issues for active outlets.
 * Evaluates `now` in `Asia/Jakarta` for the Thursday-onward next-week check.
 */
export function deriveJadwalIssues(
  health: SchedulingHealth | undefined | null,
  now: Date = new Date()
): JadwalIssue[] {
  if (!health || !Array.isArray(health.outlets)) return []

  const thuOrLater = isJakartaThuOrLater(now)
  const issues: JadwalIssue[] = []

  for (const outlet of health.outlets) {
    if (!outlet.active) continue

    const nextStatus = outlet.next_week.status
    const thisStatus = outlet.this_week.status

    // a. next_unpublished (Thu–Sun in Asia/Jakarta)
    const nextUnpublished =
      thuOrLater && (nextStatus === "none" || nextStatus === "draft")
    if (nextUnpublished) {
      issues.push({
        outletId: outlet.outlet_id,
        outletName: outlet.name,
        kind: "next_unpublished",
        message: "Minggu depan belum terbit",
        href: jadwalHref(outlet.outlet_id, outlet.next_week.week_start),
      })
    }

    // b. pending_draft (prefer this_week if both have pending changes; never double-report next_week draft with a)
    const thisHasDraft =
      thisStatus === "draft" || thisStatus === "published_with_draft"
    const nextHasPendingDraft =
      nextStatus === "published_with_draft" ||
      (!thuOrLater && nextStatus === "draft")

    if (thisHasDraft || nextHasPendingDraft) {
      const targetWeek = thisHasDraft
        ? outlet.this_week.week_start
        : outlet.next_week.week_start
      issues.push({
        outletId: outlet.outlet_id,
        outletName: outlet.name,
        kind: "pending_draft",
        message: "Perubahan belum terbit",
        href: jadwalHref(outlet.outlet_id, targetWeek),
      })
    }

    // c. unscheduled_employees
    if (outlet.unscheduled_employees.length > 0) {
      const firstDate = earliestDate(outlet.unscheduled_employees)
      const week = firstDate
        ? mondayOfDate(firstDate)
        : outlet.this_week.week_start
      issues.push({
        outletId: outlet.outlet_id,
        outletName: outlet.name,
        kind: "unscheduled_employees",
        message: `${outlet.unscheduled_employees.length} karyawan tanpa jadwal`,
        href: jadwalHref(outlet.outlet_id, week),
      })
    }

    // d. unscheduled_sessions
    if (outlet.unscheduled_sessions_this_week > 0) {
      issues.push({
        outletId: outlet.outlet_id,
        outletName: outlet.name,
        kind: "unscheduled_sessions",
        message: `${outlet.unscheduled_sessions_this_week} absen tanpa jadwal`,
        href: jadwalHref(outlet.outlet_id, outlet.this_week.week_start),
      })
    }

    // e. staff_deficit
    if (outlet.next_week.deficits.length > 0) {
      issues.push({
        outletId: outlet.outlet_id,
        outletName: outlet.name,
        kind: "staff_deficit",
        message: `Staf kurang ${outlet.next_week.deficits.length} hari`,
        href: jadwalHref(outlet.outlet_id, outlet.next_week.week_start),
      })
    }
  }

  return issues
}
