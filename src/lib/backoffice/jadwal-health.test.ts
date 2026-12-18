import { describe, expect, it } from "vitest"
import type {
  SchedulingHealth,
  SchedulingHealthOutlet,
} from "@/routes/jadwal/-types"
import {
  deriveJadwalIssues,
  isOutletActiveInHealth,
  jadwalHref,
  mondayOfDate,
} from "./jadwal-health"

function makeOutlet(
  overrides: Partial<SchedulingHealthOutlet> = {}
): SchedulingHealthOutlet {
  return {
    outlet_id: 1,
    name: "Outlet Kemang",
    active: true,
    planner_start_on: "2026-12-14",
    this_week: {
      week_start: "2026-12-14",
      status: "published",
    },
    next_week: {
      week_start: "2026-12-21",
      status: "published",
      deficits: [],
    },
    unscheduled_employees: [],
    unscheduled_sessions_this_week: 0,
    ...overrides,
  }
}

function makeHealth(
  outlets: SchedulingHealthOutlet[] = [makeOutlet()]
): SchedulingHealth {
  return {
    generated_at: "2026-12-17T02:00:00Z",
    timezone: "Asia/Jakarta",
    outlets,
  }
}

describe("jadwal-health", () => {
  it("returns [] when health is null, undefined, or has no issues", () => {
    expect(deriveJadwalIssues(null)).toEqual([])
    expect(deriveJadwalIssues(undefined)).toEqual([])
    expect(deriveJadwalIssues(makeHealth([makeOutlet()]))).toEqual([])
  })

  it("ignores inactive outlets even if they have drafts or unscheduled sessions", () => {
    const health = makeHealth([
      makeOutlet({
        outlet_id: 9,
        name: "Outlet Nonaktif",
        active: false,
        planner_start_on: null,
        this_week: { week_start: "2026-12-14", status: "draft" },
        next_week: { week_start: "2026-12-21", status: "none", deficits: [] },
        unscheduled_sessions_this_week: 4,
      }),
    ])
    const thuJakarta = new Date("2026-12-17T00:00:00+07:00")
    expect(deriveJadwalIssues(health, thuJakarta)).toEqual([])
  })

  it("respects the Thursday 00:00 Asia/Jakarta boundary for next_unpublished", () => {
    const health = makeHealth([
      makeOutlet({
        next_week: { week_start: "2026-12-21", status: "none", deficits: [] },
      }),
    ])

    // Wed 2026-12-16 23:59:59 WIB (16:59:59 UTC) -> not Thu yet
    const wedLate = new Date("2026-12-16T16:59:59Z")
    expect(deriveJadwalIssues(health, wedLate)).toEqual([])

    // Thu 2026-12-17 00:00:00 WIB (17:00:00 UTC on Dec 16) -> Thu
    const thuMidnight = new Date("2026-12-16T17:00:00Z")
    expect(deriveJadwalIssues(health, thuMidnight)).toEqual([
      {
        outletId: 1,
        outletName: "Outlet Kemang",
        kind: "next_unpublished",
        message: "Minggu depan belum terbit",
        href: "/jadwal?outlet=1&week=2026-12-21",
      },
    ])
  })

  it("does not double-report next_week draft as both next_unpublished and pending_draft on Thu–Sun", () => {
    const health = makeHealth([
      makeOutlet({
        next_week: { week_start: "2026-12-21", status: "draft", deficits: [] },
      }),
    ])

    const thu = new Date("2026-12-17T09:00:00+07:00")
    expect(deriveJadwalIssues(health, thu)).toEqual([
      {
        outletId: 1,
        outletName: "Outlet Kemang",
        kind: "next_unpublished",
        message: "Minggu depan belum terbit",
        href: "/jadwal?outlet=1&week=2026-12-21",
      },
    ])

    // Before Thursday, next_week draft is reported as pending_draft
    const tue = new Date("2026-12-15T09:00:00+07:00")
    expect(deriveJadwalIssues(health, tue)).toEqual([
      {
        outletId: 1,
        outletName: "Outlet Kemang",
        kind: "pending_draft",
        message: "Perubahan belum terbit",
        href: "/jadwal?outlet=1&week=2026-12-21",
      },
    ])
  })

  it("reports pending_draft preferring this_week when both weeks have unpublished changes", () => {
    const health = makeHealth([
      makeOutlet({
        this_week: {
          week_start: "2026-12-14",
          status: "published_with_draft",
        },
        next_week: {
          week_start: "2026-12-21",
          status: "published_with_draft",
          deficits: [],
        },
      }),
    ])
    const mon = new Date("2026-12-14T10:00:00+07:00")
    expect(deriveJadwalIssues(health, mon)).toEqual([
      {
        outletId: 1,
        outletName: "Outlet Kemang",
        kind: "pending_draft",
        message: "Perubahan belum terbit",
        href: "/jadwal?outlet=1&week=2026-12-14",
      },
    ])
  })

  it("derives all five issue kinds in order per outlet with accurate hrefs", () => {
    const health = makeHealth([
      makeOutlet({
        outlet_id: 5,
        name: "Outlet Tebet",
        this_week: { week_start: "2026-12-14", status: "draft" },
        next_week: {
          week_start: "2026-12-21",
          status: "none",
          deficits: [
            { work_date: "2026-12-22", required: 3, assigned: 1, missing: 2 },
            { work_date: "2026-12-23", required: 3, assigned: 2, missing: 1 },
          ],
        },
        unscheduled_employees: [
          {
            employee_id: 10,
            name: "Budi",
            dates: ["2026-12-23", "2026-12-18"],
          },
          {
            employee_id: 11,
            name: "Siti",
            dates: ["2026-12-19"],
          },
        ],
        unscheduled_sessions_this_week: 3,
      }),
    ])

    const fri = new Date("2026-12-18T10:00:00+07:00")
    const issues = deriveJadwalIssues(health, fri)
    expect(issues.map((i) => i.kind)).toEqual([
      "next_unpublished",
      "pending_draft",
      "unscheduled_employees",
      "unscheduled_sessions",
      "staff_deficit",
    ])
    expect(issues).toEqual([
      {
        outletId: 5,
        outletName: "Outlet Tebet",
        kind: "next_unpublished",
        message: "Minggu depan belum terbit",
        href: "/jadwal?outlet=5&week=2026-12-21",
      },
      {
        outletId: 5,
        outletName: "Outlet Tebet",
        kind: "pending_draft",
        message: "Perubahan belum terbit",
        href: "/jadwal?outlet=5&week=2026-12-14",
      },
      {
        outletId: 5,
        outletName: "Outlet Tebet",
        kind: "unscheduled_employees",
        message: "2 karyawan tanpa jadwal",
        href: "/jadwal?outlet=5&week=2026-12-14",
      },
      {
        outletId: 5,
        outletName: "Outlet Tebet",
        kind: "unscheduled_sessions",
        message: "3 absen tanpa jadwal",
        href: "/jadwal?outlet=5&week=2026-12-14",
      },
      {
        outletId: 5,
        outletName: "Outlet Tebet",
        kind: "staff_deficit",
        message: "Staf kurang 2 hari",
        href: "/jadwal?outlet=5&week=2026-12-21",
      },
    ])
  })

  it("computes Monday of date and checks active outlet in health", () => {
    expect(mondayOfDate("2026-12-14")).toBe("2026-12-14") // Monday
    expect(mondayOfDate("2026-12-20")).toBe("2026-12-14") // Sunday
    expect(mondayOfDate("2026-12-17")).toBe("2026-12-14") // Thursday
    expect(jadwalHref(3, "2026-12-14")).toBe("/jadwal?outlet=3&week=2026-12-14")

    const health = makeHealth([
      makeOutlet({ outlet_id: 1, active: true }),
      makeOutlet({ outlet_id: 2, active: false }),
    ])
    expect(isOutletActiveInHealth(health, 1)).toBe(true)
    expect(isOutletActiveInHealth(health, "1")).toBe(true)
    expect(isOutletActiveInHealth(health, 2)).toBe(false)
    expect(isOutletActiveInHealth(health, 99)).toBe(false)
    expect(isOutletActiveInHealth(undefined, 1)).toBe(false)
  })
})
