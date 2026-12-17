import { describe, expect, it } from "vitest"
import {
  applyChoiceToCells,
  buildCopyPayload,
  buildDraftPayload,
  buildMinStaffPayload,
  buildPublishPayload,
  buildShiftLookup,
  computeOptimisticStaffing,
  computePublishDiff,
  computeWeekStatus,
  formatShiftTimeRange,
  formatWeekRangeLabel,
  isCellLocked,
  isWeekEditable,
  jadwalSearch,
  mondayOf,
  resolveShiftVersionForDate,
  weekDates,
} from "./-adapter"
import type { PlannerWeek, ShiftTemplate } from "./-types"

const SHIFT_TEMPLATES: ShiftTemplate[] = [
  {
    id: 10,
    name: "Pagi",
    archived_at: null,
    versions: [
      {
        id: 101,
        revision: 1,
        start_time: "08:00:00",
        end_time: "16:00:00",
        crosses_midnight: false,
        effective_from: "2026-12-01",
      },
      {
        id: 102,
        revision: 2,
        start_time: "07:00:00",
        end_time: "15:00:00",
        crosses_midnight: false,
        effective_from: "2026-12-23",
      },
    ],
  },
  {
    id: 20,
    name: "Malam",
    archived_at: null,
    versions: [
      {
        id: 201,
        revision: 1,
        start_time: "22:00:00",
        end_time: "06:00:00",
        crosses_midnight: true,
        effective_from: "2026-12-01",
      },
    ],
  },
]

function makeWeek(overrides: Partial<PlannerWeek> = {}): PlannerWeek {
  return {
    week_start: "2026-12-21",
    version: 3,
    outlet: {
      id: 5,
      name: "Cepat Kopi Sudirman",
      weekly_planner_start_on: "2026-12-14",
      min_staff: {
        "1": 2,
        "2": 2,
        "3": 2,
        "4": 2,
        "5": 2,
        "6": 1,
        "7": null,
      },
    },
    employees: [
      {
        id: 1,
        name: "Rina",
        assigned_dates: weekDates("2026-12-21"),
      },
      {
        id: 2,
        name: "Budi",
        assigned_dates: ["2026-12-21", "2026-12-22"],
      },
    ],
    draft: null,
    published: null,
    staffing_report: {
      enabled: true,
      days: [],
      deficits: [],
      conflicts: [],
      checksum: null,
    },
    published_weeks: [{ week_start: "2026-12-14", published_revision_id: 40 }],
    ...overrides,
  }
}

describe("jadwalSearch & date helpers", () => {
  it("parses outlet / outletId and Monday week params", () => {
    expect(jadwalSearch({ outlet: "4", week: "2026-12-21" })).toEqual({
      outlet: 4,
      week: "2026-12-21",
    })
    expect(jadwalSearch({ outletId: 9, week: "2026-12-22" })).toEqual({
      outlet: 9,
      week: undefined,
    })
    expect(jadwalSearch({ outlet: "-2", week: "bad" })).toEqual({
      outlet: undefined,
      week: undefined,
    })
  })

  it("computes Mondays, week ranges, and crosses-midnight labels", () => {
    expect(mondayOf("2026-12-24")).toBe("2026-12-21")
    expect(weekDates("2026-12-21")).toHaveLength(7)
    expect(formatWeekRangeLabel("2026-12-21")).toBe("21–27 Des")
    expect(formatWeekRangeLabel("2026-12-28")).toBe("28 Des–3 Jan")
    expect(formatShiftTimeRange("22:00:00", "06:00:00", true)).toBe(
      "22:00–06:00 (+1)"
    )
  })
})

