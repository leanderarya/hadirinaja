import { describe, expect, it } from "vitest"

import {
  arrivalsByHour,
  type BoardRow,
  filterCounts,
  formatDuration,
  formatTime,
  groupByOutlet,
  latestEvents,
  matchesFilter,
  reviewIndicatorLabel,
  todayInWib,
} from "@/lib/backoffice/hari-ini"

const OUTLET = {
  id: "3",
  name: "Outlet Utama",
  radius_meters: 100,
}

function row(
  id: string,
  overrides: Partial<BoardRow> = {},
  session: Partial<NonNullable<BoardRow["session"]>> | null = null
): BoardRow {
  const fullSession = session
    ? {
        id: `s-${id}`,
        status: "open",
        check_in_at: "2026-11-28T01:00:00+00:00",
        check_out_at: null,
        indicators: [],
        check_in: null,
        check_out: null,
        ...session,
      }
    : null
  return {
    employee: { id, name: `Karyawan ${id}`, outlet_id: OUTLET.id },
    outlet: OUTLET,
    session: fullSession,
    presence: !fullSession
      ? "belum"
      : fullSession.check_out_at
        ? "pulang"
        : "bekerja",
    indicators: fullSession?.indicators ?? [],
    ...overrides,
  }
}

describe("todayInWib", () => {
  it("uses the Asia/Jakarta calendar across local midnight", () => {
    // 17:30 UTC on 27 Nov is 00:30 WIB on 28 Nov.
    expect(todayInWib(new Date("2026-11-27T17:30:00Z"))).toBe("2026-11-28")
    // 16:30 UTC on 27 Nov is still 23:30 WIB on 27 Nov.
    expect(todayInWib(new Date("2026-11-27T16:30:00Z"))).toBe("2026-11-27")
  })
})

describe("presence and filters", () => {
  const rows = [
    row("a", {}, { check_in_at: "2026-11-28T01:00:00+00:00" }),
    row(
      "b",
      {},
      {
        check_in_at: "2026-11-28T01:00:00+00:00",
        check_out_at: "2026-11-28T10:00:00+00:00",
      }
    ),
    row("c"),
    row(
      "d",
      {},
      {
        check_in_at: "2026-11-28T02:00:00+00:00",
        indicators: ["missing_checkout"],
      }
    ),
  ]

  it("counts each KPI bucket", () => {
    expect(filterCounts(rows)).toEqual({
      total: 4,
      bekerja: 2,
      pulang: 1,
      belum: 1,
      dicek: 1,
    })
  })

  it("filters the board by presence and by review indicators", () => {
    expect(rows.filter((item) => matchesFilter(item, "bekerja"))).toHaveLength(
      2
    )
    expect(rows.filter((item) => matchesFilter(item, "pulang"))).toHaveLength(1)
    expect(rows.filter((item) => matchesFilter(item, "belum"))).toHaveLength(1)
    expect(rows.filter((item) => matchesFilter(item, "dicek"))).toHaveLength(1)
    expect(rows.filter((item) => matchesFilter(item, null))).toHaveLength(4)
  })

  it("groups by outlet and keeps every employee for the outlet total", () => {
    const [group] = groupByOutlet(rows, [OUTLET], "bekerja")
    expect(group.total).toBe(4)
    expect(group.present).toBe(3)
    expect(group.rows.map((item) => item.employee.id)).toEqual(["a", "d"])
  })
})

describe("review indicators", () => {
  it.each([
    ["missing_checkout", "Lupa absen keluar"],
    ["potential_absence", "Belum ada presensi"],
    ["approved_leave_with_recorded_attendance", "Izin tapi presensi tercatat"],
    ["duration_unscheduled", "Tanpa jadwal"],
    ["something_new", "Perlu dicek"],
  ])("labels %s as %s", (value, label) => {
    expect(reviewIndicatorLabel(value)).toBe(label)
  })
})

describe("WIB formatting", () => {
  it("formats times in WIB with a dot separator", () => {
    // 01:00 UTC is 08:00 WIB.
    expect(formatTime("2026-11-28T01:00:00+00:00")).toBe("08.00")
  })

  it("formats running and closed durations", () => {
    expect(formatDuration("2026-11-28T01:00:00Z", "2026-11-28T06:12:00Z")).toBe(
      "5j 12m"
    )
    expect(formatDuration("2026-11-28T01:00:00Z", "2026-11-28T01:46:00Z")).toBe(
      "46m"
    )
  })
})

describe("latestEvents", () => {
  it("keeps only today's events, newest first", () => {
    const rows = [
      row(
        "a",
        {},
        {
          check_in_at: "2026-11-27T01:00:00+00:00",
          check_out_at: "2026-11-27T10:00:00+00:00",
        }
      ),
      row(
        "b",
        {},
        {
          check_in_at: "2026-11-28T01:05:00+00:00",
          check_out_at: "2026-11-28T02:00:00+00:00",
        }
      ),
    ]
    const events = latestEvents(rows, 8, "2026-11-28")
    expect(
      events.map((event) => `${event.kind}:${event.row.employee.id}`)
    ).toEqual(["check_out:b", "check_in:b"])
  })
})

describe("arrivalsByHour", () => {
  it("buckets check-ins into WIB hours, 06 through 22", () => {
    const rows = [
      // 08.00 WIB and 08.59 WIB both land in hour 8.
      row("a", {}, { check_in_at: "2026-11-28T01:00:00+00:00" }),
      row("b", {}, { check_in_at: "2026-11-28T01:59:00+00:00" }),
      // 13.00 WIB.
      row("c", {}, { check_in_at: "2026-11-28T06:00:00+00:00" }),
    ]
    const bars = arrivalsByHour(rows)
    expect(bars).toHaveLength(17)
    expect(bars[0]).toBe(0) // hour 6
    expect(bars[2]).toBe(2) // hour 8
    expect(bars[7]).toBe(1) // hour 13
  })
})
