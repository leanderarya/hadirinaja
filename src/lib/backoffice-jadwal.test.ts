import { describe, expect, it } from "vitest"
import {
  INITIAL_STATE,
  migrateState,
  nextShiftDate,
  type PrototypeState,
  scheduleFor,
  scheduleKey,
  shiftForDate,
  shiftIdsForDate,
  statusLabel,
  weekdayForDate,
  weeklyGroups,
} from "./backoffice-jadwal"

describe("backoffice jadwal prototype model", () => {
  it("separates recurring weekday assignments from shift definitions", () => {
    const pattern = INITIAL_STATE.patterns["Kaliceret Tengah"]
    expect(pattern.shifts.find((shift) => shift.id === "tengah")).toMatchObject(
      {
        start: "11:00",
        end: "18:00",
      }
    )
    expect(
      shiftForDate(INITIAL_STATE, "Kaliceret Tengah", "2026-11-26", "tengah")
    ).toBeDefined()
    expect(
      shiftForDate(INITIAL_STATE, "Kaliceret Tengah", "2026-11-27", "tengah")
    ).toBeUndefined()
    expect(weeklyGroups(pattern)).toEqual([
      { weekdays: [1, 2, 3, 4], shiftIds: ["pagi", "tengah", "sore"] },
      { weekdays: [5, 6, 0], shiftIds: ["pagi", "sore"] },
    ])
  })

  it("uses outlet-local calendar weekdays across Thursday, Friday, Sunday and Monday", () => {
    expect(weekdayForDate("2026-11-26")).toBe(4)
    expect(weekdayForDate("2026-11-27")).toBe(5)
    expect(weekdayForDate("2026-11-29")).toBe(0)
    expect(weekdayForDate("2026-11-30")).toBe(1)
    expect(
      nextShiftDate(INITIAL_STATE, "Kaliceret Tengah", "2026-11-26", "tengah")
    ).toBe("2026-11-30")
  })

  it("shows saved shifts on their date even when recurrence excludes them", () => {
    const state: PrototypeState = {
      ...INITIAL_STATE,
      schedules: {
        [scheduleKey("Kaliceret Tengah", "2026-11-27", "tengah")]: {
          shiftId: "tengah",
          shiftName: "Tengah",
          start: "12:00",
          end: "19:00",
          employees: ["Rina"],
        },
      },
    }
    expect(shiftIdsForDate(state, "Kaliceret Tengah", "2026-11-27")).toContain(
      "tengah"
    )
    expect(
      scheduleFor(state, "Kaliceret Tengah", "2026-11-27", "tengah")
    ).toMatchObject({ start: "12:00", end: "19:00", employees: ["Rina"] })
  })

  it("migrates v1 definitions and v2 dated revisions without losing snapshots", () => {
    const v1 = migrateState({
      patterns: {
        "Kaliceret Tengah": {
          effectiveDate: "2026-11-01",
          shifts: [
            { id: "tengah", name: "Tengah", start: "11:00", end: "18:00" },
          ],
        },
      },
      schedules: {
        [scheduleKey("Kaliceret Tengah", "2026-11-27", "tengah")]: {
          shiftId: "tengah",
          shiftName: "Tengah",
          start: "12:00",
          end: "19:00",
          employees: ["Rina"],
        },
      },
    })
    expect(v1.patterns["Kaliceret Tengah"].weeklyShifts[5]).toEqual(["tengah"])
    expect(
      scheduleFor(v1, "Kaliceret Tengah", "2026-11-27", "tengah")
    ).toMatchObject({ start: "12:00", employees: ["Rina"] })

    const v2 = migrateState({
      patterns: {
        "Kaliceret Tengah": {
          effectiveDate: "2026-11-01",
          shifts: [
            {
              id: "tengah",
              name: "Tengah",
              start: "11:00",
              end: "18:00",
              effectiveDate: "2026-11-01",
              weekdays: [1, 2, 3, 4, 5, 6, 0],
            },
            {
              id: "tengah",
              name: "Tengah",
              start: "12:00",
              end: "19:00",
              effectiveDate: "2026-11-30",
              weekdays: [1, 2, 3, 4],
            },
          ],
        },
      },
      schedules: {
        [scheduleKey("Kaliceret Tengah", "2026-11-27", "tengah")]: {
          shiftId: "tengah",
          shiftName: "Tengah",
          start: "13:00",
          end: "20:00",
          employees: ["Dimas"],
        },
      },
    })
    expect(v2.patterns["Kaliceret Tengah"].shifts).toHaveLength(1)
    expect(v2.patterns["Kaliceret Tengah"].shifts[0]).toMatchObject({
      start: "12:00",
      end: "19:00",
    })
    expect(v2.patterns["Kaliceret Tengah"].weeklyShifts[5]).toEqual([])
    expect(
      scheduleFor(v2, "Kaliceret Tengah", "2026-11-27", "tengah")
    ).toMatchObject({ start: "13:00", end: "20:00", employees: ["Dimas"] })
  })

  it("does not mutate the canonical weekly setup during migration", () => {
    const migrated = migrateState(INITIAL_STATE)
    expect(migrated.patterns["Kaliceret Tengah"].weeklyShifts[5]).toEqual([
      "pagi",
      "sore",
    ])
    expect(migrated.patterns["Kaliceret Tengah"].shifts[1]).toMatchObject({
      id: "tengah",
      start: "11:00",
      end: "18:00",
    })
  })

  it("reports only known optional staffing targets", () => {
    expect(statusLabel(undefined)).toBe("Belum ada karyawan dijadwalkan")
    expect(
      statusLabel({
        shiftId: "x",
        shiftName: "Tengah",
        start: "11:00",
        end: "18:00",
        employees: ["Rina"],
        target: 2,
      })
    ).toBe("1 dari 2 orang dijadwalkan · kurang 1 orang")
    expect(
      statusLabel({
        shiftId: "x",
        shiftName: "Tengah",
        start: "11:00",
        end: "18:00",
        employees: ["Rina"],
      })
    ).toBe("1 karyawan dijadwalkan")
  })
})
