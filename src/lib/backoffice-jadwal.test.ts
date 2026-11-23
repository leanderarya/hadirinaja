import { describe, expect, it } from "vitest"
import {
  INITIAL_STATE,
  latestShift,
  migrateState,
  nextShiftDate,
  type PrototypeState,
  scheduleFor,
  scheduleKey,
  shiftForDate,
  statusLabel,
} from "./backoffice-jadwal"

describe("backoffice jadwal prototype model", () => {
  it("uses the outlet pattern until a saved date snapshot exists", () => {
    const first = scheduleFor(
      INITIAL_STATE,
      "Kaliceret Tengah",
      "2026-11-24",
      "tengah"
    )
    expect(first).toMatchObject({ start: "11:00", end: "18:00", employees: [] })
  })

  it("keeps saved date hours independent from later pattern changes", () => {
    const snapshot = {
      shiftId: "tengah",
      shiftName: "Tengah",
      start: "12:00",
      end: "19:00",
      employees: ["Rina"],
    }
    const state: PrototypeState = {
      ...INITIAL_STATE,
      patterns: {
        ...INITIAL_STATE.patterns,
        "Kaliceret Tengah": {
          effectiveDate: "2026-11-01",
          shifts: [
            {
              id: "tengah",
              name: "Tengah",
              start: "10:00",
              end: "17:00",
              effectiveDate: "2026-11-01",
              weekdays: [0, 1, 2, 3, 4, 5, 6],
            },
          ],
        },
      },
      schedules: {
        [scheduleKey("Kaliceret Tengah", "2026-11-24", "tengah")]: snapshot,
      },
    }
    expect(
      scheduleFor(state, "Kaliceret Tengah", "2026-11-24", "tengah")
    ).toMatchObject({ start: "12:00", end: "19:00", employees: ["Rina"] })
  })

  it("applies per-shift effective dates and weekdays without replacing other shifts", () => {
    const current: PrototypeState = {
      ...INITIAL_STATE,
      patterns: {
        ...INITIAL_STATE.patterns,
        "Kaliceret Tengah": {
          effectiveDate: "2026-11-01",
          shifts: [
            ...INITIAL_STATE.patterns["Kaliceret Tengah"].shifts,
            {
              id: "tengah",
              name: "Tengah",
              start: "12:00",
              end: "19:00",
              effectiveDate: "2026-11-30",
              weekdays: [6],
            },
            {
              id: "tambahan",
              name: "Tambahan",
              start: "08:00",
              end: "12:00",
              effectiveDate: "2026-11-30",
              weekdays: [1, 2, 3, 4, 5],
            },
          ],
        },
      },
    }
    expect(
      shiftForDate(current, "Kaliceret Tengah", "2026-11-28", "tengah")?.start
    ).toBe("11:00")
    expect(
      shiftForDate(current, "Kaliceret Tengah", "2026-11-30", "tengah")
    ).toBeUndefined()
    expect(
      shiftForDate(current, "Kaliceret Tengah", "2026-12-05", "tengah")?.start
    ).toBe("12:00")
    expect(
      shiftForDate(current, "Kaliceret Tengah", "2026-12-01", "tambahan")?.name
    ).toBe("Tambahan")
    expect(
      nextShiftDate(current, "Kaliceret Tengah", "2026-11-30", "tengah")
    ).toBe("2026-12-05")
    expect(
      latestShift(current, "Kaliceret Tengah", "tengah")?.effectiveDate
    ).toBe("2026-11-30")
  })

  it("migrates legacy pattern data without changing old assignment snapshots", () => {
    const legacy = {
      ...INITIAL_STATE,
      patterns: {
        ...INITIAL_STATE.patterns,
        "Kaliceret Tengah": {
          effectiveDate: "2026-11-01",
          shifts: [
            { id: "tengah", name: "Tengah", start: "11:00", end: "18:00" },
          ],
        },
      },
      schedules: {
        [scheduleKey("Kaliceret Tengah", "2026-11-23", "tengah")]: {
          shiftId: "tengah",
          shiftName: "Tengah",
          start: "12:00",
          end: "19:00",
          employees: ["Rina"],
        },
      },
    } as unknown as PrototypeState
    const migrated = migrateState(legacy)
    expect(migrated.patterns["Kaliceret Tengah"].shifts[0]).toMatchObject({
      effectiveDate: "2026-11-01",
      weekdays: [1, 2, 3, 4, 5, 6, 0],
    })
    expect(
      scheduleFor(migrated, "Kaliceret Tengah", "2026-11-23", "tengah")
    ).toMatchObject({ start: "12:00", end: "19:00", employees: ["Rina"] })
  })

  it("hides a removed shift only after its removal date while keeping its saved schedule", () => {
    const state: PrototypeState = {
      ...INITIAL_STATE,
      patterns: {
        ...INITIAL_STATE.patterns,
        "Kaliceret Tengah": {
          ...INITIAL_STATE.patterns["Kaliceret Tengah"],
          shifts: [
            ...INITIAL_STATE.patterns["Kaliceret Tengah"].shifts,
            {
              id: "tengah",
              name: "Tengah",
              start: "11:00",
              end: "18:00",
              effectiveDate: "2026-12-01",
              weekdays: [0, 1, 2, 3, 4, 5, 6],
              removed: true,
            },
          ],
        },
      },
      schedules: {
        [scheduleKey("Kaliceret Tengah", "2026-11-23", "tengah")]: {
          shiftId: "tengah",
          shiftName: "Tengah",
          start: "12:00",
          end: "19:00",
          employees: ["Rina"],
        },
      },
    }
    expect(
      shiftForDate(state, "Kaliceret Tengah", "2026-11-30", "tengah")
    ).toBeDefined()
    expect(
      shiftForDate(state, "Kaliceret Tengah", "2026-12-01", "tengah")
    ).toBeUndefined()
    expect(
      scheduleFor(state, "Kaliceret Tengah", "2026-11-23", "tengah")
    ).toMatchObject({ start: "12:00", end: "19:00", employees: ["Rina"] })
  })

  it("isolates outlet/date scope and reports only known staffing targets", () => {
    expect(
      scheduleFor(INITIAL_STATE, "Kaliceret Utara", "2026-11-24", "tengah")
    ).toBeUndefined()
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
