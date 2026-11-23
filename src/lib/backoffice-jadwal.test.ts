import { describe, expect, it } from "vitest"
import {
  INITIAL_STATE,
  type PrototypeState,
  scheduleFor,
  scheduleKey,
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
            { id: "tengah", name: "Tengah", start: "10:00", end: "17:00" },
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