describe("shift version resolution & cell mutations", () => {
  it("picks the effective version on or before the cell date", () => {
    expect(
      resolveShiftVersionForDate(SHIFT_TEMPLATES[0], "2026-12-22")?.id
    ).toBe(101)
    expect(
      resolveShiftVersionForDate(SHIFT_TEMPLATES[0], "2026-12-23")?.id
    ).toBe(102)
  })

  it("applies work, rest, and clear choices across selected cells", () => {
    const afterWork = applyChoiceToCells(
      [],
      [
        { employeeId: 2, workDate: "2026-12-22" },
        { employeeId: 1, workDate: "2026-12-21" },
      ],
      { kind: "work", shiftTemplateVersionId: 101 }
    )
    expect(afterWork).toEqual([
      {
        employee_id: 1,
        work_date: "2026-12-21",
        status: "work",
        shift_template_version_id: 101,
      },
      {
        employee_id: 2,
        work_date: "2026-12-22",
        status: "work",
        shift_template_version_id: 101,
      },
    ])

    const afterRest = applyChoiceToCells(
      afterWork,
      [{ employeeId: 1, workDate: "2026-12-21" }],
      { kind: "rest" }
    )
    expect(afterRest[0]).toEqual({
      employee_id: 1,
      work_date: "2026-12-21",
      status: "rest",
      shift_template_version_id: null,
    })

    const afterClear = applyChoiceToCells(
      afterRest,
      [{ employeeId: 1, workDate: "2026-12-21" }],
      { kind: "clear" }
    )
    expect(afterClear).toHaveLength(1)
    expect(afterClear[0].employee_id).toBe(2)
  })
})

