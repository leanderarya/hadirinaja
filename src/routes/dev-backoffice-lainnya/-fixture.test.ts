import { describe, expect, it } from "vitest"

import {
  dayHeading,
  formatDay,
  formatTime,
  localDate,
} from "@/routes/dev-backoffice-lainnya/-fixture"

describe("Lainnya activity time formatting", () => {
  it("shows a UTC instant on the WIB clock: 01:00Z is 08.00", () => {
    expect(formatTime("2026-11-28T01:00:00Z")).toBe("08.00")
    expect(formatTime("2026-11-28T08:00:00Z")).toBe("15.00")
  })

  it("reads a legacy naive UTC string as UTC, not local wall time", () => {
    // The audit API used to emit "2026-11-28 01:00:00" with no offset. It must
    // still render as 08.00 WIB rather than echoing the UTC clock back.
    expect(formatTime("2026-11-28 01:00:00")).toBe("08.00")
  })

  it("groups and labels a day on the WIB calendar", () => {
    expect(formatDay("2026-11-27T17:30:00Z")).toBe("28 Nov")
    expect(localDate("2026-11-27T17:30:00Z")).toBe("2026-11-28")
    // 01:00 WIB on 28 Nov is still 27 Nov UTC; the heading must follow WIB.
    expect(
      dayHeading("2026-11-27T18:00:00Z", new Date("2026-11-28T02:00:00Z"))
    ).toBe("Hari ini · Sabtu, 28 Nov")
  })

  it("degrades an unparseable timestamp instead of throwing", () => {
    expect(formatTime("not-a-date")).toBe("—")
    expect(formatDay("not-a-date")).toBe("—")
  })
})
