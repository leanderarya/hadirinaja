import { describe, expect, it } from "vitest"
import {
  formatHistoryDate,
  formatHistoryRange,
  historySummary,
  identityBlockedText,
  supervisorDescription,
} from "./-workspace-copy"

describe("historySummary", () => {
  it("returns fallback text when all counts are zero or empty", () => {
    expect(historySummary({})).toBe("Tidak ada riwayat")
    expect(historySummary({ attendance_days: 0 })).toBe("Tidak ada riwayat")
  })

  it("formats known and unknown keys with optional date ranges", () => {
    expect(
      historySummary(
        { attendance_days: 3, leave_requests: 1, custom_key: 2 },
        {
          attendance_days: {
            first_date: "2026-11-01",
            last_date: "2026-11-30",
          },
        }
      )
    ).toBe("3 hari absen (1–30 Nov) · 1 cuti · 2 custom_key")
  })
})

describe("formatHistoryDate and formatHistoryRange", () => {
  it("formats same day, same month, and cross-month ranges", () => {
    expect(formatHistoryRange("2026-11-05", "2026-11-05")).toBe(
      formatHistoryDate("2026-11-05")
    )
    expect(formatHistoryRange("2026-11-01", "2026-11-30")).toBe("1–30 Nov")
    expect(formatHistoryRange("2026-11-28", "2026-12-03")).toBe(
      `${formatHistoryDate("2026-11-28")}–${formatHistoryDate("2026-12-03")}`
    )
  })
})

describe("identityBlockedText", () => {
  it("maps known server reasons and passes unknown reasons through", () => {
    expect(identityBlockedText("Cabut peran Owner/Supervisor dulu")).toBe(
      "Cabut peran Owner/Supervisor dulu di Akun & akses."
    )
    expect(identityBlockedText("Masih ada absen keluar")).toBe(
      "Selesaikan absen keluar dulu di Absen."
    )
    expect(identityBlockedText("Alasan lain")).toBe("Alasan lain")
  })
})

describe("supervisorDescription", () => {
  const outlets = [
    { id: "1", apiId: 1, name: "Kemang", businessUnitId: 1 },
    { id: "2", apiId: 2, name: "Tebet", businessUnitId: 1 },
  ]

  it("handles missing or empty outlet ids", () => {
    expect(supervisorDescription(undefined, outlets)).toBe(
      "Tampilan Supervisor, hanya baca."
    )
    expect(supervisorDescription([], outlets)).toBe(
      "Tampilan Supervisor, hanya baca."
    )
  })

  it("lists matching outlet names", () => {
    expect(supervisorDescription(["1", "2", "99"], outlets)).toBe(
      "Tampilan Supervisor, hanya baca · Outlet yang dapat Anda akses: Kemang, Tebet"
    )
  })
})