describe("locks, status, and payloads", () => {
  const lookup = buildShiftLookup(SHIFT_TEMPLATES)

  it("locks past dates and already-started published shifts", () => {
    expect(
      isCellLocked({
        workDate: "2026-12-20",
        today: "2026-12-21",
        nowTime: "07:00",
        shiftLookup: lookup,
      })
    ).toBe(true)

    expect(
      isCellLocked({
        workDate: "2026-12-21",
        today: "2026-12-21",
        nowTime: "07:59",
        publishedEntry: {
          employee_id: 1,
          work_date: "2026-12-21",
          status: "work",
          shift_template_version_id: 101,
        },
        shiftLookup: lookup,
      })
    ).toBe(false)

    expect(
      isCellLocked({
        workDate: "2026-12-21",
        today: "2026-12-21",
        nowTime: "08:00",
        publishedEntry: {
          employee_id: 1,
          work_date: "2026-12-21",
          status: "work",
          shift_template_version_id: 101,
        },
        shiftLookup: lookup,
      })
    ).toBe(true)
  })

  it("derives week status and cutover editability for Owner vs Supervisor", () => {
    expect(
      isWeekEditable({
        startOn: null,
        weekStart: "2026-12-28",
        nextMonday: "2026-12-28",
        isOwner: true,
      })
    ).toBe(true)
    expect(
      isWeekEditable({
        startOn: null,
        weekStart: "2026-12-28",
        nextMonday: "2026-12-28",
        isOwner: false,
      })
    ).toBe(false)

    expect(
      computeWeekStatus({
        week: makeWeek({
          outlet: {
            id: 5,
            name: "A",
            weekly_planner_start_on: null,
            min_staff: null,
          },
        }),
        weekStart: "2026-12-21",
        hasUnsavedLocal: false,
      })
    ).toBe("belum_aktif")

    expect(
      computeWeekStatus({
        week: makeWeek(),
        weekStart: "2026-12-21",
        hasUnsavedLocal: false,
      })
    ).toBe("draf")

    expect(
      computeWeekStatus({
        week: makeWeek({
          published: {
            revision_id: 50,
            entries: [],
            publication_warnings: [],
          },
        }),
        weekStart: "2026-12-21",
        hasUnsavedLocal: false,
      })
    ).toBe("terbit")

    expect(
      computeWeekStatus({
        week: makeWeek({
          published: {
            revision_id: 50,
            entries: [],
            publication_warnings: [],
          },
          draft: { revision_id: 51, entries: [], publication_warnings: [] },
        }),
        weekStart: "2026-12-21",
        hasUnsavedLocal: false,
      })
    ).toBe("ada_perubahan")
  })

  it("builds draft, copy, publish (with/without checksum & cutover), and min-staff payloads", () => {
    expect(
      buildDraftPayload({
        expectedVersion: 3,
        entries: [
          {
            employee_id: 1,
            work_date: "2026-12-21",
            status: "rest",
            shift_template_version_id: 101,
          },
        ],
      })
    ).toEqual({
      expected_version: 3,
      reason: "Pembaruan draf jadwal mingguan",
      entries: [
        {
          employee_id: 1,
          work_date: "2026-12-21",
          status: "rest",
          shift_template_version_id: null,
        },
      ],
    })

    expect(
      buildCopyPayload({
        source: { week_start: "2026-12-14", published_revision_id: 40 },
        expectedVersion: 3,
      })
    ).toEqual({
      source_week_start: "2026-12-14",
      source_revision_id: 40,
      expected_version: 3,
      reason: "Salin jadwal dari minggu 2026-12-14",
    })

    expect(
      buildPublishPayload({
        version: 4,
        publishedRevisionId: 40,
        deficits: [],
        checksum: "ignored",
        activateCutover: false,
      })
    ).toEqual({
      expected_version: 4,
      expected_published_revision_id: 40,
      reason: "Terbitkan jadwal mingguan",
    })

    expect(
      buildPublishPayload({
        version: 2,
        publishedRevisionId: null,
        deficits: [
          { work_date: "2026-12-28", required: 2, assigned: 1, missing: 1 },
        ],
        checksum: "sha256:abc",
        activateCutover: true,
      })
    ).toEqual({
      expected_version: 2,
      expected_published_revision_id: null,
      reason: "Terbitkan dan mulai pakai jadwal",
      activate_cutover: true,
      warnings_checksum: "sha256:abc",
    })

    expect(
      buildMinStaffPayload({
        "1": "3",
        "2": "",
        "3": "0",
        "4": "2",
        "5": "",
        "6": "",
        "7": "",
      }).min_staff
    ).toEqual({
      "1": 3,
      "2": null,
      "3": 0,
      "4": 2,
      "5": null,
      "6": null,
      "7": null,
    })

    expect(
      buildMinStaffPayload({
        "1": "",
        "2": "",
        "3": "",
        "4": "",
        "5": "",
        "6": "",
        "7": "",
      }).min_staff
    ).toBeNull()
  })

  it("computes publish diff and optimistic daily staffing counts", () => {
    const diff = computePublishDiff(
      [
        {
          employee_id: 1,
          work_date: "2026-12-21",
          status: "work",
          shift_template_version_id: 101,
        },
      ],
      [
        {
          employee_id: 1,
          work_date: "2026-12-21",
          status: "rest",
          shift_template_version_id: null,
        },
        {
          employee_id: 2,
          work_date: "2026-12-22",
          status: "work",
          shift_template_version_id: 201,
        },
      ],
      [
        { id: 1, name: "Rina", assigned_dates: [] },
        { id: 2, name: "Budi", assigned_dates: [] },
      ]
    )
    expect(diff.changedCellsCount).toBe(2)
    expect(diff.affectedEmployees).toEqual([
      { id: 2, name: "Budi" },
      { id: 1, name: "Rina" },
    ])

    const staffing = computeOptimisticStaffing(
      makeWeek(),
      [
        {
          employee_id: 1,
          work_date: "2026-12-21",
          status: "work",
          shift_template_version_id: 101,
        },
        {
          employee_id: 2,
          work_date: "2026-12-21",
          status: "rest",
          shift_template_version_id: null,
        },
      ],
      weekDates("2026-12-21")
    )
    expect(staffing.enabled).toBe(true)
    expect(staffing.days[0]).toEqual({
      work_date: "2026-12-21",
      target: 2,
      count: 1,
    })
  })
})
