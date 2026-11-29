import { describe, expect, it } from "vitest"

import { plainDetailValue } from "./dev-backoffice-lainnya/-activity"

describe("activity detail values", () => {
  it("shows a bare UTC datetime as a WIB moment", () => {
    // 08:00 UTC is 15.00 WIB.
    expect(plainDetailValue("recorded_at", "2026-11-28 08:00:00")).toMatch(
      /· 15[.:]00$/
    )
  })

  it("shows effective-dating fields as calendar dates", () => {
    expect(plainDetailValue("effective_from", "2026-01-01 00:00:00")).toBe(
      "1 Jan 2026"
    )
    expect(plainDetailValue("effective_until", "9999-12-31 23:59:59")).toBe(
      "Seterusnya"
    )
  })

  it("labels a raw action identifier", () => {
    expect(plainDetailValue("action", "email_change_link_issued")).toBe(
      "Tautan ubah email dibuat"
    )
  })
})
