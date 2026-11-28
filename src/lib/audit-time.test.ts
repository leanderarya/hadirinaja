import { describe, expect, it } from "vitest"

import { formatAuditTime } from "./audit-time"
import { formatExpiryWib, parseInstant, toInstantDate } from "./instant"

describe("formatAuditTime", () => {
  it("treats timezone-less API timestamps as UTC", () => {
    expect(formatAuditTime("2026-10-24 03:03:26")).toBe(
      "24 Okt 2026, 03.03 UTC"
    )
  })

  it("preserves UTC and explicit offset instants", () => {
    expect(formatAuditTime("2026-10-24T03:03:26Z")).toBe(
      "24 Okt 2026, 03.03 UTC"
    )
    expect(formatAuditTime("2026-10-24T10:03:26+07:00")).toBe(
      "24 Okt 2026, 03.03 UTC"
    )
  })

  it("handles date boundaries and invalid input", () => {
    expect(formatAuditTime("2026-10-23T23:30:00-02:00")).toBe(
      "24 Okt 2026, 01.30 UTC"
    )
    expect(formatAuditTime("not-a-date")).toBe("Waktu tidak valid")
    expect(formatAuditTime("")).toBe("Waktu tidak valid")
  })
})

describe("parseInstant", () => {
  it("reads a bare UTC string as UTC, not local wall time", () => {
    // 01:00 UTC is 08:00 WIB. Reading it as local time would echo 01.00.
    expect(parseInstant("2026-11-28 01:00:00")).toBe(
      Date.parse("2026-11-28T01:00:00Z")
    )
    expect(parseInstant("2026-11-28T01:00:00")).toBe(
      Date.parse("2026-11-28T01:00:00Z")
    )
  })

  it("keeps an explicit offset and Z as the same instant", () => {
    expect(parseInstant("2026-11-28T08:00:00+07:00")).toBe(
      Date.parse("2026-11-28T01:00:00Z")
    )
    expect(parseInstant("2026-11-28T01:00:00Z")).toBe(
      Date.parse("2026-11-28T01:00:00Z")
    )
  })

  it("returns an invalid timestamp for unparseable input", () => {
    expect(Number.isNaN(parseInstant("not-a-date"))).toBe(true)
    expect(toInstantDate("not-a-date")).toBeNull()
  })
})

describe("formatExpiryWib", () => {
  it("renders the public-page expiry label in WIB", () => {
    // 11:18 UTC is 18:18 WIB on the same day.
    expect(formatExpiryWib("2026-11-29T11:18:06Z")).toBe(
      "Minggu, 29 Nov · 18.18 WIB"
    )
  })

  it("reads a legacy naive UTC string in UTC", () => {
    expect(formatExpiryWib("2026-11-29 11:18:06")).toBe(
      "Minggu, 29 Nov · 18.18 WIB"
    )
  })
})
