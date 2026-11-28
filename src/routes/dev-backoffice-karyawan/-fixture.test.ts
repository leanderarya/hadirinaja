import { describe, expect, it } from "vitest"

import {
  clockWib,
  emailChangeExpiry,
  lastAttendanceLabel,
  relativeFuture,
} from "@/routes/dev-backoffice-karyawan/-fixture"

/**
 * The Karyawan cards render API timestamps. A legacy naive UTC string must be
 * read as UTC; otherwise the WIB conversion echoes the UTC clock back.
 */
describe("Karyawan timestamp formatting", () => {
  it("reads a naive UTC timestamp as UTC for the clock label", () => {
    // 01:00 UTC is 08.00 WIB.
    expect(clockWib("2026-11-28 01:00:00")).toBe("08.00 WIB")
    expect(clockWib("2026-11-28T01:00:00Z")).toBe("08.00 WIB")
  })

  it("reads a naive UTC timestamp as UTC for the expiry label", () => {
    expect(emailChangeExpiry("2026-11-29 11:18:00")).toBe("29 Nov 18.18")
    expect(emailChangeExpiry("2026-11-29T11:18:00Z")).toBe("29 Nov 18.18")
  })

  it("reads a naive UTC timestamp as UTC for last attendance", () => {
    // PREVIEW_TODAY is 26 Nov; the label compares WIB calendar days.
    expect(lastAttendanceLabel("2026-11-26 01:00:00")).toContain("08.00")
  })

  it("degrades an unparseable timestamp instead of echoing it", () => {
    expect(clockWib("not-a-date")).toBe("—")
    expect(emailChangeExpiry("not-a-date")).toBe("—")
    expect(Number.isNaN(relativeFuture("not-a-date"))).toBe(false)
  })
})
